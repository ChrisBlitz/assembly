// The whole Assembly journey, start to finish, through the same database functions and policies the app uses:
// sign up → onboarding → discover → apply → accept → workspace → start sprint → tasks → check-in → acknowledge → milestone → ship → showcase.
// alice founds the project, bob applies and builds, erin is an outsider who tries to interfere at every step.
// This proves the backend journey works; it is NOT a device test of the screens against the live Supabase project.
import { createHarness, reporter } from './harness.mjs';
const { as, su, U } = await createHarness({ seed: false, users: ['alice', 'bob', 'erin'] });
const { check, denied, done } = reporter('e2e_journey');
const step = (n, t) => console.log(`\n— ${n}. ${t}`);
const one = async (sql, p = []) => (await su(sql, p))[0];
const ok = (r) => !r.err;

step(1, 'Sign up');
check('1 signing up creates a profile automatically, with a handle and nothing private exposed to signed-out visitors', !!(await one(`select handle from profiles where id=$1`, [U.bob]))?.handle && (await as('anon', `select 1 from profiles`)).rows.length === 0);

step(2, 'Onboarding');
check('2 onboarding saves skills, interests, level, hours and marks the profile onboarded', ok(await as('bob', `update profiles set skills='{React,TypeScript}', interests='{Education}', experience='Intermediate', weekly_hours=8, onboarded_at=now() where id=$1`, [U.bob]))
  && (await one(`select onboarded_at from profiles where id=$1`, [U.bob])).onboarded_at !== null);
check('2 nobody can edit someone else\'s profile', (await as('erin', `update profiles set headline='hacked' where id=$1 returning id`, [U.bob])).rows.length === 0);

step(3, 'A founder posts a project; others discover it');
const P = (await as('alice', `insert into projects (owner_id, name, category, tagline, description, tech_stack, weekly_hours, experience, roadmap_weeks, github_url) values ($1,'StudyMate','Education','Quizzes from lecture notes','Students drown in notes; we turn them into quizzes.','{React,Supabase}',6,'Intermediate',8,'https://github.com/team/studymate') returning id`, [U.alice])).rows[0]?.id;
const R = (await as('alice', `insert into project_roles (project_id, title, skills, hours_per_week) values ($1,'Frontend Developer','{React,TypeScript}',6) returning id`, [P])).rows[0]?.id;
const M = (await as('alice', `insert into milestones (project_id, title, details, target, position, start_week, end_week) values ($1,'Core screens','Sign-up and the quiz screen','Weeks 1–4',0,1,4) returning id`, [P])).rows[0]?.id;
check('3 the project, its role and its first milestone exist; the founder is on the team; the timeline starts', !!P && !!R && !!M && !!(await one(`select 1 x from project_members where project_id=$1 and user_id=$2`, [P, U.alice])) && !!(await one(`select 1 x from project_events where project_id=$1 and kind='created'`, [P])));
check('3 anyone signed in can discover it and its open role, but not the private workspace', (await as('bob', `select 1 from projects where id=$1`, [P])).rows.length === 1 && (await as('bob', `select 1 from project_roles where project_id=$1 and not filled`, [P])).rows.length === 1 && (await as('bob', `select 1 from tasks where project_id=$1`, [P])).rows.length === 0);

step(4, 'Apply');
const A = (await as('bob', `insert into applications (project_id, role_id, applicant_id, message, contribution, week1_proposal, stake_agreed_hours) values ($1,$2,$3,'I use study apps daily','React screens and tests','Get set up, then build the sign-up screen and open it for review.',5) returning id`, [P, R, U.bob])).rows[0]?.id;
check('4 bob applies with why, what he can bring, his honest hours and a first-week plan; alice is notified', !!A && !!(await one(`select 1 x from notifications where user_id=$1 and type='application_received'`, [U.alice])));
check('4 applying twice for the same role, or applying as someone else, is refused', denied(await as('bob', `insert into applications (project_id, role_id, applicant_id, message, week1_proposal, stake_agreed_hours) values ($1,$2,$3,'again','again',5)`, [P, R, U.bob])) && denied(await as('erin', `insert into applications (project_id, role_id, applicant_id, message, week1_proposal, stake_agreed_hours) values ($1,$2,$3,'as bob','plan',5)`, [P, R, U.bob])));

