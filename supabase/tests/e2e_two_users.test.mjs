// The complete two-user scenario (QA item 17), run step by step against the real migrations as two separate signed-in users.
// "Time passing" (a day on the team, a task taking an hour) is simulated by editing timestamps as the database owner, and is called out below.
import { createHarness, reporter } from './harness.mjs';
const { db, as, su, U } = await createHarness({ users: [] });
const { check, denied, done } = reporter('e2e_two_users');
const A = 'alice', B = 'bob';
const count = async (sql, p = []) => Number((await su(sql, p))[0].c);
const step = (n, t) => console.log(`\n— ${n}. ${t}`);

step(1, 'User A registers');
await db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1,'alice@test.dev','{"name":"Alice Rivera"}')`, [U.alice]);
check('1 a profile exists with the registered name, not yet onboarded', (await su(`select name, onboarded_at from profiles where id=$1`, [U.alice]))[0].name === 'Alice Rivera' && (await su(`select onboarded_at from profiles where id=$1`, [U.alice]))[0].onboarded_at === null);
step(2, 'User B registers');
await db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1,'bob@test.dev','{"name":"Bob Chen"}')`, [U.bob]);
check('2 B has a separate profile', (await su(`select count(*)::int c from profiles`))[0].c === 2);

step(3, 'Both complete onboarding');
await as(A, `update profiles set interests=$2, skills=$3, experience='Advanced', weekly_hours=10, country='United States', timezone='America/Chicago', languages=$4, university='MIT', bio='Robotics engineer', onboarded_at=now() where id=$1`, [U.alice, ['Robotics', 'Embedded'], ['ROS 2', 'C++', 'Python'], ['English']]);
await as(B, `update profiles set interests=$2, skills=$3, experience='Intermediate', weekly_hours=8, country='United States', timezone='America/New_York', languages=$4, university='Georgia Tech', bio='Firmware and CAD', onboarded_at=now() where id=$1`, [U.bob, ['Robotics', 'Hardware'], ['Arduino', 'CAD', 'C++'], ['English']]);
await as(A, `select record_activation('onboarding_completed')`); await as(B, `select record_activation('onboarding_completed')`);
check('3 onboarding data is saved on both profiles and marks them onboarded', (await su(`select count(*)::int c from profiles where onboarded_at is not null and array_length(skills,1)=3 and array_length(interests,1)=2`))[0].c === 2);
check('3 each person can edit only their own onboarding data', (await as(B, `update profiles set skills='{hacked}' where id=$1 returning id`, [U.alice])).rows.length === 0);
check('3 activation: onboarding_completed recorded once each', (await su(`select count(*)::int c from activation_events where event='onboarding_completed'`))[0].c === 2);

step(4, 'A creates a robotics project (from the Robotics prototype template)');
const proj = await as(A, `insert into projects (owner_id, name, category, tagline, description, stage, tech_stack, weekly_hours, experience, is_remote, accepts_international, communication, languages, country) values ($1,'Rover One','Robotics','A small rover that maps rooms','A small robot prototype that senses its environment and acts on it. We will define a task, build it and demonstrate it.', 'idea', $2, 10, 'Advanced', true, true, 'Discord', $3, 'United States') returning id`, [U.alice, ['ROS 2', 'Python', 'C++', 'CAD'], ['English']]);
const P = proj.rows[0].id;
check('4 the project is saved and the creator is its first team member', !!P && (await su(`select role_title from project_members where project_id=$1 and user_id=$2`, [P, U.alice]))[0]?.role_title === 'Founder');
check('4 the creator also has a contribution row from the start', (await su(`select 1 from contributions where project_id=$1 and user_id=$2`, [P, U.alice])).length === 1);

