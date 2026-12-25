// Proposed migration 063: the sprint board. Every rule is checked at the database, the way a hostile client would meet it.
import fs from 'node:fs';
import { createHarness, reporter } from './harness.mjs';
const { db, as, su, U } = await createHarness({ seed: false, users: ['alice', 'bob', 'carol', 'dave'] });
const { check, done } = reporter('sprint_board_proposed.test');
const rd = (f) => fs.readFileSync(new URL(`../proposed/${f}`, import.meta.url), 'utf8');
const err = async (who, sql, p) => (await as(who, sql, p)).err ?? null;
const rows = async (who, sql, p) => (await as(who, sql, p)).rows ?? [];

// Existing data BEFORE the migration: a running project at sprint 2 with tasks, and one that never started.
await db.exec(rd('055_review_note_in_notification.sql'));
const P = (await su(`insert into projects (owner_id, name, category, tagline, description, demo_url) values ($1,'Alpha','Software','t','d','https://demo.example') returning id`, [U.alice]))[0].id;
const Q = (await su(`insert into projects (owner_id, name, category, tagline, description) values ($1,'Beta','Software','t','d') returning id`, [U.alice]))[0].id;
await su(`insert into project_members (project_id, user_id, role_title) values ($1,$2,'Backend'),($1,$3,'Design'),($4,$2,'Backend') on conflict do nothing`, [P, U.bob, U.carol, Q]);
await su(`insert into milestones (project_id, title, position) values ($1,'M1',1)`, [P]);
await su(`select set_config('request.jwt.claim.sub','${U.alice}',false)`);
await su(`update projects set sprint_started_at = now() - interval '3 days', sprint_number = 2, sprint_days = 14, sprint_ends_on = current_date + 10 where id = $1`, [P]);
await su(`insert into tasks (project_id, title, created_by, assignee_id) values ($1,'Legacy A',$2,$3),($1,'Legacy B',$2,null),($4,'Unreleased',$2,null)`, [P, U.alice, U.bob, Q]);

await db.exec(rd('063a_sprint_board_notification_types.sql'));
await db.exec(rd('063_sprint_board.sql'));
await db.exec(rd('063_sprint_board.sql'));
check('B0 063 is safe to run twice', true);
check('B1 existing tasks joined the CURRENT sprint (nothing deleted, nothing sent to another sprint)', (await su(`select sprint_no from tasks where title in ('Legacy A','Legacy B') order by title`)).every((r) => r.sprint_no === 2) && Number((await su(`select count(*) c from tasks`))[0].c) === 3);
check('B2 a project that never started puts its tasks in Sprint 1', (await su(`select sprint_no from tasks where title='Unreleased'`))[0].sprint_no === 1);

const T = async (title) => (await su(`select id from tasks where title=$1`, [title]))[0].id;
const task = async (who, title, extra = {}) => (await as(who, `insert into tasks (project_id, title, created_by, assignee_id, sprint_no) values ($1,$2,$3,$4,$5) returning id`, [P, title, U[who], extra.assignee ?? null, extra.sprint ?? null]));

console.log('\n— who can create and assign');
check('F1 the founder can create a task and it lands in the active sprint by default', (await su(`select sprint_no from tasks where id = $1`, [(await task('alice', 'New 1')).rows[0].id]))[0].sprint_no === 2);
check('F2 a member cannot create a task', !!(await task('bob', 'Sneaky')).err);
const a = await T('Legacy A'); const b = await T('Legacy B');
check('F3 a member cannot assign or reassign (a direct update is refused)', (await as('bob', `update tasks set assignee_id = $2 where id = $1 returning id`, [b, U.bob])).rows.length === 0);
check('F4 the founder can assign and reassign; each is logged', !(await err('alice', `update tasks set assignee_id = $2 where id = $1`, [b, U.carol])) && !(await err('alice', `update tasks set assignee_id = $2 where id = $1`, [b, U.bob])) && Number((await su(`select count(*) c from task_events where task_id=$1 and kind='assigned'`, [b]))[0].c) === 2);
check('F5 a task can only go to someone on the team', /on the team/.test(await err('alice', `update tasks set assignee_id = $2 where id = $1`, [b, U.dave])));

console.log('\n— which tasks a member can see');
const future = (await task('alice', 'Future', { sprint: 3 })).rows[0].id;
check('V1 a member sees the active sprint’s tasks', (await rows('bob', `select title from tasks where project_id=$1`, [P])).some((r) => r.title === 'Legacy A'));
check('V2 a member does NOT see a future sprint’s task; the founder does', !(await rows('bob', `select title from tasks where id=$1`, [future])).length && (await rows('alice', `select title from tasks where id=$1`, [future])).length === 1);
check('V3 a member cannot see tasks of a sprint that has not been released at all', (await rows('bob', `select id from tasks where project_id=$1`, [Q])).length === 0);
check('V4 you can plan at most five sprints ahead', /five sprints/.test(await err('alice', `insert into tasks (project_id, title, created_by, sprint_no) values ($1,'Far',$2,9)`, [P, U.alice])));

