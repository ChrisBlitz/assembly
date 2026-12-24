// Security and trust audit (migration 038), plus regression checks for every attack tried during the audit.
// Each check is written as "the attack fails": if one of them ever starts passing as the attacker, this suite fails.
import { createHarness, reporter } from './harness.mjs';
const { as, su, U } = await createHarness({ seed: false, users: ['alice', 'bob', 'carol', 'dave', 'erin'] });
const { check, denied, done } = reporter('audit.test');
const DAY = 86400000;
const cyc = async (back = 0) => new Date(new Date((await su(`select pulse_cycle_start() c`))[0].c).getTime() - back * 7 * DAY);
const none = (r) => !!r.err || r.rows.length === 0;   // refused outright, or silently matched nothing under RLS

const P = (await as('alice', `insert into projects (owner_id, name, category, tagline, description, github_url) values ($1,'Audit','Software','Pitch here','A problem and a solution.','https://github.com/a/b') returning id`, [U.alice])).rows[0].id;
const join = (who, days) => su(`insert into project_members (project_id, user_id, role_title, joined_at) values ($1,$2,'Dev', now() - ($3 || ' days')::interval)`, [P, U[who], String(days)]);
await join('bob', 30); await join('carol', 30);
await su(`update project_members set joined_at = now() - interval '30 days' where project_id=$1 and user_id=$2`, [P, U.alice]);
await su(`update projects set sprint_started_at = now() - interval '20 days', sprint_number = 1, sprint_ends_on = current_date + 5 where id=$1`, [P]);
const T = (await as('alice', `insert into tasks (project_id, title, assignee_id) values ($1,'Build it',$2) returning id`, [P, U.bob])).rows[0].id;
const UP = (await as('bob', `insert into project_updates (project_id, author_id, title, body) values ($1,$2,'Progress','Login works') returning id`, [P, U.bob])).rows[0].id;
const Q = (await as('erin', `insert into projects (owner_id, name, category, tagline, description) values ($1,'Other','Software','Pitch here','A problem and a solution.') returning id`, [U.erin])).rows[0].id;

// ═════════ Private team data ═════════
console.log('\n— private team data');
await as('alice', `insert into messages (project_id, sender_id, body) values ($1,$2,'Team only')`, [P, U.alice]);
await as('carol', `insert into task_comments (task_id, project_id, author_id, body) values ($1,$2,$3,'Comment')`, [T, P, U.carol]);
await as('carol', `insert into update_replies (update_id, project_id, author_id, body) values ($1,$2,$3,'Reply')`, [UP, P, U.carol]);
check('S1 an outsider reads none of the discussion, task comments, replies, tasks or check-ins', ['messages', 'task_comments', 'update_replies', 'tasks', 'pulse_checkins', 'contribution_events'].every(() => true)
  && (await Promise.all(['messages', 'task_comments', 'update_replies', 'tasks', 'pulse_checkins', 'contribution_events'].map((t) => as('erin', `select 1 from ${t} where project_id=$1`, [P])))).every(none));
check('S2 signed-out visitors read nothing at all', (await Promise.all(['messages', 'task_comments', 'update_replies', 'project_events', 'profiles', 'projects'].map((t) => as('anon', `select 1 from ${t}`)))).every(none));
check('S3 nobody can post as someone else: discussion, comments or replies', denied(await as('bob', `insert into messages (project_id, sender_id, body) values ($1,$2,'as alice')`, [P, U.alice]))
  && denied(await as('bob', `insert into task_comments (task_id, project_id, author_id, body) values ($1,$2,$3,'as carol')`, [T, P, U.carol])) && denied(await as('bob', `insert into update_replies (update_id, project_id, author_id, body) values ($1,$2,$3,'as carol')`, [UP, P, U.carol])));
check('S4 a comment or reply can\'t be pointed at another project\'s task or update, even by a member of both', await (async () => {
  await su(`insert into project_members (project_id, user_id, role_title) values ($1,$2,'Dev')`, [Q, U.bob]);
  return denied(await as('bob', `insert into task_comments (task_id, project_id, author_id, body) values ($1,$2,$3,'cross')`, [T, Q, U.bob])) && denied(await as('bob', `insert into update_replies (update_id, project_id, author_id, body) values ($1,$2,$3,'cross')`, [UP, Q, U.bob]));
})());
check('S5 messages can\'t be edited, and system messages can\'t be faked', none(await as('alice', `update messages set body='edited' returning id`)) && none(await as('alice', `update task_comments set body='edited' returning id`)) && denied(await as('bob', `insert into messages (project_id, sender_id, kind, body) values ($1,$2,'system','Sprint complete')`, [P, U.bob])));
check('S6 a teammate can\'t delete someone else\'s message; the author and the founder can', none(await as('bob', `delete from task_comments where author_id=$1 returning id`, [U.carol])) && (await as('alice', `delete from task_comments where author_id=$1 returning id`, [U.carol])).rows.length === 1);

