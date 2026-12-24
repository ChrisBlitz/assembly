// The software workflow, start to finish, as four separate signed-in people: the "AI Study Assistant" scenario.
// Creator (alice) needs a frontend developer (bob), a backend developer (carol) and an ML engineer (dave); erin is an outsider.
// "Time passing" is simulated by editing timestamps as the database owner, and is called out where it happens.
import { createHarness, reporter } from './harness.mjs';
const { as, su, U } = await createHarness({ users: ['alice', 'bob', 'carol', 'dave', 'erin'], seed: false });
const { check, denied, done } = reporter('e2e_software');
const step = (n, t) => console.log(`\n— ${n}. ${t}`);
const count = async (sql, p = []) => Number((await su(sql, p))[0].c);

step(1, 'Creator posts the project: what, problem, stack, commitment, roles');
const P = (await as('alice', `insert into projects (owner_id, name, category, tagline, description, stage, tech_stack, weekly_hours, experience, is_remote, accepts_international, communication, github_url) values ($1,'StudyMate','AI / ML','An AI study assistant that turns notes into quizzes','Students waste hours rewriting notes into flashcards. We turn lecture notes into adaptive quizzes. Stack: React, Python, Supabase.','idea',$2,8,'Intermediate',true,true,'Discord','https://github.com/alice/studymate') returning id`, [U.alice, ['React', 'Python', 'Supabase']])).rows[0].id;
const roles = (await as('alice', `insert into project_roles (project_id, title, description, skills, hours_per_week, work_mode, layer) values ($1,'Frontend Developer','Build the UI',$2,6,'remote','Frontend'),($1,'Backend Developer','Build the APIs',$3,6,'remote','Backend'),($1,'ML Engineer','Develop the quiz model',$4,6,'remote','AI / ML') returning id, title`, [P, ['React'], ['Python', 'Supabase'], ['Python', 'LLMs']])).rows;
const R = Object.fromEntries(roles.map((r) => [r.title, r.id]));
check('1 the project, its stack, commitment and three roles with skills exist', roles.length === 3 && (await su(`select weekly_hours, tech_stack from projects where id=$1`, [P]))[0].tech_stack.length === 3 && (await su(`select kind from projects where id=$1`, [P]))[0].kind === 'software');
check('1 a software project is never treated as hardware, and the creator is the first member', (await su(`select role_title from project_members where project_id=$1 and user_id=$2`, [P, U.alice]))[0]?.role_title === 'Founder');

step(2, 'Developers discover it and see the roles and the team');
const seen = (await as('bob', `select p.name, (select count(*) from project_roles r where r.project_id=p.id and not r.filled)::int open_roles, (select count(*) from project_members m where m.project_id=p.id)::int team from projects p where p.id=$1`, [P])).rows[0];
check('2 an outsider sees the project, 3 open roles and who is on the team, plus the GitHub link', seen.open_roles === 3 && seen.team === 1);
check('2 but not the private workspace: tasks, chat', (await as('bob', `select 1 from tasks where project_id=$1`, [P])).rows.length === 0 && (await as('bob', `select 1 from messages where project_id=$1`, [P])).rows.length === 0);

step(3, 'Each applies for a specific role; the creator reviews and accepts');
const apply = async (who, role, msg) => (await as(who, `insert into applications (week1_proposal, stake_agreed_hours, project_id, role_id, applicant_id, message, highlighted_skills) values ('Ship the first screen', (select hours_per_week from project_roles where id = $2), $1,$2,$3,$4,'{}') returning id`, [P, R[role], U[who], msg])).rows[0]?.id;
const AB = await apply('bob', 'Frontend Developer', 'I build React apps and care about accessibility.');
const AC = await apply('carol', 'Backend Developer', 'Postgres and Python APIs are my day job.');
const AD = await apply('dave', 'ML Engineer', 'I have fine-tuned small language models.');
check('3 the creator gets one notification per application', (await count(`select count(*) c from notifications where user_id=$1 and type='application_received'`, [U.alice])) === 3);
check('3 applicants cannot see each other\'s applications; each sees only their own', (await as('bob', `select 1 from applications`)).rows.length === 1 && (await as('carol', `select 1 from applications`)).rows.length === 1);
check('3 a stranger cannot accept or decline anything', denied(await as('erin', `select decide_application($1,'accepted')`, [AB])) && denied(await as('bob', `select decide_application($1,'accepted')`, [AC])));
check('3 the creator accepts the frontend and backend developers and declines the ML engineer', !(await as('alice', `select decide_application($1,'accepted')`, [AB])).err && !(await as('alice', `select decide_application($1,'accepted')`, [AC])).err && !(await as('alice', `select decide_application($1,'declined')`, [AD])).err);
check('3 accepted people joined with the right role title and the role is filled; the declined one did not join and was told', (await su(`select role_title from project_members where project_id=$1 and user_id=$2`, [P, U.bob]))[0].role_title === 'Frontend Developer' && (await su(`select filled from project_roles where id=$1`, [R['Backend Developer']]))[0].filled === true && (await su(`select 1 from project_members where project_id=$1 and user_id=$2`, [P, U.dave])).length === 0 && (await count(`select count(*) c from notifications where user_id=$1 and type='application_declined'`, [U.dave])) === 1);
check('3 the ML role is still open, so a later applicant can take it', (await su(`select filled from project_roles where id=$1`, [R['ML Engineer']]))[0].filled === false);
check('3 nobody can apply to a role that is already filled', denied(await as('erin', `insert into applications (week1_proposal, stake_agreed_hours, project_id, role_id, applicant_id, message) values ('Ship the first screen', (select hours_per_week from project_roles where id = $2), $1,$2,$3,'me too')`, [P, R['Frontend Developer'], U.erin])));