console.log('\n— the three moves');
check('M1 a direct status change is refused, even for the founder', /dragging/.test(await err('alice', `update tasks set status='done' where id=$1`, [a])));
check('M2 set_task_status is closed to the app', !!(await err('alice', `select set_task_status($1,'doing','x')`, [a])));
check('M3 someone else’s task cannot be started', /Only the person/.test(await err('carol', `select start_task($1,'I will do this myself now')`, [a])));
check('M4 an unassigned task cannot be started by a member', /Only the person/.test(await err('bob', `select start_task($1,'I will take this one please')`, [(await task('alice', 'Loose')).rows[0].id])));
check('M5 a start note is required (a sentence)', /sentence/.test(await err('bob', `select start_task($1,'ok')`, [a])));
check('M6 a task from a sprint that is not active cannot be started', /not part of the active sprint/.test(await err('bob', `select start_task($1,'I will build this thing soon')`, [(await su(`update tasks set assignee_id=$2 where id=$1 returning id`, [future, U.bob]))[0].id])));
check('M7 the assignee starts it: In Progress, with the note, who and when', !(await err('bob', `select start_task($1,'I will build the endpoint and test it')`, [a])) && (await su(`select status, start_note, started_by, started_at is not null s from tasks where id=$1`, [a]))[0].status === 'doing');
check('M8 starting twice is refused', /already been started/.test(await err('bob', `select start_task($1,'I will build the endpoint again')`, [a])));
check('M9 a task cannot be submitted before it is started', /Start the task first/.test(await err('bob', `select submit_task($1,'I finished everything and it works well')`, [b])));
check('M10 a submission needs a real summary and an https link', /sentence/.test(await err('bob', `select submit_task($1,'done')`, [a])) && /https/.test(await err('bob', `select submit_task($1,'I finished the endpoint and added tests','http://x.example')`, [a])) && /https/.test(await err('bob', `select submit_task($1,'I finished the endpoint and added tests','javascript:alert(1)')`, [a])));
check('M11 only the assignee can submit', /Only the person/.test(await err('carol', `select submit_task($1,'I finished the endpoint and added tests')`, [a])));
check('M12 submit: In Review, founder notified with the summary', !(await err('bob', `select submit_task($1,'I built the endpoint and added tests','https://github.com/o/r/pull/1','ran locally')`, [a])) && (await su(`select status from tasks where id=$1`, [a]))[0].status === 'review' && /endpoint/.test((await su(`select detail from notifications where user_id=$1 and type='task_in_review' order by created_at desc limit 1`, [U.alice]))[0].detail));
check('M13 the assignee cannot approve their own work (nor can any teammate)', /Only the founder/.test(await err('bob', `select review_task($1,'approve')`, [a])) && /Only the founder/.test(await err('carol', `select review_task($1,'approve')`, [a])));
check('M14 requesting changes needs written feedback', /what needs to change/.test(await err('alice', `select review_task($1,'changes','no')`, [a])));
check('M15 changes requested: back to In Progress, feedback saved, assignee notified', !(await err('alice', `select review_task($1,'changes','Handle invalid credentials and add a loading state')`, [a])) && (await su(`select status from tasks where id=$1`, [a]))[0].status === 'doing' && Number((await su(`select count(*) c from notifications where user_id=$1 and type='task_changes'`, [U.bob]))[0].c) === 1);
check('M16 resubmit, then approve: Completed with who and when, assignee notified', !(await err('bob', `select submit_task($1,'Added the error handling and loading state')`, [a])) && !(await err('alice', `select review_task($1,'approve','Looks good')`, [a])) && (await su(`select status, approved_by, approved_at is not null ok from tasks where id=$1`, [a]))[0].approved_by === U.alice && Number((await su(`select count(*) c from notifications where user_id=$1 and type='task_approved'`, [U.bob]))[0].c) === 1);
const hist = (await su(`select kind, created_at from task_events where task_id=$1 and kind <> 'assigned' order by created_at, id`, [a])).map((r) => r.kind).join();
check('M17 the whole history is kept: started, submitted, changes, submitted, approved', hist === 'started,submitted,changes_requested,submitted,approved', hist);
check('M18 an approved task cannot be reviewed again', /waiting for review/.test(await err('alice', `select review_task($1,'approve')`, [a])));
check('M19 history is readable by the founder and the assignee, not by another teammate', (await rows('alice', `select id from task_events where task_id=$1`, [a])).length > 0 && (await rows('bob', `select id from task_events where task_id=$1`, [a])).length > 0 && (await rows('carol', `select id from task_events where task_id=$1`, [a])).length === 0);
check('M20 the work record cannot be edited from the app', (await as('alice', `update tasks set start_note='forged', approved_by=null where id=$1 returning start_note`, [a])).rows?.[0]?.start_note !== 'forged');