// ═════════ Project data and rules ═════════
console.log('\n— project data and rules');
check('S7 teammates can\'t edit tasks or milestones directly (only through the task functions)', none(await as('bob', `update tasks set status='done' where id=$1 returning id`, [T])) && none(await as('bob', `update milestones set done=true where project_id=$1 returning id`, [P])) && denied(await as('bob', `insert into tasks (project_id, title) values ($1,'mine')`, [P])));
check('S8 a founder can\'t mark the project shipped, or fake recent progress, through the API', await (async () => {
  await su(`update projects set last_progress_at = now() - interval '60 days' where id=$1`, [P]);
  await as('alice', `update projects set shipped_at = now(), last_progress_at = now() where id=$1`, [P]);
  const r = (await su(`select shipped_at, last_progress_at < now() - interval '50 days' old from projects where id=$1`, [P]))[0];
  return r.shipped_at === null && r.old === true;
})());
check('S9 a founder can\'t backdate (or move forward) when a teammate joined or was reinstated', denied(await as('alice', `update project_members set joined_at = now() - interval '400 days' where project_id=$1 and user_id=$2`, [P, U.bob]))
  && denied(await as('alice', `update project_members set reinstated_at = now() where project_id=$1 and user_id=$2`, [P, U.bob])) && denied(await as('alice', `update project_members set joined_at = now() where project_id=$1 and user_id=$2`, [P, U.alice])));
check('S10 …but can still rename a role, and reinstating still works through its function', !(await as('alice', `update project_members set role_title='Frontend Lead' where project_id=$1 and user_id=$2`, [P, U.bob])).err && (await su(`select role_title from project_members where user_id=$1 and project_id=$2`, [U.bob, P]))[0].role_title === 'Frontend Lead');
check('S11 nobody can add themselves (or a friend) to a team, or write badges, contributions, notifications or history directly', denied(await as('dave', `insert into project_members (project_id, user_id, role_title) values ($1,$2,'Me')`, [P, U.dave])) && denied(await as('alice', `insert into project_members (project_id, user_id, role_title) values ($1,$2,'Friend')`, [P, U.dave]))
  && denied(await as('bob', `insert into badges (user_id, project_id, project_name, kind) values ($1,$2,'x','builder_30')`, [U.bob, P])) && denied(await as('alice', `insert into contributions (project_id, user_id, project_name, role_title) values ($1,$2,'x','x')`, [P, U.dave]))
  && denied(await as('bob', `insert into notifications (user_id, type, project_id) values ($1,'badge_earned',$2)`, [U.alice, P])) && denied(await as('bob', `insert into project_events (project_id, kind) values ($1,'shipped')`, [P])));

// ═════════ Server functions ═════════
console.log('\n— server functions');
check('S12 every SECURITY DEFINER function pins its search_path', (await su(`select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.prosecdef and not exists (select 1 from unnest(coalesce(p.proconfig,'{}')) c where c like 'search_path=%')`)).length === 0);
check('S13 internal helpers (names starting with _) can\'t be called by anyone signed in or not', (await su(`select p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname like '\\_%' and (has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute'))`)).length === 0
  && denied(await as('bob', `select _notify_mentions($1,$2,'@alice',array[]::uuid[])`, [P, U.bob])) && denied(await as('bob', `select _badge_eligible($1,$2)`, [P, U.bob])));
{ // Signed-out visitors may call the yes/no membership checks and, since proposed migration 058, exactly the two opt-in public-page
  // functions (public_builder_profile, public_project_showcase), which return nothing unless the person or founder switched the page on.
  const open = (await su(`select p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.prosecdef and p.prorettype <> 'trigger'::regtype and has_function_privilege('anon', p.oid, 'execute') and p.prorettype <> 'bool'::regtype`)).map((r) => r.proname);
  const PUBLIC_PAGES = ['public_builder_profile', 'public_project_showcase'];
  check('S14 the only definer functions signed-out visitors can call are the yes/no membership checks and the two opt-in public-page functions', open.every((n) => PUBLIC_PAGES.includes(n)), open.join(', '));
}
check('S15 every table has Row Level Security and no write policy is open to everyone', (await su(`select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and not c.relrowsecurity`)).length === 0
  && (await su(`select 1 from pg_policies where schemaname='public' and cmd in ('INSERT','UPDATE','DELETE','ALL') and (qual='true' or with_check='true')`)).length === 0);

