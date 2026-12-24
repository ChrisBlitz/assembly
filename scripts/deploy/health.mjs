// Read-only health check of a Supabase project after deployment. Uses only the PUBLIC publishable key and sends only unauthenticated
// requests, so it is safe to run against production (it changes nothing).
//   node scripts/deploy/health.mjs --env preview|production
import { banner, loadTarget, parseArgs } from './lib.mjs';

const t = loadTarget(parseArgs(process.argv.slice(2)));
banner(t);
const { SUPABASE_URL: base, SUPABASE_PUBLISHABLE_KEY: key, SITE_URL: site } = t.config;
const H = { apikey: key, Authorization: `Bearer ${key}` };
let failed = 0;
const report = (ok, name, detail = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `  (${detail})` : ''}`); if (!ok) failed++; };
const get = async (p, init = {}) => { try { return await fetch(base + p, { ...init, headers: { ...H, ...(init.headers ?? {}) }, signal: AbortSignal.timeout(15000) }); } catch (e) { return { status: 0, text: async () => String(e.message), headers: new Headers() }; } };

// 1. Auth service
const auth = await get('/auth/v1/health');
report(auth.status === 200, 'Supabase Auth is up', `HTTP ${auth.status}`);
const settings = await get('/auth/v1/settings');
if (settings.status === 200) {
  const s = await settings.json();
  report(true, `Auth settings read: email sign-up ${s.disable_signup ? 'DISABLED' : 'on'}, email confirmation ${s.mailer_autoconfirm ? 'OFF (anyone can sign up without confirming)' : 'required'}, GitHub provider ${s.external?.github ? 'on' : 'OFF'}`);
  if (s.mailer_autoconfirm) console.log('warn email confirmation is off: anyone can create accounts with fake addresses. Turn it on for the beta.');
  if (!s.external?.github) console.log('warn the GitHub provider is not enabled: "Connect GitHub" will not work.');
} else report(false, 'Auth settings are readable', `HTTP ${settings.status}`);

// 2. Migrations landed: every new table answers (permission denied or an empty list), none is "not found"
const TABLES = ['discovery_events', 'project_embeddings', 'profile_embeddings', 'project_search', 'github_accounts', 'github_activity', 'notification_prefs', 'sprint_retros', 'retro_actions', 'planned_absences'];
for (const tbl of TABLES) {
  const r = await get(`/rest/v1/${tbl}?select=*&limit=1`);
  const body = r.status === 200 ? '[]' : await r.text();
  const missing = r.status === 404 || /PGRST205|does not exist|Could not find the table/i.test(body);
  report(!missing && r.status !== 0, `migration object present: ${tbl}`, missing ? 'NOT FOUND: the migration that creates it has not run' : `HTTP ${r.status}, as expected for a signed-out visitor`);
}
// Only a function that takes no arguments and is open to signed-out callers can be probed this way. The others (search_projects,
// notification_group, record_github_check, limit_inserts) answer "not found" to an empty anonymous call even when they exist, so their
// presence is proven by `diagnose.mjs` (every function, with its body and permissions) instead.
for (const fn of ['my_conversations']) {
  const r = await get(`/rest/v1/rpc/${fn}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  const body = await r.text();
  const missing = r.status === 404 && /PGRST202|Could not find the function/i.test(body);
  report(!missing && r.status !== 0, `function present: ${fn}`, missing ? 'NOT FOUND' : `HTTP ${r.status}`);
}
const anon = await get('/rest/v1/profiles?select=id&limit=1');
const anonRows = anon.status === 200 ? await anon.json() : [];
report(anon.status !== 0 && anonRows.length === 0, 'signed-out visitors read no profiles (RLS is on)', `HTTP ${anon.status}`);

// 3. Edge Functions: reachable, locked down, CORS right
for (const fn of ['github-verify', 'github-activity', 'embed']) {
  const url = `/functions/v1/${fn}`;
  const noAuth = await get(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  const expected = fn === 'embed' ? [403] : [401];
  report(expected.includes(noAuth.status), `${fn}: a request with no sign-in is refused`, `HTTP ${noAuth.status}${noAuth.status === 404 ? ' (not deployed)' : ''}`);
  const ok = await get(url, { method: 'OPTIONS', headers: { Origin: new URL(site).origin, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'authorization,content-type,apikey,x-client-info' } });
  report(ok.status === 200 && ok.headers.get('access-control-allow-origin') === new URL(site).origin, `${fn}: the web app's origin passes preflight`, `HTTP ${ok.status}, allow-origin ${ok.headers.get('access-control-allow-origin')}`);
  const evil = await get(url, { method: 'OPTIONS', headers: { Origin: 'https://evil.example.com', 'Access-Control-Request-Method': 'POST' } });
  report(evil.status === 403 && !evil.headers.get('access-control-allow-origin'), `${fn}: another origin is refused`, `HTTP ${evil.status}`);
  const local = await get(url, { method: 'OPTIONS', headers: { Origin: 'http://localhost:8081', 'Access-Control-Request-Method': 'POST' } });
  if (t.isProduction) report(local.status === 403, `${fn}: localhost is refused on production`, `HTTP ${local.status}`);
}
console.log(failed ? `\n${failed} check(s) failed.` : '\nAll health checks passed.');
console.log('Not checked here (needs sign-in or a secret): signed-in function behaviour, the embedding sweep, GitHub OAuth, email delivery, Realtime. See docs/DEPLOY.md.');
process.exit(failed ? 1 : 0);