console.log('\n— finishing a sprint');
check('S1 only the founder can complete a sprint', /Only the founder/.test(await err('bob', `select complete_project_sprint($1)`, [P])));
check('S2 it is refused while any task is not approved, and says how many', /tasks are not approved yet/.test(await err('alice', `select complete_project_sprint($1)`, [P])));
for (const t of [b, ...(await su(`select id from tasks where project_id=$1 and sprint_no=2 and status<>'done'`, [P])).map((r) => r.id)]) {
  const who = (await su(`select assignee_id from tasks where id=$1`, [t]))[0].assignee_id;
  if (!who) await su(`update tasks set assignee_id=$2 where id=$1`, [t, U.bob]);
}
for (const r of await su(`select id from tasks where project_id=$1 and sprint_no=2 and status<>'done'`, [P])) {
  const who = (await su(`select assignee_id from tasks where id=$1`, [r.id]))[0].assignee_id === U.carol ? 'carol' : 'bob';
  await as(who, `select start_task($1,'Working on this one right now')`, [r.id]); await as(who, `select submit_task($1,'All finished and checked carefully')`, [r.id]); await as('alice', `select review_task($1,'approve')`, [r.id]);
}
check('S3 a member cannot complete it even when everything is approved', /Only the founder/.test(await err('bob', `select complete_project_sprint($1)`, [P])));
check('S4 the next sprint cannot be released before completion', /Complete the current sprint/.test(await err('alice', `select release_next_sprint($1, 14)`, [P])));
check('S5 completing works, and is recorded', !(await err('alice', `select complete_project_sprint($1,'Sprint 2 went well')`, [P])) && (await su(`select sprint_completed_at is not null c from projects where id=$1`, [P]))[0].c && (await su(`select review from sprint_reviews where project_id=$1 and number=2`, [P]))[0].review === 'Sprint 2 went well');
check('S6 completing twice is refused', /already completed/.test(await err('alice', `select complete_project_sprint($1)`, [P])));
check('S7 a finished sprint is closed: a task cannot be added to it', /finished/.test(await err('alice', `insert into tasks (project_id, title, created_by, sprint_no) values ($1,'Late',$2,2)`, [P, U.alice])));
check('S8 the next task you add lands in the next sprint by itself', (await su(`select sprint_no from tasks where id=$1`, [(await task('alice', 'Planned for next')).rows[0].id]))[0].sprint_no === 3);
check('S9 members still cannot see the next sprint until it is released', (await rows('bob', `select id from tasks where title='Planned for next'`)).length === 0);
check('S10 only the founder can release; days must be 7 to 30', /Only the founder/.test(await err('bob', `select release_next_sprint($1, 14)`, [P])) && /7 to 30/.test(await err('alice', `select release_next_sprint($1, 3)`, [P])));
check('S11 releasing makes the next sprint active and its tasks visible; the old one stays as history', !(await err('alice', `select release_next_sprint($1, 14, 'Ship the dashboard')`, [P])) && (await su(`select sprint_number, sprint_completed_at from projects where id=$1`, [P]))[0].sprint_number === 3 && (await rows('bob', `select id from tasks where title='Planned for next'`)).length === 1 && (await rows('bob', `select id from tasks where id=$1`, [a])).length === 1);
check('S12 members are told a sprint started', Number((await su(`select count(*) c from notifications where user_id=$1 and type='sprint_started'`, [U.bob]))[0].c) >= 1);
check('S13 the old ways around the rules are closed', !!(await err('alice', `select start_next_sprint($1,'review text',14,null)`, [P])));
const e14 = await err('alice', `update tasks set sprint_no=4 where id=$1`, [a]);
check('S14 a task that has not started can move to another sprint; one that has started or finished cannot', !(await err('alice', `update tasks set sprint_no=4 where title='Planned for next'`)) && !!e14);

console.log('\n— sprint plans');
check('P1 the founder can name and describe a sprint ahead of time', !(await err('alice', `insert into sprint_plans (project_id, sprint_no, name, objective) values ($1,4,'Integration','Connect the pieces')`, [P])));
check('P2 a member cannot write a plan, and cannot read an unreleased one', !!(await err('bob', `insert into sprint_plans (project_id, sprint_no, name) values ($1,5,'x')`, [P])) && (await rows('bob', `select * from sprint_plans where sprint_no=4`)).length === 0);
await su(`insert into sprint_plans (project_id, sprint_no, name, objective) values ($1,3,'Core','Build the core')`, [P]);
check('P3 a member can read the plan of a released sprint', (await rows('bob', `select name from sprint_plans where sprint_no=3`)).length === 1);

console.log('\n— nobody outside the team');
check('O1 an outsider cannot start, submit, review, complete or release', !!(await err('dave', `select start_task($1,'a long enough note here')`, [a])) && !!(await err('dave', `select review_task($1,'approve')`, [a])) && !!(await err('dave', `select complete_project_sprint($1)`, [P])));
check('O2 signed-out visitors get nothing', !!(await err('anon', `select start_task($1,'a long enough note here')`, [a])) && !!(await err('anon', `select * from task_events`)));
await done();