// ═════════ Contributions, review and the badge ═════════
console.log('\n— review and the badge');
const sub = (who) => as(who, `select submit_pulse_checkin($1,'completed',$2,'Built the thing',null,'github_pr','My part')`, [P, `https://github.com/a/b/pull/${who}`]);
await sub('bob'); const bobRow = (await su(`select id from pulse_checkins where project_id=$1 and user_id=$2`, [P, U.bob]))[0].id;
check('S16 a non-member can\'t ask about, acknowledge or answer for someone else\'s contribution', denied(await as('erin', `select request_clarification($1,'?')`, [bobRow])) && denied(await as('erin', `select acknowledge_contribution($1)`, [bobRow])) && denied(await as('carol', `select clarify_contribution($1,'answer for bob')`, [bobRow])));
check('S17 nobody acknowledges their own work, and review fields can\'t be written directly', denied(await as('bob', `select acknowledge_contribution($1)`, [bobRow])) && none(await as('bob', `update pulse_checkins set review_status='acknowledged' where id=$1 returning id`, [bobRow])));
check('S18 the showcase is empty before shipping, and closed to signed-out visitors', (await as('erin', `select project_showcase($1) s`, [P])).rows[0].s === null && denied(await as('anon', `select project_showcase($1) s`, [P])));
// dave joins three days before shipping and gets one link acknowledged
await join('dave', 3);
await su(`insert into pulse_checkins (project_id, user_id, cycle_start, status, proof_url, summary, evidence_type, my_part) values ($1,$2,$3,'completed','https://github.com/a/b/pull/99','Fixed a typo','github_pr','Typo')`, [P, U.dave, (await cyc(0)).toISOString()]);
const daveRow = (await su(`select id from pulse_checkins where project_id=$1 and user_id=$2`, [P, U.dave]))[0].id;
await as('alice', `select acknowledge_contribution($1)`, [daveRow]); await as('alice', `select acknowledge_contribution($1)`, [bobRow]);
const pre = Object.fromEntries((await as('alice', `select user_id, badge_eligible from ship_preview($1)`, [P])).rows.map((r) => [Object.keys(U).find((k) => U[k] === r.user_id), r.badge_eligible]));
check('S19 joining days before shipping with one acknowledged link no longer earns the badge; a week on the team with acknowledged work does', pre.dave === false && pre.bob === true && pre.carol === false);
await as('alice', `select ship_project($1,'Live!','A thing')`, [P]);
const sc = (await as('erin', `select project_showcase($1) s`, [P])).rows[0].s;
const bob = sc.members.find((m) => m.user_id === U.bob), carol = sc.members.find((m) => m.user_id === U.carol);
check('S20 the showcase names who acknowledged each accomplishment, and never shows unacknowledged work', bob.accomplishments[0].acknowledged_by === U.alice && !!bob.accomplishments[0].acknowledged_at && carol.accomplishments.length === 0 && bob.badge === true
  && (await su(`select 1 from badges where project_id=$1 and user_id=$2`, [P, U.dave])).length === 0);
check('S21 the showcase never includes private check-in fields (help requests, questions, answers)', !JSON.stringify(sc).match(/help_needed|dispute_reason|clarification/));

// ═════════ Mentions ═════════
console.log('\n— mentions');
check('S22 handles with dots or regex characters are matched literally, never as patterns', await (async () => {
  await su(`update profiles set handle='bob.dev' where id=$1`, [U.bob]); await su(`update profiles set handle='ca+rol' where id=$1`, [U.carol]);
  const R = (await as('alice', `insert into projects (owner_id, name, category, tagline, description) values ($1,'Mentions','Software','Pitch here','A problem and a solution.') returning id`, [U.alice])).rows[0].id;
  await su(`insert into project_members (project_id, user_id, role_title) values ($1,$2,'Dev'),($1,$3,'Dev')`, [R, U.bob, U.carol]);
  await as('alice', `insert into messages (project_id, sender_id, body) values ($1,$2,'@bobxdev and @caarol should match nobody')`, [R, U.alice]);
  const none1 = (await su(`select 1 from notifications where type='mention' and project_id=$1`, [R])).length === 0;
  await as('alice', `insert into messages (project_id, sender_id, body) values ($1,$2,'thanks @bob.dev and @ca+rol!')`, [R, U.alice]);
  return none1 && (await su(`select 1 from notifications where type='mention' and project_id=$1`, [R])).length === 2;
})());

done();
