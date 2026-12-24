// The emergency rollback (supabase/rollback_041_048.sql) removes what 041–048 added, leaves everything older working,
// can be run twice, and the migrations can be applied again afterwards.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createHarness, reporter } from './harness.mjs';
const MIG = fileURLToPath(new URL('../migrations/', import.meta.url));
const ROLLBACK = fs.readFileSync(new URL('../rollback_041_048.sql', import.meta.url), 'utf8');
const { db, as, su, U } = await createHarness({ seed: false, users: ['alice', 'bob'] });
const { check, done } = reporter('rollback.test');

const P = (await as('alice', `insert into projects (owner_id, name, category, tagline, description) values ($1,'StudyMate','Education','Pitch here','A problem and a solution.') returning id`, [U.alice])).rows[0].id;
await su(`insert into project_members (project_id, user_id, role_title, joined_at) values ($1,$2,'Engineer', now() - interval '10 days') on conflict do nothing`, [P, U.bob]);
await su(`insert into direct_messages (sender_id, recipient_id, body) values ($1,$2,'keep me')`, [U.bob, U.alice]);
await as('bob', `insert into notification_prefs (user_id, mute_push) values ($1,'{team}')`, [U.bob]);
const has = async (t) => (await su(`select to_regclass('public.${t}') r`))[0].r !== null;

const run = async (sql) => { try { await db.exec(sql); return ''; } catch (e) { return String(e.message).split('\n')[0]; } };
check('R1 the rollback script runs without an error', (await run(ROLLBACK)) === '', await run(ROLLBACK));
const gone = ['discovery_events', 'project_embeddings', 'profile_embeddings', 'project_search', 'github_accounts', 'github_activity', 'notification_prefs', 'sprint_retros', 'retro_actions', 'planned_absences', 'client_errors'];
check('R2 all eleven tables that 041–048 added are gone', (await Promise.all(gone.map(has))).every((x) => !x));
check('R3 the 047 limits are gone and ordinary inserts still work', await (async () => { for (let i = 0; i < 35; i++) { const r = await as('bob', `insert into direct_messages (sender_id, recipient_id, body) values ($1,$2,$3)`, [U.bob, U.alice, `m${i}`]); if (r.err) return false; } return true; })());
check('R4 data in the older tables is untouched (the project, the first message)', (await su(`select count(*)::int n from projects where id=$1`, [P]))[0].n === 1 && (await su(`select count(*)::int n from direct_messages where body='keep me'`))[0].n === 1);
check('R5 the older functions and guards are intact (decide, push wording, membership guard, badge rule)', (await su(`select count(*)::int n from pg_proc where pronamespace='public'::regnamespace and proname in ('push_notification','_badge_eligible','guard_member_fields','delete_my_account','project_showcase')`))[0].n === 5
  && (await su(`select count(*)::int n from information_schema.triggers where trigger_name = 'a_guard_member_fields'`))[0].n >= 1);
check('R6 the rollback can be run a second time', (await run(ROLLBACK)) === '');
let again = ''; for (const f of fs.readdirSync(MIG).filter((f) => /^04[1-9]/.test(f)).sort()) { const e = await run(fs.readFileSync(MIG + f, 'utf8')); if (e) again += `${f}: ${e}; `; }
check('R7 migrations 041–049 apply again afterwards', again === '', again);
check('R8 and the new tables are back', (await Promise.all(gone.map(has))).every(Boolean));

// ── Migration 049 has its own, smaller rollback ──
const R49 = fs.readFileSync(new URL('../rollback_049.sql', import.meta.url), 'utf8');
await as('bob', `insert into discovery_events (user_id, project_id, kind, surface, variant, scoring_version, ranked_with) values ($1,$2,'impression','discover','control','w1:abc12345','weighted')`, [U.bob, P]);
await su(`select set_account_kind($1,'test')`, [U.bob]);
const evBefore = (await su(`select count(*)::int n from discovery_events`))[0].n;
check('R9 rollback_049 runs without an error', (await run(R49)) === '', await run(R49));
check('R10 it removes the account-kind tools and the by-scoring report', !(await has('internal_email_rules')) && (await su(`select count(*)::int n from pg_proc where pronamespace='public'::regnamespace and proname in ('account_kind','set_account_kind','recommendation_report_by_scoring')`))[0].n === 0);
check('R11 it keeps every event and the scoring version already recorded', (await su(`select count(*)::int n from discovery_events`))[0].n === evBefore && (await su(`select scoring_version v from discovery_events where user_id=$1`, [U.bob]))[0].v === 'w1:abc12345');
check('R12 events, applications and the reports work again with the older definitions', !(await as('bob', `insert into discovery_events (user_id, project_id, kind, surface, variant) values ($1,$2,'open','discover','control')`, [U.bob, P])).err && (await su(`select * from recommendation_report(30)`)).length >= 1 && (await su(`select * from recommendation_lift(30)`)).length === 1);
check('R13 rollback_049 can be run a second time', (await run(R49)) === '');
check('R14 and 049 applies again afterwards, restoring the private group and the account kinds', (await run(fs.readFileSync(MIG + '049_scoring_version_and_account_kind.sql', 'utf8'))) === '' && (await as('bob', `select rec_variant_of($1) v`, [U.alice])).rows[0]?.v === null && (await has('internal_email_rules')));
done();
