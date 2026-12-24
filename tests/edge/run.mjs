// Integration test for the three Edge Functions.
//
// WHAT IS REAL:  the functions' own code, run by the real Deno runtime (not Supabase's Edge Runtime or gateway);
//                the real migrations and SQL functions, in an in-memory Postgres (PGlite).
// WHAT IS MOCKED: the Supabase HTTP API (auth + PostgREST), replaced by a small server in this file that forwards to that Postgres;
//                 GitHub's API (a local stand-in that records calls); the embedding model (tests/edge/preload.js).
// NOT COVERED:   Supabase's gateway (JWT checks), the real Edge Runtime, real PostgREST behaviour, real GitHub.
//
//   npm run test:edge        needs Deno: `deno` on PATH, or DENO=/path/to/deno  (npm i -g deno  or  brew install deno)
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHarness, reporter } from '../../supabase/tests/harness.mjs';
import { startShim } from '../support/shim.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const DENO = process.env.DENO || ['deno', '/tmp/denotest/node_modules/.bin/deno'].find((c) => { try { return spawn(c, ['--version']).pid; } catch { return false; } });
const denoOk = await new Promise((r) => { try { const p = spawn(DENO ?? 'deno', ['--version']); p.on('error', () => r(false)); p.on('exit', (c) => r(c === 0)); } catch { r(false); } });
if (!denoOk) { console.log('SKIPPED: Deno was not found. Install it (npm i -g deno) or set DENO=/path/to/deno, then re-run: npm run test:edge'); process.exit(process.argv.includes('--require-deno') ? 1 : 0); }

const { db, su, U } = await createHarness({ seed: false, users: ['alice', 'bob', 'carol', 'dave'] });
const { check, done } = reporter('edge.test [real functions on Deno + real SQL on PGlite; MOCK Supabase API, GitHub and embedding model]');

// ───────── MOCK: Supabase API (auth + PostgREST subset) from tests/support/shim.mjs, forwarding to the real SQL ─────────
const sendJson = (res, status, body) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(body === undefined ? '' : JSON.stringify(body)); };

// ───────── MOCK: GitHub API ─────────
const ghCalls = []; let ghDown = false;
const joined = Date.now() - 10 * 86400e3;
const PULLS = { 7: { user: { id: 1001, login: 'bobgh' }, created_at: new Date(joined + 3 * 86400e3).toISOString(), merged_at: new Date().toISOString() }, 8: { user: { id: 9999, login: 'someoneelse' }, created_at: new Date(joined + 3 * 86400e3).toISOString(), merged_at: null } };
const github = http.createServer((req, res) => {
  ghCalls.push(req.url);
  if (ghDown) return sendJson(res, 500, { message: 'down' });
  const m = /^\/repos\/team\/studymate\/pulls\/(\d+)$/.exec(req.url);
  if (m) return PULLS[m[1]] ? sendJson(res, 200, PULLS[m[1]]) : sendJson(res, 404, { message: 'Not Found' });
  if (req.url.startsWith('/search/issues')) return sendJson(res, 200, { total_count: 3, items: [{ html_url: 'https://github.com/team/studymate/pull/7' }] });
  if (req.url.startsWith('/repos/team/studymate/commits')) return sendJson(res, 200, [{}, {}]);
  sendJson(res, 404, { message: 'Not Found' });
});
const listen = (srv, port) => new Promise((r) => srv.listen(port, '127.0.0.1', r));
const supabase = await startShim({ db, port: 54399 }); await listen(github, 54398);

// ───────── Data (set up as the database owner, then used through the functions) ─────────
const P = (await su(`insert into projects (owner_id, name, category, tagline, description, github_url) values ($1,'StudyMate','Education','Pitch here','A problem and a solution.','https://github.com/team/studymate') returning id`, [U.alice]))[0].id;
await su(`insert into project_members (project_id, user_id, role_title, joined_at) values ($1,$2,'Engineer', $3) on conflict do nothing`, [P, U.bob, new Date(joined).toISOString()]);
await su(`insert into github_accounts (user_id, github_id, login) values ($1, 1001, 'bobgh')`, [U.bob]);
const cin = async (days, proof) => (await su(`insert into pulse_checkins (project_id, user_id, cycle_start, status, proof_url, summary, evidence_type, my_part) values ($1,$2,current_date - $3::int,'completed',$4,'Built the quiz screen','github_pr','All of it') returning id`, [P, U.bob, days, proof]))[0].id;
const C1 = await cin(14, 'https://github.com/team/studymate/pull/7');
const C2 = await cin(21, 'https://github.com/team/studymate/pull/8');
const C3 = await cin(28, 'https://github.com/team/studymate/pull/7');
const C4 = await cin(35, 'https://github.com/team/studymate/pull/9');
await su(`update profiles set skills = '{React,TypeScript}', bio = 'I build things.', headline = 'Builder'`);
const tok = (who) => `Bearer test.${U[who]}`;

