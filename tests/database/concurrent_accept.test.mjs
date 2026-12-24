// REAL concurrency test for "a role is one seat" (migration 053), on a real PostgreSQL server with several real connections.
//
// REAL:     PostgreSQL 16 server, separate client connections that run at the same time, the real migrations and proposed migration 053 (all except 003 seed data and
//           042, which needs the pgvector extension this test server lacks).
// STAND-IN: the Supabase roles and auth.uid() (a small stub, as in the other database tests). Not Supabase itself.
//
// Also runs the same race against the database as it was BEFORE 053 (control): it must let two people into one seat. If it does not,
// the test is not proving anything.
//   PG_HOME=/path/to/postgresql  npm run test:concurrency
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const PG = process.env.PG_HOME ?? '/tmp/pgtest/pgsql';
const bin = (n) => path.join(PG, 'bin', n);
if (!fs.existsSync(bin('postgres'))) { console.log('SKIPPED: PostgreSQL tools not found. Set PG_HOME to a PostgreSQL 16 folder (bin/postgres, initdb, psql).'); process.exit(0); }
const { STUB_SQL } = await import('../../supabase/tests/boot.mjs');
const { reporter } = await import('../../supabase/tests/harness.mjs');
const { check, done } = reporter('concurrent_accept.test [REAL PostgreSQL, several real simultaneous connections; stand-in Supabase roles]');

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'assembly-concurrency-'));
const dataDir = path.join(work, 'pg'); const PORT = 54511;
const sh = (cmd, args, opts = {}) => spawnSync(cmd, args, { encoding: 'utf8', ...opts });
if (sh(bin('initdb'), ['-D', dataDir, '-U', 'postgres', '--auth=trust', '-E', 'UTF8']).status !== 0) { console.log('initdb failed'); process.exit(1); }
const server = spawn(bin('postgres'), ['-D', dataDir, '-p', String(PORT), '-k', work, '-c', 'listen_addresses=127.0.0.1', '-c', 'max_connections=60'], { stdio: 'ignore' });
process.on('exit', () => { try { server.kill(); } catch {} });
const url = (db) => `postgresql://postgres@127.0.0.1:${PORT}/${db}`;
for (let i = 0; i < 80; i++) { if (sh(bin('psql'), ['-h', '127.0.0.1', '-p', String(PORT), '-U', 'postgres', '-d', 'postgres', '-c', 'select 1']).status === 0) break; await new Promise((r) => setTimeout(r, 250)); }
const psql = (db, args) => sh(bin('psql'), [url(db), '-X', '-q', '-A', '-t', ...args]);
const q = (db, sql) => psql(db, ['-c', sql]).stdout.trim();

const MIG = path.join(ROOT, 'supabase/migrations');
const files = fs.readdirSync(MIG).filter((f) => /^\d+_.*\.sql$/.test(f) && !f.startsWith('003') && !f.startsWith('042')).sort();
const stub = path.join(work, 'stub.sql'); fs.writeFileSync(stub, STUB_SQL);
const stub2 = path.join(work, 'stub2.sql'); fs.writeFileSync(stub2, STUB_SQL.replace(/create role (\w+) ([^;]*);/g, (_, n, rest) => `do $$ begin create role ${n} ${rest}; exception when duplicate_object then null; end $$;`));
const build = (db, upTo, first) => {
  sh(bin('psql'), ['-h', '127.0.0.1', '-p', String(PORT), '-U', 'postgres', '-d', 'postgres', '-c', `create database ${db}`]);
  psql(db, ['-f', first ? stub : stub2]); const bad = [];
  for (const f of files.filter(upTo)) { const t = path.join(work, 'm.sql'); fs.writeFileSync(t, fs.readFileSync(path.join(MIG, f), 'utf8').replace(/create extension[^;]*pgcrypto[^;]*;/gi, '')); const r = psql(db, ['-f', t]); if (r.status !== 0) bad.push(f); }
  return bad;
};
const FIX = path.join(ROOT, 'supabase/proposed/053_role_capacity.sql');
const badNew = build('after', () => true, true), badOld = build('before', () => true, false);
if (psql('after', ['-f', FIX]).status !== 0) badNew.push('053_role_capacity.sql');
check('K0 the real migrations apply on real PostgreSQL, and proposed 053 (the fix) applies on top of them; the control database has the migrations only', badNew.length === 0 && badOld.length === 0, [...badNew, ...badOld].join(', '));