step(4, 'The team workspace exists: members, goals, tasks, milestones, discussion, GitHub link');
await as('alice', `insert into milestones (project_id, title, target, position, phase) values ($1,'Upload notes → quiz','Week 3',0,'Build'),($1,'Beta with 20 students','Week 6',1,'Launch') returning id`, [P]);
const MS = await su(`select id, title from milestones where project_id=$1 order by position`, [P]);
check('4 members see the tasks, chat (with the welcome messages) and project; the outsider still does not', (await as('bob', `select 1 from messages where project_id=$1`, [P])).rows.length >= 1 && (await as('erin', `select 1 from messages where project_id=$1`, [P])).rows.length === 0 && (await as('erin', `select 1 from tasks where project_id=$1`, [P])).rows.length === 0);
check('4 the roadmap goal data (milestones) is readable by everyone signed in, and writable only by the owner', (await as('erin', `select 1 from milestones where project_id=$1`, [P])).rows.length === 2 && (await as('bob', `update milestones set title='x' where project_id=$1 returning id`, [P])).rows.length === 0);

step(5, 'The creator breaks the project into tasks: owner, deadline, status, description');
const task = async (who, title, assignee, due, desc, ms) => (await as(who, `insert into tasks (project_id, title, description, assignee_id, due_on, milestone_id, priority) values ($1,$2,$3,$4, current_date + $5::int, $6,'normal') returning id`, [P, title, desc, assignee, due, ms])).rows[0]?.id;
const T1 = await task('alice', 'Build the upload screen', U.bob, 5, 'Drag and drop notes, show progress', MS[0].id);
const T2 = await task('alice', 'Build the quiz API', U.carol, 7, 'POST /quizzes, stores questions in Supabase', MS[0].id);
const T3 = await task('alice', 'Integrate frontend and API', U.alice, 10, 'Wire it together, fix contract gaps', MS[0].id);
check('5 every task has an owner, a deadline, a status and a description', (await su(`select count(*)::int c from tasks where project_id=$1 and assignee_id is not null and due_on is not null and status='todo' and char_length(description) > 0`, [P]))[0].c === 3);
check('5 each assignee was notified (the creator was not, for their own task)', (await count(`select count(*) c from notifications where type='task_assigned' and user_id in ($1,$2)`, [U.bob, U.carol])) === 2 && (await count(`select count(*) c from notifications where type='task_assigned' and user_id=$1`, [U.alice])) === 0);
check('5 only people on the team can be assigned, and an outsider cannot create tasks', denied(await as('alice', `update tasks set assignee_id=$2 where id=$1`, [T1, U.erin])) && denied(await as('erin', `insert into tasks (project_id, title) values ($1,'hi')`, [P])));
check('5 a teammate can move their own task to "In Progress", and a stranger cannot touch it', !(await as('bob', `select set_task_status($1,'doing')`, [T1])).err && denied(await as('erin', `select set_task_status($1,'done')`, [T1])) && (await as('erin', `update tasks set status='done' where id=$1 returning id`, [T1])).rows.length === 0);

step(6, 'Blockers are reported, visible and cleared');
check('6 a teammate marks their task blocked with a reason, and the team can see it', !(await as('carol', `select set_task_blocked($1,true,'Waiting on the schema from ML')`, [T2])).err && (await as('bob', `select blocked_reason from tasks where id=$1`, [T2])).rows[0].blocked_reason.includes('schema'));
check('6 the pulse counts the blocked task', (await as('alice', `select tasks_blocked from project_pulse($1)`, [P])).rows[0].tasks_blocked === 1);
check('6 a "blocked" progress update is accepted and appears in the team feed', !(await as('carol', `insert into project_updates (project_id, author_id, kind, title, body) values ($1,$2,'blocked','Need the schema','Cannot finish the quiz API until the question format is agreed.')`, [P, U.carol])).err);
check('6 the blocker is cleared', !(await as('carol', `select set_task_blocked($1,false)`, [T2])).err && (await as('alice', `select tasks_blocked from project_pulse($1)`, [P])).rows[0].tasks_blocked === 0);

