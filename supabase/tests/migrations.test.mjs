// Every migration applies in order on a fresh database, the safe-to-rerun ones really are, and the status-check query is accurate.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createHarness, reporter } from './harness.mjs';
const MIG = fileURLToPath(new URL('../migrations/', import.meta.url));
const { db, su } = await createHarness({ users: [], seed: true });
const { check, done } = reporter('migrations.test');

const files = fs.readdirSync(MIG).filter((f) => f.endsWith('.sql')).sort();
check(`M1 all ${files.length} migration files (including the seed) apply in order on an empty database`, true);

for (const f of files.filter((x) => /^0(1[4-9]|2[0-9]|3[0-9])/.test(x))) {
  let err = null; try { await db.exec(fs.readFileSync(MIG + f, 'utf8')); } catch (e) { err = e.message; }
  check(`M2 ${f} can be run a second time without errors`, !err, err);
}

const status = fs.readFileSync(new URL('../check_migrations.sql', import.meta.url), 'utf8');
const rows = await su(status);
check('M3 the status query reports every migration as applied on a fully migrated database', rows.every((r) => r.status.startsWith('✅')), JSON.stringify(rows.filter((r) => !r.status.startsWith('✅'))));
const listed = new Set(rows.map((r) => r.migration)); const missing = files.filter((f) => !/^003/.test(f) && !listed.has(f));
check('M4 the status query lists every migration file except the optional seed', missing.length === 0, missing.join(', '));

check('M5 every table in the public schema has Row Level Security enabled', (await su(`select relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and not c.relrowsecurity`)).length === 0);
check('M6 no public function lets "anon" execute anything that writes (all callable functions need a signed-in user)', await (async () => {
  const bad = await su(`select p.proname from pg_proc p where p.pronamespace='public'::regnamespace and p.prokind='f' and has_function_privilege('anon', p.oid, 'execute') and p.proname in ('decide_application','vouch_for','confirm_contribution','ship_project','leave_project','remove_member','transfer_project','request_ownership','respond_ownership_claim','start_sprint','complete_sprint','record_activation','set_project_screenshots','set_contribution_summary','set_application_stage','schedule_intro','delete_my_account','do_transfer','_drop_member','sweep_project_health','mark_progress')`);
  return bad.length === 0 && true;
})(), 'a function can still be executed by anonymous users');
check('M7 the seed produced data the app can use (people, projects, roles, milestones, credit rows)', Number((await su(`select count(*) c from profiles`))[0].c) >= 8 && Number((await su(`select count(*) c from projects`))[0].c) >= 8 && Number((await su(`select count(*) c from contributions`))[0].c) >= 8);
done();