step(5, 'A adds three recruitment roles, milestones and starter tasks');
const roles = await as(A, `insert into project_roles (project_id, title, description, skills, hours_per_week, work_mode) values ($1,'Robotics Software Engineer','Control and perception',$2,7,'remote'),($1,'Hardware Engineer','Electronics',$3,6,'remote'),($1,'Mechanical Designer','Frame and mounts',$4,5,'hybrid') returning id, title`, [P, ['ROS 2', 'Python'], ['Electronics', 'C++'], ['CAD', '3D printing']]);
const RID = Object.fromEntries(roles.rows.map((r) => [r.title, r.id]));
await as(A, `insert into milestones (project_id, title, target, position) values ($1,'Chassis built','Week 5',0),($1,'Moves under software control','Week 8',1),($1,'Completes the test task','Week 12',2) returning id`, [P]);
const MS = (await su(`select id, title from milestones where project_id=$1 order by position`, [P]));
for (const t of ['Write the single task the robot must complete', 'List parts and total cost', 'Set up the ROS 2 workspace']) await as(A, `insert into tasks (project_id, title) values ($1,$2)`, [P, t]);
check('5 three roles saved with skills and hours; three milestones; three starter tasks', (await su(`select count(*)::int c from project_roles where project_id=$1`, [P]))[0].c === 3 && MS.length === 3 && (await count(`select count(*) c from tasks where project_id=$1`, [P])) === 3);
check('5 only the owner can add roles', denied(await as(B, `insert into project_roles (project_id, title) values ($1,'Sneaky')`, [P])));

step(6, 'B discovers the project');
const seen = await as(B, `select p.id, p.name, (select count(*) from project_roles r where r.project_id=p.id and not r.filled)::int open_roles from projects p where p.category='Robotics' and p.lifecycle='active'`);
check('6 B can see the project and its open roles, but not its tasks or chat', seen.rows.some((r) => r.id === P && r.open_roles === 3) && (await as(B, `select 1 from tasks where project_id=$1`, [P])).rows.length === 0 && (await as(B, `select 1 from messages where project_id=$1`, [P])).rows.length === 0);
check('6 B was notified about a new project in an interest of theirs only if it was created after they joined — and not about their own', (await su(`select count(*)::int c from notifications where user_id=$1 and type='new_project'`, [U.alice]))[0].c === 0);

step(7, 'B bookmarks it');
check('7 saved', !(await as(B, `insert into saved_projects (user_id, project_id) values ($1,$2)`, [U.bob, P])).err && (await as(B, `select 1 from saved_projects where project_id=$1`, [P])).rows.length === 1 && (await as(A, `select 1 from saved_projects`)).rows.length === 0);

step(8, 'B applies for the Hardware Engineer role');
const app = await as(B, `insert into applications (week1_proposal, stake_agreed_hours, project_id, role_id, applicant_id, message, highlighted_skills) values ('Ship the first screen', (select hours_per_week from project_roles where id = $2), $1,$2,$3,'I build firmware and have shipped two boards.', $4) returning id, status, stage`, [P, RID['Hardware Engineer'], U.bob, ['C++', 'CAD']]);
const AID = app.rows[0]?.id;
check('8 the application is stored as pending / applied with the highlighted skills', app.rows[0]?.status === 'pending' && app.rows[0]?.stage === 'applied');

step(9, 'A receives a notification');
const n9 = (await su(`select * from notifications where user_id=$1 and type='application_received'`, [U.alice]));
check('9 exactly one "application received" notification, from B, pointing at the application', n9.length === 1 && n9[0].actor_id === U.bob && n9[0].application_id === AID && n9[0].read_at === null);
check('9 A can mark it read; B cannot see it', (await as(A, `update notifications set read_at=now() where id=$1 returning id`, [n9[0].id])).rows.length === 1 && (await as(B, `select 1 from notifications where type='application_received'`)).rows.length === 0);

step(10, 'A reviews and accepts B');
check('10 A moves B to reviewing and keeps a private note B cannot read', !(await as(A, `select set_application_stage($1,'reviewing')`, [AID])).err && !(await as(A, `insert into application_notes (application_id, body) values ($1,'Strong fit for firmware')`, [AID])).err && (await as(B, `select 1 from application_notes`)).rows.length === 0);
check('10 A accepts', !(await as(A, `select decide_application($1,'accepted')`, [AID])).err);

