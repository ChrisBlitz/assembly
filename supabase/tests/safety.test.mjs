// Report and block, push-token registration, the push trigger's resilience, nudges, "new teammate" alerts and the daily task-credit cap.
import { createHarness, reporter } from './harness.mjs';
const { db, as, su, U } = await createHarness();
const { check, denied, done } = reporter('safety.test');

const mkProject = async (owner, name) => (await as(owner, `insert into projects (owner_id, name, category, tagline, description) values ($1,$2,'Robotics','t','A robotics project description') returning id`, [U[owner], name])).rows[0].id;
const mkRole = async (owner, pid, title) => (await as(owner, `insert into project_roles (project_id, title, hours_per_week) values ($1,$2,6) returning id`, [pid, title])).rows[0].id;
const apply = (who, pid, rid) => as(who, `insert into applications (week1_proposal, stake_agreed_hours, project_id, role_id, applicant_id, message) values ('Ship the first screen', (select hours_per_week from project_roles where id = $2), $1,$2,$3,'hi') returning id`, [pid, rid, U[who]]);
const notes = (who, type) => su(`select * from notifications where user_id=$1 and type=$2`, [U[who], type]);

// ═══ Blocking ═══
console.log('\n— blocking');
const P = await mkProject('alice', 'Rover'); const R = await mkRole('alice', P, 'Dev');
check('B1 you can block someone, and only you can see that you did', !(await as('bob', `insert into user_blocks (blocked_id) values ($1)`, [U.alice])).err && (await as('bob', `select 1 from user_blocks`)).rows.length === 1 && (await as('alice', `select 1 from user_blocks`)).rows.length === 0, 'the blocked person must never be able to tell');
check('B2 you cannot block yourself, or block on someone else\'s behalf', denied(await as('bob', `insert into user_blocks (blocked_id) values ($1)`, [U.bob])) && denied(await as('carol', `insert into user_blocks (blocker_id, blocked_id) values ($1,$2)`, [U.bob, U.dave])));
check('B3 a blocked person cannot apply to the blocker\'s projects, and the message does not reveal why', await (async () => { await su(`delete from user_blocks`); await as('alice', `insert into user_blocks (blocked_id) values ($1)`, [U.bob]); const r = await apply('bob', P, R); return denied(r) && !/block/i.test(r.err); })());
check('B4 …and the blocker cannot apply to the blocked person\'s projects either (it works both ways)', await (async () => { const P2 = await mkProject('bob', 'Bob Co'); const R2 = await mkRole('bob', P2, 'Dev'); return denied(await apply('alice', P2, R2)); })());
check('B5 blocking stops direct messages in both directions', denied(await as('bob', `insert into direct_messages (sender_id, recipient_id, body) values ($1,$2,'hi')`, [U.bob, U.alice])) && denied(await as('alice', `insert into direct_messages (sender_id, recipient_id, body) values ($1,$2,'hi')`, [U.alice, U.bob])));
check('B6 unblocking restores everything', (await as('alice', `delete from user_blocks where blocked_id=$1 returning blocked_id`, [U.bob])).rows.length === 1 && !(await apply('bob', P, R)).err);
check('B8 a person can only unblock their own blocks', await (async () => { await as('bob', `insert into user_blocks (blocked_id) values ($1)`, [U.carol]); return (await as('dave', `delete from user_blocks where blocker_id=$1 returning 1`, [U.bob])).rows.length === 0; })());
check('B9 anonymous users can read nothing about blocks', await (async () => { const r = await as('anon', `select 1 from user_blocks`); return !!r.err || r.rows.length === 0; })());
check('B10 deleting an account removes its blocks (no dangling rows)', await (async () => { await as('erin', `insert into user_blocks (blocked_id) values ($1)`, [U.alice]); await as('erin', `select delete_my_account()`); return (await su(`select 1 from user_blocks where blocker_id=$1`, [U.erin])).length === 0; })());

// ═══ Reports ═══
console.log('\n— reports');
const reportIt = (who, kind, target, reason = 'spam', detail = '') => as(who, `insert into reports (kind, target_id, reason, detail) values ($1,$2,$3,$4) returning id`, [kind, target, reason, detail]);
check('R1 you can report a person, a project, a message or an update', !(await reportIt('bob', 'user', U.carol, 'harassment')).err && !(await reportIt('bob', 'project', P, 'scam')).err && !(await reportIt('bob', 'message', P, 'inappropriate')).err && !(await reportIt('bob', 'update', P, 'other', 'details')).err);
check('R2 reporting the same thing twice does not create duplicates', denied(await reportIt('bob', 'user', U.carol)));
check('R3 invalid reasons and kinds are rejected; details are limited to 500 characters', denied(await reportIt('carol', 'user', U.bob, 'because')) && denied(await reportIt('carol', 'planet', U.bob)) && denied(await reportIt('carol', 'user', U.bob, 'spam', 'x'.repeat(501))));
check('R4 you can only see your own reports, never someone else\'s, and nobody can read the whole table', (await as('bob', `select 1 from reports`)).rows.length === 4 && (await as('carol', `select 1 from reports`)).rows.length === 0);
check('R5 reports cannot be edited or retracted by the reporter (evidence stays)', (await as('bob', `update reports set status='dismissed' where reporter_id=$1 returning 1`, [U.bob])).rows.length === 0 && (await as('bob', `delete from reports where reporter_id=$1 returning 1`, [U.bob])).rows.length === 0);
check('R6 you cannot file a report in someone else\'s name', denied(await as('carol', `insert into reports (reporter_id, kind, target_id, reason) values ($1,'user',$2,'spam')`, [U.bob, U.dave])));
check('R7 report flooding is capped at 20 a day', await (async () => { let blocked = false; for (let i = 0; i < 25; i++) { const r = await as('dave', `insert into reports (kind, target_id, reason) values ('user', gen_random_uuid(), 'spam')`); if (r.err) { blocked = /a lot of reports/i.test(r.err); break; } } return blocked; })());
check('R8 moderators can find open reports from the SQL editor', (await su(`select count(*)::int c from reports where status='open'`))[0].c >= 4);