step(5, 'The founder accepts');
check('5 an outsider (or the applicant) cannot accept', denied(await as('erin', `select decide_application($1,'accepted')`, [A])) && denied(await as('bob', `select decide_application($1,'accepted')`, [A])));
check('5 alice accepts: bob joins the team, gets a contribution record, is notified, and it shows on the timeline', ok(await as('alice', `select decide_application($1,'accepted')`, [A]))
  && !!(await one(`select 1 x from project_members where project_id=$1 and user_id=$2`, [P, U.bob])) && !!(await one(`select 1 x from contributions where project_id=$1 and user_id=$2`, [P, U.bob]))
  && !!(await one(`select 1 x from notifications where user_id=$1 and type='application_accepted'`, [U.bob])) && !!(await one(`select 1 x from project_events where project_id=$1 and kind='member_joined' and actor_id=$2`, [P, U.bob])));

step(6, 'The workspace');
check('6 bob can now read the team\'s tasks and discussion and post to it; erin still cannot', ok(await as('bob', `insert into messages (project_id, sender_id, body) values ($1,$2,'Hi team! @alice where do I start?')`, [P, U.bob]))
  && (await as('bob', `select 1 from messages where project_id=$1 and sender_id=$2`, [P, U.bob])).rows.length === 1 && (await as('erin', `select 1 from messages where project_id=$1`, [P])).rows.length === 0
  && !!(await one(`select 1 x from notifications where user_id=$1 and type='mention'`, [U.alice])));

step(7, 'Start the sprint');
check('7 only the founder starts the sprint; it gets a number, an end date within 30 days, and a timeline entry', denied(await as('bob', `select start_project_sprint($1)`, [P])) && ok(await as('alice', `select start_project_sprint($1)`, [P]))
  && await (async () => { const p = await one(`select sprint_number, sprint_started_at, sprint_ends_on - current_date as days from projects where id=$1`, [P]); return p.sprint_number === 1 && !!p.sprint_started_at && p.days <= 30; })()
  && !!(await one(`select 1 x from project_events where project_id=$1 and kind='sprint_started'`, [P])));

step(8, 'Tasks');
const T = (await as('alice', `insert into tasks (project_id, title, milestone_id, assignee_id) values ($1,'Build the sign-up screen',$2,$3) returning id`, [P, M, U.bob])).rows[0]?.id;
check('8 alice creates and assigns a task; bob cannot create one or edit it directly', !!T && denied(await as('bob', `insert into tasks (project_id, title) values ($1,'mine')`, [P])) && (await as('bob', `update tasks set status='done' where id=$1 returning id`, [T])).rows.length === 0);
check('8 bob moves his task to In Progress and then In Review, and comments on it; alice is told', ok(await as('bob', `select set_task_status($1,'doing')`, [T])) && ok(await as('bob', `select set_task_status($1,'review')`, [T]))
  && ok(await as('bob', `insert into task_comments (task_id, project_id, author_id, body) values ($1,$2,$3,'Ready for review')`, [T, P, U.bob])) && !!(await one(`select 1 x from notifications where user_id=$1 and type='task_comment'`, [U.alice])));
check('8 bob cannot mark his own task Done; erin cannot touch it', denied(await as('bob', `select set_task_status($1,'done')`, [T])) && denied(await as('erin', `select set_task_status($1,'done')`, [T])));

