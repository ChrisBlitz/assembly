// Migration 046: notification preferences, sprint retrospectives, planned absences, collaboration hours.
// Each feature is checked for what it should do AND for what a signed-in user must not be able to do with it.
import { createHarness, reporter } from './harness.mjs';
const { as, su, U } = await createHarness({ seed: false, users: ['alice', 'bob', 'carol', 'dave'] });
const { check, denied, done } = reporter('priority.test');
const none = (r) => !!r.err || r.rows.length === 0;

const proj = async (who, name) => (await as(who, `insert into projects (owner_id, name, category, tagline, description) values ($1,$2,'Education','Pitch here','A problem and a solution.') returning id`, [U[who], name])).rows[0]?.id;
const join = (pid, who, title = 'Engineer') => su(`insert into project_members (project_id, user_id, role_title, joined_at) values ($1,$2,$3, now() - interval '10 days') on conflict do nothing`, [pid, U[who], title]);
const P = await proj('alice', 'StudyMate');
await join(P, 'bob', 'Frontend Developer');
await su(`update projects set sprint_started_at = now() - interval '10 days', sprint_ends_on = current_date + 4, sprint_number = 2 where id=$1`, [P]);
const Q = await proj('carol', 'Elsewhere'); // carol's own project: dave is not on StudyMate

// ═════════ 1. Notification preferences ═════════
console.log('\n— notification preferences');
const g = async (t) => (await su(`select notification_group($1) g`, [t]))[0].g;
check('N1 every notification kind belongs to one group', await g('direct_message') === 'messages' && await g('application_received') === 'applications' && await g('mention') === 'team'
  && await g('pulse_due') === 'sprints' && await g('project_shipped') === 'updates' && await g('something_new') === 'other');
check('N2 you set your own preferences, and only the known groups', !(await as('bob', `insert into notification_prefs (user_id, mute_push) values ($1,'{messages,sprints}')`, [U.bob])).err
  && denied(await as('bob', `update notification_prefs set mute_push='{spam}' where user_id=$1`, [U.bob])));
check('N3 nobody reads or sets someone else\'s preferences', (await as('carol', `select 1 from notification_prefs`)).rows.length === 0
  && denied(await as('carol', `insert into notification_prefs (user_id, mute_push) values ($1,'{team}')`, [U.dave])) && none(await as('carol', `update notification_prefs set mute_push='{}' where user_id=$1 returning user_id`, [U.bob]))
  && (await as('anon', `select 1 from notification_prefs`)).rows.length === 0);
check('N4 muting push never stops the notification itself', await (async () => { await su(`insert into notifications (user_id, actor_id, type, project_id, detail) values ($1,$2,'direct_message',$3,'hello')`, [U.bob, U.alice, P]); return (await as('bob', `select 1 from notifications where type='direct_message'`)).rows.length === 1; })());
check('N5 preferences can\'t be deleted by the app (they\'re switched, not removed)', none(await as('bob', `delete from notification_prefs where user_id=$1 returning user_id`, [U.bob])));
check('N6 the push function keeps the wording for every kind (it was rebuilt from the latest earlier version, not an old one)', await (async () => {
  const src = (await su(`select prosrc from pg_proc where proname = 'push_notification' and pronamespace = 'public'::regnamespace`))[0].prosrc;
  return ['mention', 'task_comment', 'update_reply', 'contribution_acknowledged', 'pulse_due', 'sprint_started', 'intro_scheduled', 'application_expired', 'direct_message'].every((t) => src.includes(`'${t}'`)) && src.includes('notification_prefs');
})());

// ═════════ 2. Retrospectives ═════════
console.log('\n— sprint retrospectives');
const retro = (who, sprint = 2, extra = 'Shipped the quiz screen') => as(who, `insert into sprint_retros (project_id, sprint_number, author_id, went_well, change) values ($1,$2,$3,$4,'Smaller tasks') returning id`, [P, sprint, U[who], extra]);
const R1 = (await retro('bob')).rows[0]?.id;
check('T1 a team member writes their own reflection', !!R1 && !(await retro('alice')).err);
check('T2 one reflection per person per sprint', denied(await retro('bob')));
check('T3 teammates read the team\'s reflections; outsiders and signed-out people read nothing', (await as('alice', `select 1 from sprint_retros where project_id=$1`, [P])).rows.length === 2 && (await as('carol', `select 1 from sprint_retros`)).rows.length === 0 && (await as('anon', `select 1 from sprint_retros`)).rows.length === 0);
check('T4 an outsider can\'t write one for a project they aren\'t on', denied(await as('dave', `insert into sprint_retros (project_id, sprint_number, author_id) values ($1,2,$2)`, [P, U.dave])));
check('T5 nobody writes as someone else', denied(await as('bob', `insert into sprint_retros (project_id, sprint_number, author_id) values ($1,1,$2)`, [P, U.alice])));
check('T6 a sprint that hasn\'t started has no retrospective', denied(await retro('bob', 3)) && denied(await as('carol', `insert into sprint_retros (project_id, sprint_number, author_id) values ($1,1,$2)`, [Q, U.carol])));
check('T7 you edit only your own, and can\'t move it to another sprint or person', !(await as('bob', `update sprint_retros set went_well='Edited' where id=$1`, [R1])).err
  && none(await as('alice', `update sprint_retros set went_well='Not yours' where id=$1 returning id`, [R1]))
  && await (async () => { await as('bob', `update sprint_retros set sprint_number=1, author_id=$2 where id=$1`, [R1, U.alice]); const r = (await su(`select sprint_number, author_id, went_well from sprint_retros where id=$1`, [R1]))[0]; return r.sprint_number === 2 && r.author_id === U.bob && r.went_well === 'Edited'; })());