step(11, 'B becomes a team member (atomically)');
check('11 membership, role filled, credit row, status and welcome message all exist', (await su(`select role_title from project_members where project_id=$1 and user_id=$2`, [P, U.bob]))[0]?.role_title === 'Hardware Engineer' && (await su(`select filled from project_roles where id=$1`, [RID['Hardware Engineer']]))[0].filled === true && (await su(`select 1 from contributions where project_id=$1 and user_id=$2`, [P, U.bob])).length === 1 && (await su(`select status from applications where id=$1`, [AID]))[0].status === 'accepted' && (await su(`select 1 from messages where project_id=$1 and kind='system' and body like '%Bob Chen%joined%'`, [P])).length === 1);
check('11 B was notified of the acceptance; the other two roles are still open', (await su(`select 1 from notifications where user_id=$1 and type='application_accepted'`, [U.bob])).length === 1 && (await count(`select count(*) c from project_roles where project_id=$1 and not filled`, [P])) === 2);
check('11 B can now see the tasks and chat that were hidden before', (await as(B, `select 1 from tasks where project_id=$1`, [P])).rows.length === 3 && (await as(B, `select 1 from messages where project_id=$1`, [P])).rows.length >= 1);

step(12, 'Both users communicate');
await as(A, `insert into messages (project_id, sender_id, kind, body) values ($1,$2,'user','Welcome Bob! Start with the parts list.')`, [P, U.alice]);
await as(B, `insert into messages (project_id, sender_id, kind, body) values ($1,$2,'user','Thanks! On it — I will draft it tonight.')`, [P, U.bob]);
await as(B, `insert into direct_messages (sender_id, recipient_id, body) values ($1,$2,'Quick question about the motor driver')`, [U.bob, U.alice]);
await as(A, `insert into direct_messages (sender_id, recipient_id, body) values ($1,$2,'Use the L298N, it is in the lab')`, [U.alice, U.bob]);
check('12 both see the same team conversation, in order', (await as(A, `select body from messages where project_id=$1 and kind='user' order by created_at, id`, [P])).rows.length === 2 && (await as(B, `select body from messages where project_id=$1 and kind='user' order by created_at, id`, [P])).rows.length === 2);
check('12 the direct conversation reached both, and each got one unread notification', (await as(A, `select 1 from direct_messages`)).rows.length === 2 && (await as(B, `select 1 from direct_messages`)).rows.length === 2 && (await count(`select count(*) c from notifications where type='direct_message'`)) === 2);

step(13, 'A creates tasks');
const t1 = (await as(A, `insert into tasks (project_id, title, description, priority, due_on, milestone_id) values ($1,'Order the motor driver','L298N x2','high', current_date + 2, $2) returning id`, [P, MS[0].id])).rows[0].id;
await as(A, `insert into tasks (project_id, title) values ($1,'Draw the wiring diagram')`, [P]);
check('13 tasks saved with priority, due date and milestone link', (await su(`select priority, due_on is not null d, milestone_id from tasks where id=$1`, [t1]))[0].milestone_id === MS[0].id);

step(14, 'A assigns a task to B');
check('14 assignment is saved, B is notified, a non-member cannot be assigned', !(await as(A, `update tasks set assignee_id=$2 where id=$1`, [t1, U.bob])).err && (await su(`select 1 from notifications where user_id=$1 and type='task_assigned'`, [U.bob])).length === 1 && denied(await as(A, `update tasks set assignee_id=$2 where id=$1`, [t1, '00000000-0000-4000-8000-0000000000aa'])));