// ═══ Push tokens ═══
console.log('\n— push notifications');
const TOKEN = 'ExponentPushToken[abcdefghijklmnopqrstuv]';
check('P1 a phone registers its push token', !(await as('bob', `select register_push_token($1,'ios')`, [TOKEN])).err && (await as('bob', `select 1 from push_tokens`)).rows.length === 1);
check('P2 junk tokens are rejected', denied(await as('bob', `select register_push_token('not-a-token','ios')`)) && denied(await as('bob', `select register_push_token($1,'ios')`, ['ExponentPushToken[' + 'x'.repeat(400) + ']'])));
check('P3 when a phone changes hands the token moves to the new user (the old user stops getting that phone\'s alerts)', !(await as('carol', `select register_push_token($1,'ios')`, [TOKEN])).err && (await as('bob', `select 1 from push_tokens`)).rows.length === 0 && (await as('carol', `select 1 from push_tokens`)).rows.length === 1);
check('P4 nobody can read another person\'s tokens or write the table directly', (await as('dave', `select 1 from push_tokens`)).rows.length === 0 && denied(await as('dave', `insert into push_tokens (token, user_id) values ('ExponentPushToken[zzzzzzzzzzzzzzzz]', $1)`, [U.carol])));
check('P5 signing out removes only your own token', (await as('dave', `select unregister_push_token($1)`, [TOKEN])).err === undefined && (await as('carol', `select 1 from push_tokens`)).rows.length === 1 && (await as('carol', `select unregister_push_token($1)`, [TOKEN])).err === undefined && (await as('carol', `select 1 from push_tokens`)).rows.length === 0);
check('P6 anonymous users cannot register tokens', denied(await as('anon', `select register_push_token($1,'ios')`, [TOKEN])));
await as('bob', `select register_push_token($1,'ios')`, [TOKEN]);
check('P7 THE PUSH SENDER CAN NEVER BLOCK A NOTIFICATION: even with no push service available, the in-app notification is still created', await (async () => { const before = (await su(`select count(*)::int c from notifications where user_id=$1`, [U.bob]))[0].c; await apply('dave', await mkProject('carol', 'Push test'), await (async () => { const pid = (await su(`select id from projects where name='Push test'`))[0].id; return mkRole('carol', pid, 'Dev'); })()); return (await su(`select count(*)::int c from notifications where user_id=$1 and type='application_received'`, [U.carol]))[0].c >= 1; })());
check('P8 the push sender cannot be called by a user (it is a trigger function only)', denied(await as('bob', `select push_notification()`)));
check('P9 sensitive functions are closed to the public', (await su(`select has_function_privilege('anon', p.oid, 'execute') x from pg_proc p where p.proname in ('push_notification','send_nudges') and p.pronamespace='public'::regnamespace`)).every((r) => r.x === false));

// ═══ New teammate alerts ═══
console.log('\n— teammate alerts');
const PT = await mkProject('alice', 'Team Alerts'); const RT = await mkRole('alice', PT, 'Dev'); const RT2 = await mkRole('alice', PT, 'Designer');
const a1 = await apply('bob', PT, RT); await as('alice', `select decide_application($1,'accepted')`, [a1.rows[0].id]);
check('T1 accepting someone does not notify the owner who accepted them', (await notes('alice', 'member_joined')).length === 0);
const a2 = await apply('carol', PT, RT2); await as('alice', `select decide_application($1,'accepted')`, [a2.rows[0].id]);
check('T2 the existing teammate (Bob) is told when Carol joins; Carol is not told about herself; the acting owner is not', (await notes('bob', 'member_joined')).length === 1 && (await notes('carol', 'member_joined')).length === 0 && (await notes('alice', 'member_joined')).length === 0 && (await notes('bob', 'member_joined'))[0].actor_id === U.carol);
check('T3 creating a project (owner becomes the first member) sends no alert', (await su(`select count(*)::int c from notifications where type='member_joined' and project_id=$1`, [P]))[0].c === 0);