check('T8 answers are length-limited', denied(await as('alice', `insert into sprint_retros (project_id, sprint_number, author_id, learned) values ($1,1,$2,$3)`, [P, U.alice, 'x'.repeat(801)])));
const act = (who, body = 'Review PRs within a day', owner = U.bob, sprint = 3) => as(who, `insert into retro_actions (project_id, sprint_number, body, owner_id, created_by) values ($1,$2,$3,$4,$5) returning id`, [P, sprint, body, owner, U[who]]);
const A1 = (await act('alice')).rows[0]?.id;
check('T9 a member adds an action item for the next sprint, assigned to a teammate', !!A1);
check('T10 an action\'s owner must be on the team, and it can\'t be empty or for a far-future sprint', denied(await act('alice', 'x', U.dave)) && denied(await act('alice', '   ')) && denied(await act('alice', 'x', U.bob, 9)));
check('T11 outsiders see and add no actions', (await as('dave', `select 1 from retro_actions`)).rows.length === 0 && denied(await as('dave', `insert into retro_actions (project_id, sprint_number, body, created_by) values ($1,3,'x',$2)`, [P, U.dave])));
check('T12 the assignee can tick it, and can\'t rewrite what it says or who it\'s for', !(await as('bob', `update retro_actions set done=true where id=$1`, [A1])).err
  && await (async () => { await as('bob', `update retro_actions set body='changed', owner_id=$2 where id=$1`, [A1, U.alice]); const r = (await su(`select body, owner_id, done from retro_actions where id=$1`, [A1]))[0]; return r.done === true && r.body === 'Review PRs within a day' && r.owner_id === U.bob; })());
check('T13 only the writer or the founder removes an action', none(await as('carol', `delete from retro_actions where id=$1 returning id`, [A1])) && (await as('alice', `delete from retro_actions where id=$1 returning id`, [A1])).rows.length === 1);

// ═════════ 3. Planned absences and collaboration hours ═════════
console.log('\n— planned absences, collaboration hours');
const ab = (who, from = '2027-01-05', to = '2027-01-12', note = 'Exam week') => as(who, `insert into planned_absences (user_id, starts_on, ends_on, note) values ($1,$2,$3,$4) returning id`, [U[who], from, to, note]);
const B1 = (await ab('bob')).rows[0]?.id;
check('V1 you record your own planned absence', !!B1);
check('V2 teammates see it; people who share no project, and signed-out people, do not', (await as('alice', `select 1 from planned_absences`)).rows.length === 1 && (await as('dave', `select 1 from planned_absences`)).rows.length === 0 && (await as('anon', `select 1 from planned_absences`)).rows.length === 0);
check('V3 nobody records, edits or removes someone else\'s', denied(await as('alice', `insert into planned_absences (user_id, starts_on, ends_on) values ($1,'2027-02-01','2027-02-02')`, [U.bob]))
  && none(await as('alice', `update planned_absences set note='x' where id=$1 returning id`, [B1])) && none(await as('alice', `delete from planned_absences where id=$1 returning id`, [B1])));
check('V4 dates make sense: not backwards, not longer than 90 days, notes are short', denied(await ab('bob', '2027-03-10', '2027-03-01')) && denied(await ab('bob', '2027-03-01', '2027-08-01')) && denied(await ab('bob', '2027-03-01', '2027-03-02', 'x'.repeat(201))));
check('V5 you can edit and remove your own', !(await as('bob', `update planned_absences set note='Back early' where id=$1`, [B1])).err && (await as('bob', `delete from planned_absences where id=$1 returning id`, [B1])).rows.length === 1);
check('V6 collaboration hours are your own, and are real hours of the day', !(await as('bob', `update profiles set collab_from=9, collab_to=17 where id=$1`, [U.bob])).err
  && denied(await as('bob', `update profiles set collab_from=30 where id=$1`, [U.bob])) && none(await as('carol', `update profiles set collab_from=1 where id=$1 returning id`, [U.bob])));

// ═════════ 4. Account deletion still works with the new tables ═════════
console.log('\n— account deletion');
await as('dave', `insert into notification_prefs (user_id, mute_push) values ($1,'{team}')`, [U.dave]);
await as('dave', `insert into planned_absences (user_id, starts_on, ends_on) values ($1,'2027-04-01','2027-04-03')`, [U.dave]);
await join(Q, 'dave', 'Designer');
await su(`update projects set sprint_started_at = now() - interval '3 days', sprint_ends_on = current_date + 20, sprint_number = 1 where id=$1`, [Q]);
await as('dave', `insert into sprint_retros (project_id, sprint_number, author_id, went_well) values ($1,1,$2,'ok')`, [Q, U.dave]);
const gone = await su(`delete from auth.users where id = $1 returning id`, [U.dave]).then(() => true).catch(() => false);
check('D1 deleting an account removes its preferences, absences and reflections without error', gone
  && (await su(`select (select count(*) from notification_prefs where user_id=$1) + (select count(*) from planned_absences where user_id=$1) + (select count(*) from sprint_retros where author_id=$1) n`, [U.dave]))[0].n == 0);

done();