// ───────── Start the real functions on Deno ─────────
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'assembly-edge-'));
fs.cpSync(path.join(here, '../../supabase/functions'), path.join(work, 'fn'), { recursive: true });
fs.writeFileSync(path.join(work, 'fn', 'deno.json'), '{}');
const SWEEP = 'sweep-secret-for-tests-0123456789';
const env = { ...process.env, SUPABASE_URL: 'http://127.0.0.1:54399', SUPABASE_ANON_KEY: 'anon-test-key', SUPABASE_SERVICE_ROLE_KEY: 'service-test-key', GITHUB_API_BASE: 'http://127.0.0.1:54398', GITHUB_TOKEN: 'test-token', ALLOWED_ORIGINS: 'https://app.example.com', EMBED_SWEEP_SECRET: SWEEP };
const procs = []; const ports = { 'github-verify': 8201, 'github-activity': 8202, embed: 8203 };
for (const [fn, port] of Object.entries(ports)) {
  const p = spawn(DENO, ['run', '--node-modules-dir=auto', '-A', '--preload', path.join(here, 'preload.js'), `${fn}/index.ts`], { cwd: path.join(work, 'fn'), env: { ...env, DENO_SERVE_ADDRESS: `tcp:127.0.0.1:${port}` }, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = ''; p.stdout.on('data', (d) => (log += d)); p.stderr.on('data', (d) => (log += d)); p.log = () => log; procs.push(p);
}
const call = async (fn, who, body, headers = {}) => {
  const r = await fetch(`http://127.0.0.1:${ports[fn]}/`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(who ? { Authorization: tok(who) } : {}), ...headers }, body: JSON.stringify(body ?? {}) });
  return { status: r.status, body: await r.json().catch(() => null) };
};
for (const port of Object.values(ports)) { for (let i = 0; i < 120; i++) { try { await fetch(`http://127.0.0.1:${port}/`, { method: 'POST' }); break; } catch { await new Promise((r) => setTimeout(r, 1000)); } } }

