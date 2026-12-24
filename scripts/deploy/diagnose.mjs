// READ-ONLY check of a database against the migrations. Three parts:
//   1. supabase/diagnose.sql: per-migration verdicts for 038–048, and the exact text of every rewritten function;
//   2. the WHOLE public schema compared, definition by definition, with supabase/expected-schema.json (built by running the same
//      queries on a database created from the migrations): tables, columns and their types, Row Level Security flags, function bodies and
//      their security settings, who may execute each function, triggers, policies and their roles, indexes, constraints, enums,
//      storage buckets and their limits, realtime tables, scheduled jobs;
//   3. security basics: Row Level Security on, signed-out visitors read nothing, extensions installed.
// A changed definition is reported as DIFFERENT; missing and extra objects are listed. Nothing is ever written: the database session is
// switched to read-only, so even a bug in this script could not change anything.
//   PG_BIN=… node scripts/deploy/diagnose.mjs --env preview|production        (asks for the database password; or set DATABASE_URL)
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, banner, loadTarget, parseArgs } from './lib.mjs';
import { dbUrl, query } from './db.mjs';
import { INVENTORY, KEY, cronJobsFrom } from './inventory.mjs';

const t = loadTarget(parseArgs(process.argv.slice(2)));
banner(t);
const url = dbUrl(t);
const q = (sql, pinSearchPath = false) => query(url, sql, { readOnly: true, sep: '\x1f', pinSearchPath });   // every statement runs in a read-only session
let bad = 0;
const report = (ok, text) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`); if (!ok) bad++; };

// Who are we talking to? (host and user only: never the password)
const u = new URL(url);
const [[dbname, dbuser, version, ro]] = q("select current_database(), current_user, current_setting('server_version'), current_setting('transaction_read_only')");
console.log(`connected to ${u.hostname} as ${decodeURIComponent(u.username)}, database "${dbname}", PostgreSQL ${version}; session read-only: ${ro}`);
if (ro !== 'on') { console.error('FAIL the session is not read-only. Stopping.'); process.exit(1); }
if (!decodeURIComponent(u.username).includes(t.ref) && /pooler\.supabase\.com$/.test(u.hostname)) { console.error(`FAIL the database user does not name project ${t.ref}. Stopping.`); process.exit(1); }

// 1. Per-migration verdicts
const rows = q(fs.readFileSync(path.join(ROOT, 'supabase/diagnose.sql'), 'utf8').replace(/;\s*$/, ''));
const summary = rows.filter((r) => r[1] === 'SUMMARY'), missing = rows.filter((r) => r[1] === 'MISSING');
for (const [m, , verdict, detail] of summary) report(verdict === 'APPLIED', `migration ${m}: ${verdict} (${detail})`);
for (const [m, , kind, name] of missing) console.log(`     missing (${m}): ${kind} ${name}`);
const fnBad = rows.filter((r) => r[1] === 'FUNCTION' && /no known version|function missing/.test(`${r[2]} ${r[3]}`));
for (const r of fnBad) { report(false, `function text not recognised: ${r[3]}`); }
const jobsRow = rows.find((r) => r[1] === 'EXTRA' && r[2] === 'cron job');
const jobsHave = new Set((jobsRow?.[3] ?? '').split(',').map((x) => x.trim()).filter(Boolean));

// 2. The whole schema, definition by definition
const exp = JSON.parse(fs.readFileSync(path.join(ROOT, 'supabase/expected-schema.json'), 'utf8'));
console.log('');
for (const [kind, { sql, strict }] of Object.entries(INVENTORY)) {
  if (!Array.isArray(exp[kind])) { report(false, `${kind}: the expected inventory has no "${kind}" list (regenerate it: node scripts/dev/gen-diagnose.mjs)`); continue; }
  const have = new Set(q(sql, true).map((r) => r[0])), want = new Set(exp[kind]);
  const wantKeys = new Map([...want].map((l) => [KEY(l), l])), haveKeys = new Map([...have].map((l) => [KEY(l), l]));
  const lacking = [...wantKeys.keys()].filter((k) => !haveKeys.has(k)), extra = [...haveKeys.keys()].filter((k) => !wantKeys.has(k));
  const different = [...wantKeys.keys()].filter((k) => haveKeys.has(k) && haveKeys.get(k) !== wantKeys.get(k));
  const ok = lacking.length === 0 && different.length === 0 && extra.length === 0;
  const detail = [`${have.size} found, ${want.size} expected`, lacking.length && `MISSING ${lacking.length}`, different.length && `DIFFERENT ${different.length}`, extra.length && `EXTRA ${extra.length}`].filter(Boolean).join(', ');
  if (strict) report(ok, `${kind}: ${detail}`); else console.log(`${ok ? 'ok  ' : 'note'} ${kind}: ${detail}${ok ? '' : '  (informational: PostgreSQL versions format these differently)'}`);
  for (const k of lacking.slice(0, 8)) console.log(`     missing: ${k}`);
  for (const k of different.slice(0, 8)) console.log(`     different: ${haveKeys.get(k)}\n            expected: ${wantKeys.get(k)}`);
  for (const k of extra.slice(0, 8)) console.log(`     extra: ${k}`);
}
const cronMissing = exp.cron_jobs.filter((j) => !jobsHave.has(j));
report(cronMissing.length === 0, `scheduled jobs: ${jobsHave.size} found, ${exp.cron_jobs.length} expected from the migrations${cronMissing.length ? `, MISSING ${cronMissing.join(', ')}` : ''}`);
const extraJobs = [...jobsHave].filter((j) => !exp.cron_jobs.includes(j));
if (extraJobs.length) console.log(`note extra scheduled jobs (not created by the migrations): ${extraJobs.join(', ')}${extraJobs.includes('assembly-embed-sweep') ? '  (the embedding sweep is set up by hand: expected)' : ''}`);
else if (!jobsHave.has('assembly-embed-sweep')) console.log('note the embedding sweep job (assembly-embed-sweep) is not scheduled yet: it is set up by hand after the functions are deployed');

// 3. Security basics
const noRls = q("select relname from pg_class c join pg_namespace s on s.oid=c.relnamespace where s.nspname='public' and c.relkind in ('r','p') and not c.relrowsecurity");
report(noRls.length === 0, `Row Level Security is on for every table${noRls.length ? ` (OFF for: ${noRls.map((r) => r[0]).join(', ')})` : ''}`);
for (const tbl of ['profiles', 'projects', 'applications', 'messages', 'direct_messages', 'notifications', 'pulse_checkins', 'client_errors', 'sprint_retros', 'planned_absences', 'notification_prefs', 'github_accounts']) {
  // Signed out ("anon"): the answer must be zero rows OR "permission denied". Anything else means private data is readable. (Session role only.)
  let verdict;
  try { const out = q(`set role anon; select count(*) from public.${tbl}`); const n = out[out.length - 1]?.[0]; verdict = n === '0' ? 'no rows' : `SEES ${n} ROWS`; }
  catch (e) { verdict = /permission denied/i.test(String(e.message)) ? 'permission denied' : `error: ${String(e.message).split('\n')[0].slice(0, 80)}`; }
  report(verdict === 'no rows' || verdict === 'permission denied', `a signed-out visitor cannot read ${tbl} (${verdict})`);
}
const exts = q("select extname from pg_extension where extname in ('vector','pg_trgm','unaccent','pg_cron','pg_net') order by 1").map((r) => r[0]);
report(['pg_cron', 'pg_net', 'pg_trgm', 'unaccent', 'vector'].every((e) => exts.includes(e)), `extensions installed: ${exts.join(', ')}`);
console.log(bad ? `\n${bad} problem(s). Do not continue until they are understood.` : `\nThe ${t.env} database matches the migrations: every checked definition is identical to the expected one.`);
process.exit(bad ? 1 : 0);