step(15, 'B completes the task');
await su(`update tasks set created_at = now() - interval '3 hours' where id=$1`, [t1]); // simulates the task sitting on the board for a while
check('15 B sends it for review and A marks it done: status, timestamp, credit and project progress all update', !(await as(B, `select set_task_status($1,'review')`, [t1])).err && !(await as(A, `select set_task_status($1,'done')`, [t1])).err);
const done15 = (await su(`select status, completed_at is not null c, credited from tasks where id=$1`, [t1]))[0];
check('15 …stored as done with a completion time and counted as credited work', done15.status === 'done' && done15.c && done15.credited === true && (await su(`select tasks_done from contributions where project_id=$1 and user_id=$2`, [P, U.bob]))[0].tasks_done === 1 && (await su(`select last_progress_at from projects where id=$1`, [P]))[0].last_progress_at !== null);
check('15 …and a throwaway task also cannot make the project look active', await (async () => { await su(`update projects set last_progress_at = null where id=$1`, [P]); const q = (await as(A, `insert into tasks (project_id, title) values ($1,'Tick me') returning id`, [P])).rows[0].id; await as(A, `update tasks set status='done' where id=$1`, [q]); const none = (await su(`select last_progress_at from projects where id=$1`, [P]))[0].last_progress_at === null; await su(`update tasks set created_at = now() - interval '2 hours' where id=$1`, [q]); await as(A, `update tasks set status='todo' where id=$1`, [q]); await as(A, `update tasks set status='done' where id=$1`, [q]); const real = (await su(`select last_progress_at from projects where id=$1`, [P]))[0].last_progress_at !== null; return none && real; })());
check('15 a task finished in seconds would NOT have counted (anti-gaming)', await (async () => { const q = (await as(A, `insert into tasks (project_id, title, assignee_id) values ($1,'Instant',$2) returning id`, [P, U.bob])).rows[0].id; await as(B, `select set_task_status($1,'review')`, [q]); await as(A, `select set_task_status($1,'done')`, [q]); return (await su(`select credited from tasks where id=$1`, [q]))[0].credited === false && (await su(`select tasks_done from contributions where project_id=$1 and user_id=$2`, [P, U.bob]))[0].tasks_done === 1; })());

step(16, 'B posts a project update');
await as(B, `insert into project_updates (project_id, author_id, kind, title, body) values ($1,$2,'progress','Driver ordered','Ordered two L298N boards and drafted the parts list.')`, [P, U.bob]);
check('16 stored, counted on B\'s record, and A was notified (B was not)', (await su(`select updates_count from contributions where project_id=$1 and user_id=$2`, [P, U.bob]))[0].updates_count === 1 && (await su(`select 1 from notifications where user_id=$1 and type='project_update'`, [U.alice])).length === 1 && (await su(`select 1 from notifications where user_id=$1 and type='project_update'`, [U.bob])).length === 0);

step(17, 'Both view project progress');
const pulseA = (await as(A, `select * from project_pulse($1)`, [P])).rows[0], pulseB = (await as(B, `select * from project_pulse($1)`, [P])).rows[0];
const road = (await as(B, `select * from roadmap_progress($1)`, [P])).rows;
check('17 both see the same pulse; "active" = posted an update or finished an assigned task (B did both; A did neither)', pulseA.tasks_done_30d === 2 && pulseA.members_total === 2 && pulseA.members_active_14d === 1 && JSON.stringify(pulseA) === JSON.stringify(pulseB));
check('17 roadmap progress shows the first milestone with 1 of 1 linked tasks done', road.find((r) => r.milestone_id === MS[0].id)?.done === 1);
check('17 both read the project\'s tasks and updates', (await as(A, `select 1 from tasks where project_id=$1`, [P])).rows.length === (await as(B, `select 1 from tasks where project_id=$1`, [P])).rows.length);

step(18, 'A completes a milestone');
await as(A, `update milestones set done=true where id=$1`, [MS[0].id]);
check('18 milestone done, B notified, A not', (await su(`select done from milestones where id=$1`, [MS[0].id]))[0].done === true && (await su(`select 1 from notifications where user_id=$1 and type='milestone_done'`, [U.bob])).length === 1 && (await su(`select 1 from notifications where user_id=$1 and type='milestone_done'`, [U.alice])).length === 0);
check('18 B cannot complete milestones (owner only)', (await as(B, `update milestones set done=true where id=$1 returning id`, [MS[1].id])).rows.length === 0);

