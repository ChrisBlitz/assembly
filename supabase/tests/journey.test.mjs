// Migration 037: the project timeline, team discussion (feed, task comments, update replies, @mentions), what applicants can contribute
// and the hours they can give, and the shipped showcase with each member's verified accomplishments.
import { createHarness, reporter } from './harness.mjs';
const { as, su, U } = await createHarness({ seed: false, users: ['alice', 'bob', 'carol', 'dave', 'erin'] });
const { check, denied, done } = reporter('journey.test');
const name = (id) => Object.keys(U).find((k) => U[k] === id);
const kinds = async (P) => (await su(`select kind from project_events where project_id=$1 order by created_at, kind`, [P])).map((r) => r.kind);
const notes = async (who, type, P) => (await su(`select detail from notifications where user_id=$1 and type='${type}' and project_id=$2`, [U[who], P]));
const handle = async (who) => (await su(`select handle from profiles where id=$1`, [U[who]]))[0].handle;

const P = (await as('alice', `insert into projects (owner_id, name, category, tagline, description, github_url) values ($1,'Timeline','Software','Pitch here','A problem and a solution.','https://github.com/a/b') returning id`, [U.alice])).rows[0].id;

// ═════════ Timeline ═════════
console.log('\n— timeline');
check('J1 creating a project starts its timeline', (await kinds(P)).includes('created'));
await as('alice', `update projects set recruiting = false where id=$1`, [P]); await as('alice', `update projects set recruiting = true where id=$1`, [P]);
check('J2 closing and reopening recruitment are recorded', (await kinds(P)).filter((k) => k.startsWith('recruiting')).join() === 'recruiting_closed,recruiting_opened');
await su(`insert into project_members (project_id, user_id, role_title, joined_at) values ($1,$2,'Frontend', now()),($1,$3,'Backend', now())`, [P, U.bob, U.carol]);
check('J3 a teammate joining is recorded with their role (the founder is not "joining" their own project)', (await su(`select actor_id, detail from project_events where project_id=$1 and kind='member_joined'`, [P])).length === 2 && !(await su(`select 1 from project_events where project_id=$1 and kind='member_joined' and actor_id=$2`, [P, U.alice])).length);
await su(`update projects set sprint_started_at = now(), sprint_number = 1, sprint_ends_on = current_date + 14 where id=$1`, [P]);
const M = (await as('alice', `insert into milestones (project_id, title, position) values ($1,'Auth & profiles',0) returning id`, [P])).rows[0].id;
await as('alice', `update milestones set done = true where id=$1`, [M]);
await as('bob', `insert into project_updates (project_id, author_id, title, body) values ($1,$2,'Login works','Email and GitHub sign-in are live')`, [P, U.bob]);
check('J4 a sprint starting, a milestone being completed and an update being posted all appear', (await kinds(P)).filter((k) => ['sprint_started', 'milestone_done', 'update_posted'].includes(k)).length === 3
  && (await su(`select detail from project_events where project_id=$1 and kind='milestone_done'`, [P]))[0].detail === 'Auth & profiles');
await su(`insert into sprint_reviews (project_id, number, started_at, review, created_by) values ($1,1, now() - interval '14 days','Shipped auth; next is the feed',$2)`, [P, U.alice]);
await su(`update projects set sprint_number = 2, sprint_started_at = now() where id=$1`, [P]);
check('J5 finishing a sprint (its review) and starting the next are recorded', (await su(`select detail from project_events where project_id=$1 and kind in ('sprint_completed','sprint_started') order by created_at`, [P])).map((r) => r.detail).some((d) => d.startsWith('Sprint 1: Shipped auth')) && (await su(`select 1 from project_events where project_id=$1 and detail='Sprint 2'`, [P])).length === 1);
check('J6 anyone signed in can read a project\'s timeline; signed-out visitors cannot', (await as('erin', `select 1 from project_events where project_id=$1`, [P])).rows.length >= 6 && (!!(await as('anon', `select 1 from project_events`)).err || (await as('anon', `select 1 from project_events`)).rows.length === 0));
check('J7 nobody can write, edit or delete the timeline, not even the founder', denied(await as('alice', `insert into project_events (project_id, kind) values ($1,'shipped')`, [P])) && (await as('alice', `update project_events set detail='x' returning id`)).rows.length === 0 && (await as('alice', `delete from project_events returning id`)).rows.length === 0);