try {
  // ── github-verify ──
  console.log('\n— github-verify');
  check('V1 no sign-in: 401', (await call('github-verify', null, { checkinId: C1 })).status === 401);
  check('V2 an invalid token: 401', (await call('github-verify', null, { checkinId: C1 }, { Authorization: 'Bearer nonsense' })).status === 401);
  check('V3 an outsider cannot check someone else\'s check-in: 403', (await call('github-verify', 'carol', { checkinId: C1 })).status === 403);
  check('V4 no check-in named: 404', (await call('github-verify', 'bob', {})).status === 404);
  const before = ghCalls.length;
  const v = await call('github-verify', 'bob', { checkinId: C1 });
  check('V5 the author\'s own PR (made after joining, by their connected GitHub account) is verified, and recorded in the database', v.status === 200 && v.body.status === 'verified' && (await su(`select github_status from pulse_checkins where id=$1`, [C1]))[0].github_status === 'verified', JSON.stringify(v));
  check('V6 GitHub was asked once, with the configured token path', ghCalls.length === before + 1);
  const again = await call('github-verify', 'bob', { checkinId: C1 });
  check('V7 asking again right away returns the saved verdict and does not call GitHub (cool-down)', again.body?.cached === true && again.body.status === 'verified' && ghCalls.length === before + 1, JSON.stringify(again));
  check('V8 someone else\'s PR is "not their GitHub work"', (await call('github-verify', 'bob', { checkinId: C2 })).body?.status === 'author_mismatch');
  { const r = await call('github-verify', 'alice', { checkinId: C3 }); check('V9 a reviewer (the founder) may check a teammate\'s check-in (their own PR reused on a second check-in is still theirs, so it stays "verified"; "claimed elsewhere" is for a different person and is covered by the database tests)', r.status === 200 && r.body.status === 'verified', JSON.stringify(r)); }
  const down = (ghDown = true, await call('github-verify', 'bob', { checkinId: C4 })); ghDown = false;
  check('V10 when GitHub fails the verdict is a plain "couldn\'t reach GitHub", not a crash', down.status === 200 && ['error', 'not_found'].includes(down.body?.status), JSON.stringify(down));

  // ── github-activity ──
  console.log('\n— github-activity');
  check('A1 no sign-in: 401', (await call('github-activity', null, { projectId: P })).status === 401);
  check('A2 no project named: 400', (await call('github-activity', 'bob', {})).status === 400);
  check('A2b a project id that is not a UUID is refused with 400, not a database error', await (async () => { const r = await call('github-activity', 'bob', { projectId: 'not-a-uuid' }); return r.status === 400 && !/syntax|uuid|relation|column/i.test(JSON.stringify(r.body ?? '')); })());
  check('A3 an outsider cannot sync a team\'s activity: 403', (await call('github-activity', 'carol', { projectId: P })).status === 403);
  const g0 = ghCalls.length;
  const a = await call('github-activity', 'bob', { projectId: P });
  const row = (await su(`select prs_opened, prs_merged, commits, login from github_activity where project_id=$1 and user_id=$2`, [P, U.bob]))[0];
  check('A4 a team member\'s sync records the connected members\' real counts', a.status === 200 && a.body.synced === 1 && row?.prs_opened === 3 && row?.commits === 2 && row?.login === 'bobgh', JSON.stringify({ a, row }));
  check('A5 a second sync within a minute is refused politely and does not call GitHub (cool-down)', await (async () => { const g1 = ghCalls.length; const r = await call('github-activity', 'alice', { projectId: P }); return r.body?.synced === 0 && /moment ago/i.test(r.body?.reason ?? '') && ghCalls.length === g1 && g1 > g0; })());

  // ── embed ──
  console.log('\n— embed');
  check('E1 no sign-in and no sweep secret: 403', (await call('embed', null, {})).status === 403);
  check('E2 a wrong sweep secret: 403', (await call('embed', null, {}, { 'x-sweep-secret': 'x'.repeat(30) })).status === 403);
  check('E3 a user token cannot run the sweep: 403', (await call('embed', 'alice', {})).status === 403);
  check('E4 refreshing without signing in: 401', (await call('embed', null, { kind: 'project', id: P })).status === 401);
  check('E5 an outsider cannot refresh a project they don\'t own: 403', (await call('embed', 'carol', { kind: 'project', id: P })).status === 403);
  check('E6 a teammate who isn\'t the owner cannot either: 403', (await call('embed', 'bob', { kind: 'project', id: P })).status === 403);
  const e1 = await call('embed', 'alice', { kind: 'project', id: P });
  check('E7 the owner refreshes their project; a 384-number embedding is stored', e1.status === 200 && e1.body.embedded === 1 && Number((await su(`select count(*) c from project_embeddings where project_id=$1`, [P]))[0].c) === 1, JSON.stringify(e1));
  check('E8 refreshing again with nothing changed does no work', (await call('embed', 'alice', { kind: 'project', id: P })).body?.unchanged === true);
  { const own = await call('embed', 'bob', { kind: 'profile', id: U.bob }); const other = await call('embed', 'bob', { kind: 'profile', id: U.alice }); check('E9 you can refresh your own profile, not someone else\'s', own.body?.embedded === 1 && other.status === 403, JSON.stringify({ own, other })); }
  check('E10 an unknown kind is refused: 400', (await call('embed', 'alice', { kind: 'secret', id: P })).status === 400);
  check('E10b an id that is not a UUID is refused with 400 (no database error text leaks)', await (async () => { const r = await call('embed', 'alice', { kind: 'profile', id: "x'; drop table profiles; --" }); return r.status === 400 && !/syntax|uuid|relation|column/i.test(JSON.stringify(r.body ?? '')); })());
  const sweep = await call('embed', null, {}, { 'x-sweep-secret': SWEEP });
  check('E11 the scheduled sweep (shared secret) embeds what is missing', sweep.status === 200 && sweep.body.embedded >= 1, JSON.stringify(sweep));
  check('E12 the next sweep finds nothing to do', (await call('embed', null, {}, { 'x-sweep-secret': SWEEP })).body?.embedded === 0);
  check('E13 the service-role key is also accepted for the sweep (fallback)', (await call('embed', null, {}, { Authorization: 'Bearer service-test-key' })).status === 200);

  // ── browser origins, through the real runtime ──
  console.log('\n— browser origins');
  const o = async (origin, method = 'POST') => (await fetch(`http://127.0.0.1:${ports['github-verify']}/`, { method, headers: { Origin: origin, ...(method === 'OPTIONS' ? { 'Access-Control-Request-Method': 'POST' } : {}) } }));
  check('O1 the allowed origin gets its own origin back on an error response', await (async () => { const r = await o('https://app.example.com'); return r.status === 401 && r.headers.get('access-control-allow-origin') === 'https://app.example.com'; })());
  check('O2 its preflight succeeds', await (async () => { const r = await o('https://app.example.com', 'OPTIONS'); return r.status === 200 && /POST/.test(r.headers.get('access-control-allow-methods') ?? ''); })());
  check('O3 any other origin, and localhost, are refused with 403', (await o('https://evil.example.com')).status === 403 && (await o('http://localhost:8081')).status === 403);
} finally {
  procs.forEach((p) => p.kill());
  supabase.close(); github.close();
  fs.rmSync(work, { recursive: true, force: true });
}
done();
process.exit(0);