// ═══ Nudges ═══
console.log('\n— nudges');
const PN = await mkProject('frank', 'Nudge Me'); const RN = await mkRole('frank', PN, 'Dev'); const RN2 = await mkRole('frank', PN, 'QA');
const fresh = await apply('dave', PN, RN); const stale = await apply('grace', PN, RN2);
await su(`update applications set created_at = now() - interval '3 days' where id=$1`, [stale.rows[0].id]);
const n1 = (await su(`select public.send_nudges() r`))[0].r;
check('N1 an application waiting 3 days nudges the owner; a fresh one does not', n1.applications_waiting === 1 && (await notes('frank', 'application_waiting')).length === 1 && (await notes('frank', 'application_waiting'))[0].application_id === stale.rows[0].id);
check('N2 running it again does not nudge twice for the same application (no nagging)', (await su(`select public.send_nudges() r`))[0].r.applications_waiting === 0 && (await notes('frank', 'application_waiting')).length === 1);
check('N3 once the owner has moved it along, there is no nudge', await (async () => { const a = await apply('carol', PN, await mkRole('frank', PN, 'Ops')); await su(`update applications set created_at = now() - interval '4 days' where id=$1`, [a.rows[0].id]); await as('frank', `select set_application_stage($1,'reviewing')`, [a.rows[0].id]); await su(`select public.send_nudges()`); return (await notes('frank', 'application_waiting')).length === 1; })());
const PQ = await mkProject('grace', 'Quiet Team'); const RQ = await mkRole('grace', PQ, 'Dev'); const q = await apply('alice', PQ, RQ); await as('grace', `select decide_application($1,'accepted')`, [q.rows[0].id]);
check('N4 a team of two with no updates is not nudged in its first week', (await su(`select public.send_nudges() r`))[0].r.first_update_reminders === 0);
await su(`update project_members set joined_at = now() - interval '9 days' where project_id=$1`, [PQ]);
check('N5 after a week with no first update, the owner is reminded once', (await su(`select public.send_nudges() r`))[0].r.first_update_reminders === 1 && (await notes('grace', 'first_update_reminder')).length === 1 && (await su(`select public.send_nudges() r`))[0].r.first_update_reminders === 0);
check('N6 a team that has posted an update is never reminded', await (async () => { const PU = await mkProject('carol', 'Chatty'); const RU = await mkRole('carol', PU, 'Dev'); const u = await apply('dave', PU, RU); await as('carol', `select decide_application($1,'accepted')`, [u.rows[0].id]); await as('carol', `insert into project_updates (project_id, author_id, body) values ($1,$2,'We started')`, [PU, U.carol]); await su(`update project_members set joined_at = now() - interval '9 days' where project_id=$1`, [PU]); await su(`select public.send_nudges()`); return (await su(`select 1 from notifications where project_id=$1 and type='first_update_reminder'`, [PU])).length === 0; })());
check('N7 users cannot trigger nudges', denied(await as('frank', `select send_nudges()`)));

// ═══ Task credit cap ═══
console.log('\n— task credit cap');
const PC = await mkProject('alice', 'Cap Test'); const RC = await mkRole('alice', PC, 'Dev'); const cj = await apply('bob', PC, RC); await as('alice', `select decide_application($1,'accepted')`, [cj.rows[0].id]);
const done5 = async () => { const ids = []; for (let i = 0; i < 5; i++) { const t = (await as('alice', `insert into tasks (project_id, title, assignee_id) values ($1,$2,$3) returning id`, [PC, 'T' + i, U.bob])).rows[0].id; await su(`update tasks set created_at = now() - interval '5 hours' where id=$1`, [t]); await as('bob', `select set_task_status($1,'review')`, [t]); await as('alice', `select set_task_status($1,'done')`, [t]); ids.push(t); } return ids; };
await done5();
check('C1 finishing 5 real tasks in a day credits at most 3 (stops bulk-ticking)', (await su(`select tasks_done from contributions where project_id=$1 and user_id=$2`, [PC, U.bob]))[0].tasks_done === 3 && (await su(`select count(*)::int c from tasks where project_id=$1 and status='done'`, [PC]))[0].c === 5);
check('C2 the work still happened: all 5 are done and visible, only the credit is capped', (await su(`select count(*)::int c from tasks where project_id=$1 and status='done' and not credited`, [PC]))[0].c === 2);
check('C3 credit resumes the next day', await (async () => { await su(`update tasks set completed_at = now() - interval '2 days' where project_id=$1 and credited`, [PC]); const t = (await as('alice', `insert into tasks (project_id, title, assignee_id) values ($1,'Next day',$2) returning id`, [PC, U.bob])).rows[0].id; await su(`update tasks set created_at = now() - interval '5 hours' where id=$1`, [t]); await as('bob', `select set_task_status($1,'review')`, [t]); await as('alice', `select set_task_status($1,'done')`, [t]); return (await su(`select credited from tasks where id=$1`, [t]))[0].credited === true; })());

done();