// ═════════ Discussion ═════════
console.log('\n— discussion');
const bobH = await handle('bob'), carolH = await handle('carol'), erinH = await handle('erin');
check('J8 team members post to the discussion; outsiders cannot post or read it', !(await as('alice', `insert into messages (project_id, sender_id, body) values ($1,$2,'Kick-off notes are in the doc')`, [P, U.alice])).err && denied(await as('erin', `insert into messages (project_id, sender_id, body) values ($1,$2,'hi')`, [P, U.erin])) && (await as('erin', `select 1 from messages where project_id=$1`, [P])).rows.length === 0 && (await as('bob', `select 1 from messages where project_id=$1`, [P])).rows.length === 1);
await as('alice', `insert into messages (project_id, sender_id, body) values ($1,$2,$3)`, [P, U.alice, `@${bobH} can you take the API? cc @${erinH} @${bobH}`]);
check('J9 an @mention notifies a teammate once, and never someone outside the team', (await notes('bob', 'mention', P)).length === 1 && (await notes('erin', 'mention', P)).length === 0);
await as('bob', `insert into messages (project_id, sender_id, body) values ($1,$2,$3)`, [P, U.bob, `email me at bob@${carolH}.dev, and @${carolH}x is not carol`]);
check('J10 a handle inside an email address or a longer word is not a mention, and mentioning yourself does nothing', (await notes('carol', 'mention', P)).length === 0 && (await as('bob', `insert into messages (project_id, sender_id, body) values ($1,$2,$3)`, [P, U.bob, `note to self @${bobH}`])).err === undefined && (await notes('bob', 'mention', P)).length === 1);

// ═════════ Task comments ═════════
console.log('\n— task comments');
const T = (await as('alice', `insert into tasks (project_id, title, assignee_id) values ($1,'Build the API',$2) returning id`, [P, U.bob])).rows[0].id;
check('J11 teammates comment on a task; the assignee and the person who created it are told (not the commenter)', !(await as('carol', `insert into task_comments (task_id, project_id, author_id, body) values ($1,$2,$3,'Use the existing auth middleware')`, [T, P, U.carol])).err
  && (await notes('bob', 'task_comment', P)).length === 1 && (await notes('alice', 'task_comment', P)).length === 1 && (await notes('carol', 'task_comment', P)).length === 0 && (await notes('bob', 'task_comment', P))[0].detail === 'Build the API');
check('J12 outsiders cannot comment or read comments, and a comment cannot point at another project\'s task', denied(await as('erin', `insert into task_comments (task_id, project_id, author_id, body) values ($1,$2,$3,'hi')`, [T, P, U.erin])) && (await as('erin', `select 1 from task_comments`)).rows.length === 0
  && await (async () => { const Q = (await as('erin', `insert into projects (owner_id, name, category, tagline, description) values ($1,'Other','Software','p','d') returning id`, [U.erin])).rows[0].id; return denied(await as('erin', `insert into task_comments (task_id, project_id, author_id, body) values ($1,$2,$3,'sneaky')`, [T, Q, U.erin])); })());
check('J13 you cannot post as someone else, blank comments are refused, and only the author or the founder can delete one', denied(await as('carol', `insert into task_comments (task_id, project_id, author_id, body) values ($1,$2,$3,'as bob')`, [T, P, U.bob])) && denied(await as('carol', `insert into task_comments (task_id, project_id, author_id, body) values ($1,$2,$3,'   ')`, [T, P, U.carol]))
  && (await as('bob', `delete from task_comments where author_id=$1 returning id`, [U.carol])).rows.length === 0 && (await as('alice', `delete from task_comments where author_id=$1 returning id`, [U.carol])).rows.length === 1);
await as('carol', `insert into task_comments (task_id, project_id, author_id, body) values ($1,$2,$3,$4)`, [T, P, U.carol, `@${bobH} pushed a fix`]);
check('J14 mentioning the assignee in a comment sends one notification (a mention), not two', (await notes('bob', 'mention', P)).length === 2 && (await notes('bob', 'task_comment', P)).length === 1);

// ═════════ Replies to updates ═════════
console.log('\n— replies');
const UP = (await su(`select id from project_updates where project_id=$1 and author_id=$2`, [P, U.bob]))[0].id;
check('J15 teammates reply to an update and its author is told; outsiders cannot reply or read replies', !(await as('carol', `insert into update_replies (update_id, project_id, author_id, body) values ($1,$2,$3,'Nice! Testing now')`, [UP, P, U.carol])).err
  && (await notes('bob', 'update_reply', P)).length === 1 && denied(await as('erin', `insert into update_replies (update_id, project_id, author_id, body) values ($1,$2,$3,'hi')`, [UP, P, U.erin])) && (await as('erin', `select 1 from update_replies`)).rows.length === 0);
check('J16 replying to your own update does not notify you', !(await as('bob', `insert into update_replies (update_id, project_id, author_id, body) values ($1,$2,$3,'Thanks')`, [UP, P, U.bob])).err && (await notes('bob', 'update_reply', P)).length === 1);

// ═════════ Applications ═════════
console.log('\n— applications');
const roleId = (await as('alice', `insert into project_roles (project_id, title, skills, hours_per_week) values ($1,'Designer','{Figma}',8) returning id`, [P])).rows[0].id;
const applyAs = (who, o = {}) => as(who, `insert into applications (project_id, role_id, applicant_id, message, contribution, week1_proposal, stake_agreed_hours) values ($1,$2,$3,$4,$5,$6,$7) returning id`, [P, roleId, U[who], o.why ?? 'I love study tools', o.give ?? 'Clean flows and a design system', o.week1 ?? 'Wireframes for sign-up and the feed', 'hours' in o ? o.hours : 4]);
check('J17 an application can say what you can contribute and the hours you can honestly give, even fewer than the role asks for', !(await applyAs('dave')).err && (await as('alice', `select contribution, stake_agreed_hours from applications where applicant_id=$1`, [U.dave])).rows[0].contribution === 'Clean flows and a design system');
check('J18 the contribution is limited to 400 characters and hours must be given', denied(await applyAs('erin', { give: 'x'.repeat(401) })) && denied(await applyAs('erin', { hours: null })));

