// Smoke test of a DEPLOYED web app: headers, routing, assets and a bundle scan. Read-only (GET requests).
//   node scripts/deploy/smoke.mjs --env preview|production --url https://…
// On production, --url must be SITE_URL from deploy/production.env. On preview, it must not be the production address.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, banner, loadTarget, parseArgs, urlProblem } from './lib.mjs';

const args = parseArgs(process.argv.slice(2));
const t = loadTarget(args);
banner(t);
const bad = urlProblem(args.url, t.env, t.config, t.other);
if (bad) { console.error(bad); process.exit(2); }
const site = new URL(args.url).origin;
let failed = 0;
const report = (ok, name, detail = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `  (${detail})` : ''}`); if (!ok) failed++; };
const get = async (p, init = {}) => fetch(site + p, { redirect: 'manual', signal: AbortSignal.timeout(20000), ...init });
const vercel = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
const expected = Object.fromEntries(vercel.headers.find((h) => h.source === '/(.*)').headers.map((h) => [h.key.toLowerCase(), h.value]));

// HTTPS
if (site.startsWith('https://')) {
  const plain = await fetch(site.replace('https://', 'http://'), { redirect: 'manual', signal: AbortSignal.timeout(15000) }).catch(() => null);
  report(!plain || [301, 302, 307, 308].includes(plain.status), 'plain http redirects to https (or is not served)', plain ? `HTTP ${plain.status}` : 'not reachable');
}
// Home
const home = await get('/');
const html = await home.text();
report(home.status === 200 && /<div id="root">/.test(html), 'the home page loads the app shell', `HTTP ${home.status}`);
for (const [k, v] of Object.entries(expected)) { const got = home.headers.get(k); report(got === v, `header ${k} is as configured`, got === v ? '' : `got ${got ?? 'nothing'}`); }
report(!/unsafe-eval/.test(home.headers.get('content-security-policy') ?? ''), 'the CSP has no unsafe-eval');
// Single-page-app routing: deep links return the app, not a 404
for (const p of ['/discover', '/project/00000000-0000-0000-0000-000000000000', '/workspace/x?view=board', '/sign-in', '/reset-password', '/github-linked']) {
  const r = await get(p); const body = await r.text();
  report(r.status === 200 && /<div id="root">/.test(body), `deep link ${p} returns the app`, `HTTP ${r.status}`);
}
// Assets
const scripts = [...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map((m) => m[1]);
report(scripts.length >= 2, 'the page references its JavaScript bundles', `${scripts.length} scripts`);
let blob = '';
for (const s of scripts) {
  const r = await get(s); const body = await r.text(); blob += body;
  report(r.status === 200 && /javascript/.test(r.headers.get('content-type') ?? ''), `bundle ${s.split('/').pop().slice(0, 28)} loads as JavaScript`, `HTTP ${r.status}`);
  // Production caches hashed files for a year. The preview deliberately revalidates every load (a stale cached bundle once hid a fix), see stage-vercel.mjs.
  const cc = r.headers.get('cache-control') ?? 'no cache header';
  if (t.isProduction) report(/immutable/.test(cc), `bundle ${s.split('/').pop().slice(0, 28)} is cached long-term`, cc);
  else report(/must-revalidate|no-cache|max-age=0/.test(cc), `bundle ${s.split('/').pop().slice(0, 28)} revalidates on every load (preview)`, cc);
}
// Bundle contents
report(blob.includes(t.config.SUPABASE_URL), 'the bundle points at this environment\'s Supabase project');
if (t.other?.SUPABASE_URL) report(!blob.includes(t.other.SUPABASE_URL) && !blob.includes(t.other.SUPABASE_PROJECT_REF), 'the bundle does not mention the other environment\'s project');
const secret = /(sb_secret_[A-Za-z0-9_-]{8,}|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY|SUPABASE_SERVICE_ROLE_KEY|EMBED_SWEEP_SECRET)/.exec(blob);
report(!secret, 'the bundle contains no secrets', secret ? secret[1] : '');
const jwtRoles = [...blob.matchAll(/eyJ[A-Za-z0-9_-]{10,}\.([A-Za-z0-9_-]{10,})\.[A-Za-z0-9_-]{10,}/g)].map((m) => { try { return JSON.parse(Buffer.from(m[1], 'base64url').toString()).role; } catch { return null; } }).filter(Boolean);
report(jwtRoles.every((r) => r === 'anon'), 'any JWT in the bundle is the public anon key', jwtRoles.join(','));
const map = await get(scripts[0] + '.map');
report(map.status !== 200 || !/sourcesContent|"mappings"/.test(await map.text()), 'source maps are not published');
const env = await get('/.env');
report(!(env.status === 200 && /SUPABASE/.test(await env.text())), '/.env is not served');
console.log(failed ? `\n${failed} check(s) failed.` : '\nAll smoke checks passed.');
console.log('Not checked here: sign-in, messaging, uploads, GitHub. Run scripts/beta/acceptance.mjs and the manual checklist in docs/DEPLOY.md.');
process.exit(failed ? 1 : 0);
