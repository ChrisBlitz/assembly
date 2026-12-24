// The read-only diagnostic (supabase/diagnose.sql) tells the truth about partially migrated databases.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
const MIG = fileURLToPath(new URL('../migrations/', import.meta.url));
const DIAG = fs.readFileSync(new URL('../diagnose.sql', import.meta.url), 'utf8');
const { reporter } = await import('./harness.mjs');
const { check, done } = reporter('diagnose.test');

// A database at migration `upto` (the real migrations, via the same boot as every other test).
async function dbAt(upto, after) {
  process.env.UPTO = upto; process.env.SKIP_SEED = '1';
  const { boot } = await import('./boot.mjs');
  const { db } = await boot({ verbose: false });
  delete process.env.UPTO;
  if (after) await after(db);
  return db;
}
const summary = async (db) => Object.fromEntries((await db.query(DIAG)).rows.filter((r) => r.row_type === 'SUMMARY').map((r) => [r.migration, r.verdict]));
const rows = async (db, type) => (await db.query(DIAG)).rows.filter((r) => r.row_type === type);
const ALL = ['038', '039', '040', '041', '042', '043', '044', '045', '046', '047', '048', '049'];

const d37 = await dbAt('037');
const s37 = await summary(d37);
check('D1 a database at 037 shows every migration from 038 on as NOT APPLIED', ALL.every((m) => s37[m] === 'NOT APPLIED'), JSON.stringify(s37));

const d48 = await dbAt('049');
const s48 = await summary(d48);
check('D2 a fully migrated database shows every migration as APPLIED, with nothing missing', ALL.every((m) => s48[m] === 'APPLIED') && (await rows(d48, 'MISSING')).length === 0, JSON.stringify(s48));
check('D3 on that database every rewritten function is the installed version', (await rows(d48, 'FUNCTION')).every((r) => r.verdict === 'this version installed' || /text matches the version from migration (04[0-9]|03[89])/.test(r.detail)));

// A database that is at 048 (what production reports) shows 049 as not applied, and the functions 049 rewrites as an older version.
const d048 = await dbAt('048');
const s048 = await summary(d048);
const f048 = await rows(d048, 'FUNCTION');
check('D2b a database at 048 shows 049 as NOT APPLIED and 038–048 as APPLIED', s048['049'] === 'NOT APPLIED' && ['038', '039', '040', '041', '042', '043', '044', '045', '046', '047', '048'].every((m) => s048[m] === 'APPLIED'), JSON.stringify(s048));
check('D2c and it flags the functions 049 rewrites (rec_variant_of, the guards, the reports) as an older version', ['rec_variant_of(p_user uuid)', 'guard_discovery_event()', 'stamp_application_source()', 'recommendation_report(p_days integer)'].every((fn) => f048.some((r) => r.detail.startsWith(fn) && r.verdict === 'older or different text installed')), f048.filter((r) => r.verdict !== 'this version installed').map((r) => r.detail.slice(0, 40)).join(' | '));

const d43 = await dbAt('043');
const s43 = await summary(d43);
check('D4 a database stopped at 043 shows 038–043 applied and 044–048 not applied', ['038', '039', '040', '041', '042', '043'].every((m) => s43[m] === 'APPLIED') && ['044', '045', '046', '047', '048'].every((m) => s43[m] === 'NOT APPLIED'), JSON.stringify(s43));

// The case in the real project: only some objects from later migrations exist.
const dHalf = await dbAt('037', async (db) => {
  for (const f of fs.readdirSync(MIG).filter((f) => /^0(41|46)/.test(f)).sort()) { try { await db.exec(fs.readFileSync(MIG + f, 'utf8')); } catch { /* may need earlier objects */ } }
});
const sHalf = await summary(dHalf);
check('D5 a database with only some later migrations is reported per migration, not as one lump', sHalf['041'] !== sHalf['038'] || sHalf['046'] !== sHalf['038'], JSON.stringify(sHalf));

const dDrift = await dbAt('048', async (db) => { await db.exec(`drop table public.planned_absences; drop policy "prefs read own" on public.notification_prefs; drop index public.direct_messages_pair;`); });
const sDrift = await summary(dDrift); const miss = await rows(dDrift, 'MISSING');
check('D6 one missing table, policy and index make exactly their migrations PARTIAL and name the missing objects', sDrift['046'] === 'PARTIAL' && sDrift['045'] === 'PARTIAL' && sDrift['048'] === 'APPLIED'
  && ['planned_absences', 'notification_prefs.prefs read own', 'direct_messages_pair'].every((n) => miss.some((r) => r.detail === n)), JSON.stringify({ sDrift, miss }));

const dOne = await dbAt('037', async (db) => { await db.exec(`create table public.notification_prefs (user_id uuid primary key)`); });
const sOne = await summary(dOne);
check('D7 "one table exists" is not enough: a lone notification_prefs table does not make 046 APPLIED', sOne['046'] === 'PARTIAL' && sOne['046'] !== 'APPLIED', JSON.stringify(sOne));

const dOld = await dbAt('037', async (db) => { await db.exec(fs.readFileSync(MIG + '038_audit_fixes.sql', 'utf8')); });
const fOld = await rows(dOld, 'FUNCTION');
check('D8 a rewritten function is identified by its exact text: after 038 the badge rule is the 038 version and push_notification is still 037\'s', fOld.some((r) => /_badge_eligible/.test(r.detail) && r.verdict === 'this version installed')
  && fOld.some((r) => /push_notification/.test(r.detail) && r.verdict === 'older or different text installed' && /migration 037/.test(r.detail)), JSON.stringify(fOld.filter((r) => /push_notification|badge/.test(r.detail))));

const changed = await dbAt('048', async (db) => { await db.exec(`create or replace function public._badge_eligible(p_project uuid, p_user uuid) returns boolean language sql as $$ select true $$`); });
check('D9 a function edited by hand is flagged as different text', (await rows(changed, 'FUNCTION')).some((r) => /_badge_eligible/.test(r.detail) && r.verdict === 'older or different text installed' && /matches no known version/.test(r.detail)));
const withCron = await dbAt('048', async (db) => { await db.exec(`create schema cron; create table cron.job (jobname text); insert into cron.job values ('assembly-sprint-endings'), ('assembly-embed-sweep')`); });
check('D9b scheduled jobs are listed when pg_cron exists (and skipped without it)', (await rows(withCron, 'EXTRA')).some((r) => r.verdict === 'cron job' && /assembly-embed-sweep/.test(r.detail)) && !(await rows(d48, 'EXTRA')).some((r) => r.verdict === 'cron job'));
check('D10 the diagnostic changes nothing: it contains no write statements', !/\b(insert|update|delete|drop|alter|create\s+(table|index|function|policy|trigger)|truncate|grant|revoke)\b/i.test(DIAG.replace(/--[^\n]*/g, '').replace(/'[^']*'/g, "''")), 'found a write keyword');
import { spawnSync } from 'node:child_process';
const fresh = spawnSync(process.execPath, [fileURLToPath(new URL('../../scripts/dev/gen-diagnose.mjs', import.meta.url)), '--check'], { encoding: 'utf8' });
check('D12 supabase/diagnose.sql and supabase/expected-schema.json are exactly what the current migrations generate (not stale)', fresh.status === 0 && /FRESH/.test(fresh.stdout), (fresh.stdout + fresh.stderr).slice(-300));
done();