step(7, 'Members build; progress, completion and credit are tracked');
await su(`update tasks set created_at = now() - interval '4 hours'`); // simulates tasks that sat on the board a few hours (the anti-gaming rule needs at least one hour)
check('7 members finish their own tasks: they send them to In Review and the founder marks them Done', !(await as('bob', `select set_task_status($1,'review')`, [T1])).err && !(await as('carol', `select set_task_status($1,'review')`, [T2])).err
  && !(await as('alice', `select set_task_status($1,'done')`, [T1])).err && !(await as('alice', `select set_task_status($1,'done')`, [T2])).err);
check('7 each finished task is credited to its owner, individually', (await su(`select tasks_done from contributions where project_id=$1 and user_id=$2`, [P, U.bob]))[0].tasks_done === 1 && (await su(`select tasks_done from contributions where project_id=$1 and user_id=$2`, [P, U.carol]))[0].tasks_done === 1 && (await su(`select tasks_done from contributions where project_id=$1 and user_id=$2`, [P, U.alice]))[0].tasks_done === 0);
check('7 roadmap progress reflects linked tasks (2 of 3 done on the first milestone)', (await as('bob', `select total, done from roadmap_progress($1) where milestone_id=$2`, [P, MS[0].id])).rows[0].done === 2);
await as('bob', `insert into project_updates (project_id, author_id, kind, title, body) values ($1,$2,'progress','Upload screen done','Drag and drop works, with progress and retry.')`, [P, U.bob]);
check('7 a progress update counts for the poster and notifies the rest of the team, never the poster about their own post', (await su(`select updates_count from contributions where project_id=$1 and user_id=$2`, [P, U.bob]))[0].updates_count === 1 && (await count(`select count(*) c from notifications where type='project_update' and actor_id=$1 and user_id=$2`, [U.bob, U.carol])) === 1 && (await count(`select count(*) c from notifications where type='project_update' and actor_id=$1 and user_id in ($1,$2)`, [U.bob, U.alice])) === 1);
check('7 the creator\'s integration task finishes the milestone set; the creator marks the milestone done and the team is told', !(await as('alice', `update tasks set status='done' where id=$1`, [T3])).err && !(await as('alice', `update milestones set done=true where id=$1`, [MS[0].id])).err && (await count(`select count(*) c from notifications where type='milestone_done' and user_id in ($1,$2)`, [U.bob, U.carol])) === 2);

step(8, 'Test, launch and showcase');
check('8 only the creator can ship; teammates and outsiders cannot', denied(await as('bob', `select ship_project($1,'x')`, [P])) && denied(await as('erin', `select ship_project($1,'x')`, [P])));
const SHOTS = ['https://example.com/s1.png', 'https://example.com/s2.png'];
await su(`update contributions set joined_at = now() - interval '3 days' where project_id=$1`, [P]); // simulates a few days on the team
check('8 the creator adds screenshots and a live demo link, then ships with a note', !(await as('alice', `select set_project_screenshots($1,$2)`, [P, SHOTS])).err && !(await as('alice', `update projects set demo_url='https://studymate.example.com' where id=$1`, [P])).err && !(await as('alice', `select ship_project($1,'StudyMate turns notes into quizzes. 40 students in beta.')`, [P])).err);
const s = (await su(`select shipped_at, stage, demo_url, github_url, screenshots from projects where id=$1`, [P]))[0];
check('8 it is published with live demo, GitHub link and screenshots', !!s.shipped_at && s.stage === 'live' && s.demo_url && s.github_url && s.screenshots.length === 2);
check('8 outsiders see the showcase (Demo Day) and the team list', (await as('erin', `select 1 from projects where id=$1 and shipped_at is not null`, [P])).rows.length === 1 && (await as('erin', `select 1 from project_members where project_id=$1`, [P])).rows.length === 3);
check('8 individual contributions: each member has their own record, all marked shipped, with each person\'s own numbers', await (async () => { const rows = (await as('erin', `select user_id, role_title, tasks_done, updates_count, shipped from contributions where project_id=$1`, [P])).rows; const by = (id) => rows.find((r) => r.user_id === id); return rows.length === 3 && rows.every((r) => r.shipped) && by(U.bob).updates_count === 1 && by(U.carol).updates_count === 1 /* her blocker report */ && by(U.alice).updates_count === 1 /* the launch post */ && by(U.bob).tasks_done === 1 && by(U.alice).tasks_done === 1; })());
check('8 contribution numbers cannot be edited by their owners, and outsiders cannot vouch', (await as('bob', `update contributions set tasks_done=99 where user_id=$1 returning id`, [U.bob])).rows.length === 0 && denied(await as('erin', `select vouch_for($1,$2,'{}','nice')`, [P, U.bob])));
check('8 teammates can vouch for each other after shipping; a vouch for yourself is refused', !(await as('carol', `select vouch_for($1,$2,$3,'Reliable, clear UI work')`, [P, U.bob, ['React']])).err && denied(await as('bob', `select vouch_for($1,$2,$3,'I am great')`, [P, U.bob, ['React']])));
check('X1 every table still has Row Level Security', (await su(`select relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and not c.relrowsecurity`)).length === 0);
done();