const ID = (n) => `${n}0000000-0000-4000-8000-00000000000${n}`; const OWNER = ID(1);
const users = Array.from({ length: 9 }, (_, i) => i + 1);
for (const db of ['after', 'before']) {
  psql(db, ['-c', users.map((n) => `insert into auth.users (id, email, raw_user_meta_data) values ('${ID(n)}','u${n}@test.dev','{"name":"User${n}"}');`).join('\n')]);
  psql(db, ['-c', `alter table public.applications disable trigger a_rate_limit;`]);   // test setup only: the 10-an-hour limit (047) would stop the many applications this test makes
  psql(db, ['-c', `insert into public.projects (id, owner_id, name, category, tagline, description) values ('77777777-7777-4777-8777-777777777777','${OWNER}','Race','Software','race','Many people want few seats.');`]);
}
let seq = 0;
/** One role with the given applicants (user numbers 2..9) pending. Returns { role, apps: {n: appId} }. */
function scenario(db, applicants, title = 'R', clean = true) {
  // Start from a team of one with no roles (a project may have at most four roles, and earlier rounds' members would block these applicants).
  if (clean) psql(db, ['-c', `delete from public.applications; delete from public.project_roles; delete from public.project_members where user_id <> '${OWNER}'; delete from public.messages;`]);
  const role = `66666666-6666-4666-8666-${String(++seq).padStart(12, '0')}`;
  psql(db, ['-c', `insert into public.project_roles (id, project_id, title, skills, hours_per_week) values ('${role}','77777777-7777-4777-8777-777777777777','${title}${seq}','{x}',5);`]);
  const apps = {};
  for (const n of applicants) {
    const r = psql(db, ['-c', `set role authenticated; select set_config('request.jwt.claim.sub','${ID(n)}',false); insert into public.applications (project_id, role_id, applicant_id, message, week1_proposal, stake_agreed_hours) values ('77777777-7777-4777-8777-777777777777','${role}','${ID(n)}','hi','Ship the first screen and share it',5) returning id;`]);
    apps[n] = r.stdout.trim().split('\n').filter((l) => /^[0-9a-f-]{36}$/.test(l.trim())).pop()?.trim();   // the last line is the new application (the first is set_config's echo)
  }
  return { role, apps };
}
/** Start one real connection as the founder that runs `body`; resolves { ok, err, ms } when it finishes. */
function session(db, body, delayMs = 0) {
  return new Promise((resolve) => {
    const t0 = Date.now(); const out = []; const err = [];
    setTimeout(() => {
      const p = spawn(bin('psql'), [url(db), '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1', '-c', `set role authenticated; select set_config('request.jwt.claim.sub','${OWNER}',false); ${body}`], { stdio: ['ignore', 'pipe', 'pipe'] });
      p.stdout.on('data', (d) => out.push(String(d))); p.stderr.on('data', (d) => err.push(String(d)));
      p.on('close', (code) => resolve({ ok: code === 0, err: err.join('').replace(/\s+/g, ' ').trim(), ms: Date.now() - t0 - delayMs }));
    }, delayMs);
  });
}
const accept = (id) => `select decide_application('${id}','accepted');`;
const joined = (db, role) => Number(q(db, `select count(*) from public.applications where role_id='${role}' and status='accepted'`));
const members = (db, role) => Number(q(db, `select count(*) from public.project_members m where m.project_id='77777777-7777-4777-8777-777777777777' and m.role_title = (select title from public.project_roles where id='${role}')`));
const FULL = /This role is already filled/;

console.log('\n— the second request must WAIT for the first, then be refused');
{ const s = scenario('after', [2, 3]);
  const [a, b] = await Promise.all([session('after', `begin; ${accept(s.apps[2])} select pg_sleep(2.5); commit;`), session('after', accept(s.apps[3]), 600)]);
  check('K1 while the first acceptance is still open (not yet committed), the second request is held at the seat, then refused with the plain "role is already filled" message', a.ok && !b.ok && FULL.test(b.err) && b.ms >= 1500, `first ok ${a.ok}; second: ${b.err.slice(0, 90)}; waited ${b.ms} ms`);
  check('K2 afterwards exactly one person holds the seat and the other application is still pending', joined('after', s.role) === 1 && members('after', s.role) === 1 && Number(q('after', `select count(*) from public.applications where role_id='${s.role}' and status='pending'`)) === 1); }