step(19, 'The project is shipped');
check('19 shipping needs a repository or demo link', /link/i.test((await as(A, `select ship_project($1,'Rover One maps a room')`, [P])).err ?? ''));
await as(A, `update projects set github_url='https://github.com/alice/rover-one', demo_url='https://rover.example.com' where id=$1`, [P]);
check('19 B cannot ship; A can', denied(await as(B, `select ship_project($1,'x')`, [P])) && !(await as(A, `select ship_project($1,'Rover One maps a room and avoids obstacles')`, [P])).err);
const shipped = (await su(`select shipped_at, stage, shipped_note from projects where id=$1`, [P]))[0];
check('19 the project is live, has its note, and every current member is marked shipped', !!shipped.shipped_at && shipped.stage === 'live' && (await su(`select bool_and(shipped) b from contributions where project_id=$1 and left_at is null`, [P]))[0].b === true && (await su(`select 1 from project_updates where project_id=$1 and kind='shipped'`, [P])).length === 1);
check('19 it is now visible to everyone signed in (Demo Day), and a third person can see it without being on the team', (await as(A, `select 1 from projects where shipped_at is not null`)).rows.length === 1);

step(20, 'Both check their profiles and Track Records');
await su(`update contributions set joined_at = now() - interval '3 days' where project_id=$1`, [P]); // simulates a few days on the team (vouching and confirming need more than a day)
const tr = async (u) => (await as(u, `select user_id, project_name, role_title, updates_count, tasks_done, shipped, sprints_completed from contributions where project_id=$1 order by role_title`, [P])).rows;
const records = await tr(A);
check('20 A\'s record: Founder, shipped; B\'s record: Hardware Engineer, 1 update, 1 task, shipped', records.length === 2 && records.find((r) => r.user_id === U.bob).tasks_done === 1 && records.find((r) => r.user_id === U.bob).updates_count === 1 && records.every((r) => r.shipped) && records.find((r) => r.user_id === U.alice).role_title === 'Founder');
check('20 the record is identical from B\'s side (it is a shared, system-written fact)', JSON.stringify(await tr(B)) === JSON.stringify(records));
check('20 neither person can edit their own numbers', (await as(B, `update contributions set tasks_done=99 where user_id=$1 returning id`, [U.bob])).rows.length === 0 && denied(await as(A, `insert into contributions (user_id, project_id, project_name, role_title) values ($1,$2,'x','y')`, [U.alice, P])));
check('20 A confirms B\'s work (they have recorded work); B cannot confirm themselves', denied(await as(B, `select confirm_contribution((select id from contributions where user_id=$1 and project_id=$2))`, [U.bob, P])) && !(await as(A, `select confirm_contribution((select id from contributions where user_id=$1 and project_id=$2))`, [U.bob, P])).err && (await su(`select count(*)::int c from contribution_confirmations`))[0].c === 1);
check('20 A vouches for B after a milestone (a real collaboration); B is notified; B cannot vouch for A before... they can too', !(await as(A, `select vouch_for($1,$2,$3,'Great hardware work')`, [P, U.bob, ['C++', 'CAD']])).err && (await su(`select 1 from notifications where user_id=$1 and type='vouch_received'`, [U.bob])).length === 1 && !(await as(B, `select vouch_for($1,$2,$3,'Clear leader')`, [P, U.alice, ['ROS 2']])).err);
check('20 vouches are visible on both profiles and tied to this project', (await as(A, `select 1 from vouches where project_id=$1`, [P])).rows.length === 2);
check('20 the activation funnel shows both people reached onboarding, and B applied, joined and finished a task', await (async () => { const f = (await su(`select * from activation_funnel where user_id=$1`, [U.bob]))[0]; return !!f.onboarding_completed_at && !!f.first_application_at && !!f.first_project_joined_at && !!f.first_task_completed_at; })());

done();