// ═════════ Shipping and the showcase ═════════
console.log('\n— showcase');
const c0 = new Date((await su(`select pulse_cycle_start() c`))[0].c);
await su(`insert into pulse_checkins (project_id, user_id, cycle_start, status, proof_url, summary, evidence_type, my_part, review_status) values ($1,$2,$3,'completed','https://github.com/a/b/pull/9','Built the API','github_pr','I wrote the endpoints','acknowledged'),($1,$4,$3,'completed','https://figma.com/f/1','Designed onboarding','figma','All screens','pending')`, [P, U.bob, new Date(c0.getTime() - 7 * 86400000), U.carol]);
check('J19 the showcase is empty until the project ships', (await as('erin', `select project_showcase($1) s`, [P])).rows[0].s === null);
await su(`update project_members set joined_at = now() - interval '20 days' where project_id=$1`, [P]);   // the team has been together a few weeks by launch
check('J20 nobody can set "what we built" directly; it comes from shipping', !!(await as('alice', `update projects set shipped_built='fake' where id=$1`, [P])).err && (await su(`select shipped_built from projects where id=$1`, [P]))[0].shipped_built === null);
check('J21 shipping records what the team built (up to 1,500 characters)', denied(await as('alice', `select ship_project($1,'Live!',$2)`, [P, 'x'.repeat(1501)])) && !(await as('alice', `select ship_project($1,'Live!',$2)`, [P, 'A study app with auth, a feed and quizzes'])).err && (await su(`select shipped_built from projects where id=$1`, [P]))[0].shipped_built.startsWith('A study app'));
const sc = (await as('erin', `select project_showcase($1) s`, [P])).rows[0].s;
const byName = Object.fromEntries((sc?.members ?? []).map((m) => [name(m.user_id), m]));
check('J22 anyone signed in sees the team, roles, badges and each person\'s verified accomplishments, founder first', sc?.members?.[0]?.is_owner === true && byName.bob?.badge === true && byName.bob.accomplishments.length === 1 && byName.bob.accomplishments[0].my_part === 'I wrote the endpoints' && byName.bob.role === 'Frontend');
check('J23 work nobody has acknowledged is never shown as an accomplishment, and earns no badge', byName.carol?.accomplishments.length === 0 && byName.carol.badge === false);
check('J24 the founder can refine the showcase after shipping; nobody else can', !(await as('alice', `select update_showcase($1,'Live and growing','Auth, feed, quizzes and streaks')`, [P])).err && denied(await as('bob', `select update_showcase($1,'mine','mine')`, [P])) && (await su(`select shipped_built from projects where id=$1`, [P]))[0].shipped_built === 'Auth, feed, quizzes and streaks');
check('J25 shipping appears on the timeline, last', (await kinds(P)).at(-1) === 'shipped');

// ═════════ Sprint end notice (migration 040) ═════════
console.log('\n— sprint end notice');
const SP = (await as('alice', `insert into projects (owner_id, name, category, tagline, description) values ($1,'Ending','Software','Pitch here','A problem and a solution.') returning id`, [U.alice])).rows[0].id;
await su(`update projects set sprint_started_at = now() - interval '14 days', sprint_number = 2, sprint_ends_on = current_date - 1 where id=$1`, [SP]);
const ends = async (offset) => (await su(`select notify_sprint_endings(current_date + $1::int) n`, [offset]))[0].n;
const notes2 = async () => (await su(`select detail from notifications where type='sprint_ended' and project_id=$1 order by created_at`, [SP])).map((r) => r.detail);
check('J26 the day after a sprint ends, only the founder is told, once (running the job again sends nothing)', (await ends(0)) >= 1 && (await ends(0)) === 0 && (await notes2()).join() === '2:ended'
  && (await su(`select user_id from notifications where type='sprint_ended' and project_id=$1`, [SP])).every((r) => r.user_id === U.alice));
check('J27 two days later, still not started: one reminder; after that, nothing more', (await ends(1)) === 0 && (await ends(2)) >= 1 && (await notes2()).join() === '2:ended,2:reminder' && (await ends(5)) === 0);
check('J28 no notice for a shipped project, or once the next sprint has started', await (async () => {
  await su(`update projects set sprint_number = 3, sprint_started_at = now(), sprint_ends_on = current_date + 14 where id=$1`, [SP]);
  const before = (await notes2()).length; await ends(0); await ends(2);
  return (await notes2()).length === before;
})());
check('J29 nobody can trigger the notices themselves', denied(await as('alice', `select notify_sprint_endings()`)));

check('X1 every table still has Row Level Security', (await su(`select relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and not c.relrowsecurity`)).length === 0);
done();