console.log('\n— two requests at the same moment, repeated');
{ let bad = 0, rounds = 12; const detail = [];
  for (let i = 0; i < rounds; i++) { const s = scenario('after', [2, 3]); const r = await Promise.all([session('after', accept(s.apps[2])), session('after', accept(s.apps[3]))]);
    const wins = r.filter((x) => x.ok).length, full = r.filter((x) => !x.ok && FULL.test(x.err)).length; if (!(wins === 1 && full === 1 && joined('after', s.role) === 1 && members('after', s.role) === 1)) { bad++; detail.push(JSON.stringify(r.map((x) => x.err.slice(0, 50)))); } }
  check(`K3 ${rounds} rounds of two simultaneous acceptances for one seat: every round exactly one winner, one plain refusal, one member`, bad === 0, detail.join(' | ')); }
{ let bad = 0, rounds = 6; const detail = [];
  for (let i = 0; i < rounds; i++) { const s = scenario('after', [2, 3, 4, 5]); const r = await Promise.all([2, 3, 4, 5].map((n) => session('after', accept(s.apps[n]))));
    if (!(r.filter((x) => x.ok).length === 1 && r.filter((x) => !x.ok && FULL.test(x.err)).length === 3 && members('after', s.role) === 1)) { bad++; detail.push(JSON.stringify(r.map((x) => x.err.slice(0, 40)))); } }
  check(`K4 ${rounds} rounds with FOUR simultaneous acceptances for one seat: exactly one winner each time`, bad === 0, detail.join(' | ')); }

console.log('\n— the same application twice at once');
{ let bad = 0; for (let i = 0; i < 6; i++) { const s = scenario('after', [2]); const r = await Promise.all([session('after', accept(s.apps[2])), session('after', accept(s.apps[2]))]);
    const msgs = Number(q('after', `select count(*) from public.messages where kind='system' and body like '%User2 joined as R${seq}%'`));
    if (!(r.filter((x) => x.ok).length === 1 && r.some((x) => /no longer pending/.test(x.err)) && members('after', s.role) === 1 && msgs === 1)) bad++; }
  check('K5 accepting the SAME application twice at once: one succeeds, the other says it is no longer pending, one member, one welcome message', bad === 0, `bad rounds ${bad}`); }

console.log('\n— other roles of the same project are unaffected');
{ const s1 = scenario('after', [2]), s2 = scenario('after', [3], 'R', false);
  const [a, b] = await Promise.all([session('after', `begin; ${accept(s1.apps[2])} select pg_sleep(2); commit;`), session('after', accept(s2.apps[3]), 500)]);
  check('K6 simultaneous acceptances for two DIFFERENT roles both succeed, no deadlock and no error (the second only waits for the first to commit, because both stamp the same project row, exactly as before this change)', a.ok && b.ok && joined('after', s1.role) === 1 && joined('after', s2.role) === 1, `second finished after ${b.ms} ms; errors: ${a.err || b.err || 'none'}`); }

console.log('\n— simultaneous accept and decline of the same pair');
{ const s = scenario('after', [2, 3]);
  const r = await Promise.all([session('after', accept(s.apps[2])), session('after', `select decide_application('${s.apps[3]}','declined');`)]);
  check('K7 accepting one applicant while declining the other never errors and fills the seat once', r.every((x) => x.ok) && members('after', s.role) === 1); }

console.log('\n— control: the database BEFORE the fix');
{ let double = 0; for (let i = 0; i < 6; i++) { const s = scenario('before', [2, 3]); await Promise.all([session('before', accept(s.apps[2])), session('before', accept(s.apps[3]))]); if (members('before', s.role) === 2) double++; }
  check('K8 CONTROL: without migration 053 the same simultaneous race lets TWO people into one seat (so this test can detect the bug)', double >= 1, `${double} of 6 rounds over-filled the seat`);
  const s = scenario('before', [2, 3]); await session('before', accept(s.apps[2])); const second = await session('before', accept(s.apps[3]));
  check('K9 CONTROL: without 053 even two sequential acceptances both succeed (the bug as found on Preview)', second.ok && members('before', s.role) === 2, second.err); }

server.kill(); await new Promise((r) => setTimeout(r, 500)); fs.rmSync(work, { recursive: true, force: true });
done();