step(9, 'Weekly check-in');
check('9 a Completed check-in without a link or "my part" is refused', denied(await as('bob', `select submit_pulse_checkin($1,'completed',null,'Built sign-up',null,'github_pr','The form')`, [P])) && denied(await as('bob', `select submit_pulse_checkin($1,'completed','https://github.com/team/studymate/pull/3','Built sign-up',null,'github_pr','')`, [P])));
check('9 with them it is recorded as Pending review; erin cannot check in', ok(await as('bob', `select submit_pulse_checkin($1,'completed','https://github.com/team/studymate/pull/3','Built the sign-up screen',null,'github_pr','The form and validation')`, [P]))
  && (await one(`select review_status from pulse_checkins where project_id=$1 and user_id=$2`, [P, U.bob])).review_status === 'pending' && denied(await as('erin', `select submit_pulse_checkin($1,'in_progress',null,'x')`, [P])));
const K = (await one(`select id from pulse_checkins where project_id=$1 and user_id=$2`, [P, U.bob])).id;

step(10, 'Acknowledge the contribution');
check('10 bob cannot acknowledge his own; alice asks a question, bob answers, alice acknowledges; every step is in the history', denied(await as('bob', `select acknowledge_contribution($1)`, [K]))
  && ok(await as('alice', `select request_clarification($1,'Which commits are yours?')`, [K])) && ok(await as('bob', `select clarify_contribution($1,'All of them; I opened the PR',null)`, [K])) && ok(await as('alice', `select acknowledge_contribution($1)`, [K]))
  && (await su(`select action from contribution_events where checkin_id=$1 order by seq`, [K])).map((r) => r.action).join() === 'submitted,clarification_requested,clarified,acknowledged');

step(11, 'Complete the milestone');
check('11 alice marks the task Done; the milestone completes on its own and the timeline records it', ok(await as('alice', `select set_task_status($1,'done')`, [T])) && (await one(`select done from milestones where id=$1`, [M])).done === true
  && !!(await one(`select 1 x from project_events where project_id=$1 and kind='milestone_done'`, [P])));

step(12, 'Ship');
await su(`update project_members set joined_at = joined_at - interval '14 days' where project_id=$1`, [P]);   // time passes: two weeks of building
check('12 bob and erin cannot ship it; alice ships with what the team built', denied(await as('bob', `select ship_project($1,'x',null)`, [P])) && denied(await as('erin', `select ship_project($1,'x',null)`, [P]))
  && ok(await as('alice', `select ship_project($1,'StudyMate is live for students','Sign-up and a quiz engine')`, [P])));
check('12 the project is live and Completed, the timeline ends with "shipped", and it can\'t ship twice', !!(await one(`select shipped_at from projects where id=$1`, [P])).shipped_at && (await su(`select kind from project_events where project_id=$1 order by created_at desc limit 1`, [P]))[0].kind === 'shipped'
  && denied(await as('alice', `select ship_project($1,'again')`, [P])));

step(13, 'Showcase and badges');
const sc = (await as('erin', `select project_showcase($1) s`, [P])).rows[0]?.s;
const bob = sc?.members.find((m) => m.user_id === U.bob);
check('13 anyone signed in sees the showcase: bob\'s acknowledged work with its link and who acknowledged it, his finished task and milestone', !!bob && bob.accomplishments.length === 1 && bob.accomplishments[0].url.endsWith('/pull/3') && bob.accomplishments[0].acknowledged_by === U.alice && bob.tasks_done === 1);
check('13 bob earned the Verified Builder badge (a week on the team, acknowledged work) and was told; alice, with no acknowledged work, did not', !!(await one(`select 1 x from badges where project_id=$1 and user_id=$2`, [P, U.bob])) && !(await one(`select 1 x from badges where project_id=$1 and user_id=$2`, [P, U.alice]))
  && !!(await one(`select 1 x from notifications where user_id=$1 and type='badge_earned'`, [U.bob])));
check('13 the work counts on bob\'s portfolio: his contribution is marked shipped and no one can forge another badge', (await one(`select shipped from contributions where project_id=$1 and user_id=$2`, [P, U.bob])).shipped === true && denied(await as('bob', `insert into badges (user_id, project_id, project_name, kind) values ($1,$2,'x','builder_30')`, [U.bob, P])));

done();
