// The sprint workspace (migrations 026–027): starting a sprint, the 4-week checklist, the Sunday Pulse Check and its
// green/yellow/red health, re-opening a flagged person's role, and the automated prompts.
import { createHarness, reporter } from './harness.mjs';
const { as, su, U } = await createHarness({ seed: false, users: ['alice', 'bob', 'carol', 'dave', 'erin'] });
const { check, denied, done } = reporter('sprint.test');
const WEEK = 7 * 86400000;

const cyc = async (offset = 0, at = null) => new Date(new Date((await su(`select pulse_cycle_start(${at ? `'${at}'` : 'now()'}) c`))[0].c).getTime() + offset * WEEK);
const proj = async (owner, name, over = '') => (await as(owner, `insert into projects (owner_id, name, category, tagline, description, github_url, figma_url, discord_url ${over ? ',' + over.split('=')[0] : ''}) values ($1,$2,'Software','Pitch here','A problem and a solution.','https://github.com/a/b','https://figma.com/file/x','https://discord.gg/y' ${over ? ',' + over.split('=')[1] : ''}) returning id`, [U[owner], name])).rows[0].id;
const join = (pid, who, title = 'Engineer', daysAgo = 3) => su(`insert into project_members (project_id, user_id, role_title, joined_at) values ($1,$2,$3, now() - ($4 || ' days')::interval) on conflict do nothing`, [pid, U[who], title, String(daysAgo)]);
const checkin = (who, pid, status = 'completed', url = 'https://github.com/a/b/pull/1', summary = 'Built the login screen', help = null, et = 'github_pr', part = 'I built the screen') => as(who, `select submit_pulse_checkin($1,$2,$3,$4,$5,$6,$7)`, [pid, status, url, summary, help, et, part]);
const status = async (who, pid) => Object.fromEntries((await as(who, `select * from pulse_status($1)`, [pid])).rows.map((r) => [Object.keys(U).find((k) => U[k] === r.user_id), r]));
const insertPast = (pid, who, cycleStart, st = 'completed') => su(`insert into pulse_checkins (project_id, user_id, cycle_start, status, proof_url, summary) values ($1,$2,$3,$4,$5,'did a thing') on conflict do nothing`, [pid, U[who], cycleStart.toISOString(), st, st === 'completed' ? 'https://github.com/a/b/pull/9' : null]);

// ═════════ Starting the sprint ═════════
console.log('\n— starting the sprint');
const P = await proj('alice', 'StudyMate');
check('S1 the founder cannot start without a teammate', /at least one teammate/.test((await as('alice', `select start_project_sprint($1)`, [P])).err ?? ''));
await join(P, 'bob', 'Frontend Developer', 0);
const bare = await proj('alice', 'No links'); await su(`update projects set github_url=null, figma_url=null, discord_url=null where id=$1`, [bare]); await join(bare, 'bob');
check('S2 GitHub, Figma and Discord are all optional: a sprint starts with none of them', !(await as('alice', `select start_project_sprint($1)`, [bare])).err && (await su(`select sprint_started_at is not null s from projects where id=$1`, [bare]))[0].s === true);
check('S3 only the founder can start it: teammates and outsiders cannot', denied(await as('bob', `select start_project_sprint($1)`, [P])) && denied(await as('erin', `select start_project_sprint($1)`, [P])));
await su(`update projects set sprint_ends_on = current_date + 14 where id=$1`, [P]);
check('S4 starting works, keeps the founder\'s end date (within 30 days), and tells the team (not the founder)', !(await as('alice', `select start_project_sprint($1)`, [P])).err && (await su(`select sprint_started_at is not null s, sprint_ends_on - current_date d from projects where id=$1`, [P]))[0].d === 14 && (await su(`select 1 from notifications where user_id=$1 and type='sprint_started' and project_id=$2`, [U.bob, P])).length === 1 && (await su(`select 1 from notifications where user_id=$1 and type='sprint_started' and project_id=$2`, [U.alice, P])).length === 0);
check('S5 it cannot be started twice', /already started/.test((await as('alice', `select start_project_sprint($1)`, [P])).err ?? ''));
check('S6 the start time cannot be forged by writing the row', await (async () => { const B2 = await proj('carol', 'Forge'); await as('carol', `update projects set sprint_started_at = now() - interval '20 days' where id=$1`, [B2]); return (await su(`select sprint_started_at from projects where id=$1`, [B2]))[0].sprint_started_at === null; })());
const items = (await su(`select id, title, start_week, end_week, target_on - current_date n, done, (select count(*)::int from tasks t where t.milestone_id = m.id) tasks from milestones m where project_id=$1 order by position`, [P]));
check('S7 a project that never approved a roadmap gets the plain four-step one, in order, each with starter tasks, none done', items.length === 4 && items.map((i) => i.title).join('|') === 'Planning & Design|Core Development|Integration & Testing|Launch' && items.every((i) => !i.done && i.tasks === 2));
check('S8 the steps are spread across the timeline (a 14-day sprint is 2 weeks) and nothing is dated past its end', items.every((i) => i.end_week <= 2 && i.start_week <= i.end_week && i.n <= 14) && items[3].end_week === 2 && items[0].start_week === 1);
check('S9 an end date over 30 days out can never be set, before or after the start', await (async () => { const Q = await proj('dave', 'Cap'); await join(Q, 'erin'); return denied(await as('dave', `update projects set sprint_ends_on = current_date + 31 where id=$1`, [Q])); })());
check('S10 an old or past end date is replaced by a full 30 days at start', await (async () => { const Q = await proj('dave', 'Stale end'); await join(Q, 'erin'); await su(`update projects set sprint_ends_on = current_date + 2 where id=$1`, [Q]); await as('dave', `select start_project_sprint($1)`, [Q]); return (await su(`select sprint_ends_on - current_date d from projects where id=$1`, [Q]))[0].d === 30; })());
check('S11 a project that already has a roadmap (any milestones) does not get a second one', await (async () => { const Q = await proj('carol', 'Has weeks'); await join(Q, 'erin'); await su(`insert into milestones (project_id, title, phase, position) values ($1,'Mine','Week 1',0)`, [Q]); await as('carol', `select start_project_sprint($1)`, [Q]); return (await su(`select count(*)::int c from milestones where project_id=$1`, [Q]))[0].c === 1; })());

// ═════════ The checklist ═════════
console.log('\n— the checklist');
const I = Object.fromEntries((await su(`select id, title from milestones where project_id=$1`, [P])).map((r) => [r.title, r.id]));
check('C1 the founder can give an item to a teammate, but not to an outsider', !(await as('alice', `update milestones set assignee_id=$2 where id=$1`, [I['Planning & Design'], U.bob])).err && denied(await as('alice', `update milestones set assignee_id=$2 where id=$1`, [I['Planning & Design'], U.erin])));
check('C2 the owner of an item can tick it (and untick it)', !(await as('bob', `select set_checklist_item($1,true)`, [I['Planning & Design']])).err && (await su(`select done from milestones where id=$1`, [I['Planning & Design']]))[0].done === true && !(await as('bob', `select set_checklist_item($1,false)`, [I['Planning & Design']])).err && (await su(`select done from milestones where id=$1`, [I['Planning & Design']]))[0].done === false);
check('C3 a teammate cannot tick an item they do not own; neither can an outsider; the founder can tick anything', denied(await as('bob', `select set_checklist_item($1,true)`, [I['Core Development']])) && denied(await as('erin', `select set_checklist_item($1,true)`, [I['Planning & Design']])) && !(await as('alice', `select set_checklist_item($1,true)`, [I['Core Development']])).err);
check('C4 teammates cannot edit the checklist directly (titles, assignment, done)', (await as('bob', `update milestones set done=true, title='x' where id=$1 returning id`, [I['Launch']])).rows.length === 0 && denied(await as('bob', `insert into milestones (project_id, title) values ($1,'sneaky')`, [P])));
check('C5 ticking the item tells the team (the existing milestone alert)', (await su(`select 1 from notifications where type='milestone_done' and project_id=$1`, [P])).length >= 1);
check('C6 someone who leaves keeps no ownership: the item becomes unassigned only if their profile goes; a removed member cannot tick it', await (async () => { await su(`delete from project_members where project_id=$1 and user_id=$2`, [P, U.bob]); const r = await as('bob', `select set_checklist_item($1,true)`, [I['Planning & Design']]); await join(P, 'bob', 'Frontend Developer', 3); return denied(r); })());

// ═════════ The cycle ═════════
console.log('\n— the weekly cycle');
check('Y1 a cycle runs from Sunday 12:00 UTC to the next: just before noon belongs to the old cycle, noon starts the new one', await (async () => {
  const a = await cyc(0, '2026-11-08 11:59:59+00'), b = await cyc(0, '2026-11-08 12:00:00+00'), c = await cyc(0, '2026-11-14 23:59:59+00');
  return a.toISOString() === '2026-11-01T12:00:00.000Z' && b.toISOString() === '2026-11-08T12:00:00.000Z' && c.toISOString() === '2026-11-08T12:00:00.000Z';
})());
check('Y2 every cycle starts on a Sunday at 12:00 UTC', (await su(`select count(*)::int c from generate_series(0,60) g where extract(dow from pulse_cycle_start(timestamptz '2026-01-01' + g * interval '1 day') at time zone 'utc') <> 0 or extract(hour from pulse_cycle_start(timestamptz '2026-01-01' + g * interval '1 day') at time zone 'utc') <> 12`))[0].c === 0);

// ═════════ Checking in ═════════
console.log('\n— checking in');
check('K1 you cannot check in before the sprint starts', await (async () => { const Q = await proj('erin', 'Early'); return /hasn.t started/.test((await as('erin', `select submit_pulse_checkin($1,'completed','https://github.com/a/b/pull/1','x')`, [Q])).err ?? ''); })());
check('K2 outsiders cannot check in', denied(await checkin('erin', P)));
await su(`update projects set last_progress_at = null where id=$1`, [P]);
check('K3 a member checks in as Active with a link and a summary: recorded, counted as work, and counts as project progress', !(await checkin('bob', P)).err && (await su(`select checkins_count from contributions where project_id=$1 and user_id=$2`, [P, U.bob]))[0].checkins_count === 1 && (await su(`select last_progress_at from projects where id=$1`, [P]))[0].last_progress_at !== null);
await join(P, 'carol', 'Backend Developer', 3);
check('K4 Completed needs a link, and it must be https: none, http, or junk are refused', /link/.test((await checkin('carol', P, 'completed', null)).err ?? '') && denied(await checkin('carol', P, 'completed', 'http://x.com/a')) && denied(await checkin('carol', P, 'completed', 'javascript:alert(1)')));
check('K5 the summary is required, one sentence-sized (200 characters), and blank-looking text does not count', denied(await checkin('bob', P, 'completed', 'https://x.io/a', '')) && denied(await checkin('bob', P, 'completed', 'https://x.io/a', ' \n\t ')) && denied(await checkin('bob', P, 'completed', 'https://x.io/a', 'x'.repeat(201))));
check('K6 only Active or Blocked exist', denied(await checkin('bob', P, 'fine', 'https://x.io/a')));
check('K7 checking in again in the same cycle updates it (no duplicate row, no extra credit)', !(await checkin('bob', P, 'completed', 'https://github.com/a/b/pull/2', 'Added logout')).err && (await su(`select count(*)::int c from pulse_checkins where project_id=$1 and user_id=$2`, [P, U.bob]))[0].c === 1 && (await su(`select checkins_count from contributions where project_id=$1 and user_id=$2`, [P, U.bob]))[0].checkins_count === 1 && (await su(`select summary from pulse_checkins where project_id=$1 and user_id=$2`, [P, U.bob]))[0].summary === 'Added logout');
check('K8 Blocked needs no link but does need the help requested; the founder is told once per cycle, with the reason', !(await checkin('carol', P, 'blocked', null, 'Waiting on the API keys', 'Need keys from Bob')).err && !(await checkin('carol', P, 'blocked', null, 'Still waiting on the API keys', 'Need keys from Bob')).err && (await su(`select detail from notifications where user_id=$1 and type='pulse_blocked'`, [U.alice])).length === 1 && (await su(`select detail from notifications where user_id=$1 and type='pulse_blocked'`, [U.alice]))[0].detail === 'Need keys from Bob');
check('K9 nobody can write check-ins directly: not insert, not edit, not delete, not even for themselves', denied(await as('bob', `insert into pulse_checkins (project_id, user_id, cycle_start, status, proof_url, summary) values ($1,$2,now(),'completed','https://x.io/a','x')`, [P, U.bob])) && denied(await as('bob', `update pulse_checkins set summary='forged' where user_id=$1`, [U.bob])) && denied(await as('alice', `delete from pulse_checkins where project_id=$1`, [P])));
check('K10 only the team reads check-ins; an outsider and a signed-out visitor see none', (await as('bob', `select 1 from pulse_checkins where project_id=$1`, [P])).rows.length >= 2 && (await as('erin', `select 1 from pulse_checkins`)).rows.length === 0 && (await as('anon', `select 1 from pulse_checkins`)).rows.length === 0);
check('K11 check-ins count as recorded work: a teammate with only check-ins can be confirmed and vouched for', await (async () => { await su(`update contributions set joined_at = now() - interval '3 days' where project_id=$1`, [P]); const cid = (await su(`select id from contributions where project_id=$1 and user_id=$2`, [P, U.bob]))[0].id; const a = await as('alice', `select confirm_contribution($1)`, [cid]); const b = await as('alice', `select vouch_for($1,$2,'{React}','Reliable weekly')`, [P, U.bob]); return !a.err && !b.err; })());

// ═════════ Health: green, yellow, red ═════════
console.log('\n— health');
const H = await proj('alice', 'Health'); await join(H, 'bob', 'Frontend', 24); await join(H, 'carol', 'Backend', 24); await join(H, 'dave', 'ML', 24); await join(H, 'erin', 'Designer', 1);
await su(`update projects set sprint_started_at = now() - interval '28 days', sprint_ends_on = current_date + 2 where id=$1`, [H]);
const c0 = await cyc(); const back = (k) => new Date(c0.getTime() - k * WEEK);
// bob: checked in every completed cycle. carol: missed only the most recent. dave: missed the latest two but checked in before that. erin: joined yesterday.
for (const k of [1, 2, 3]) await insertPast(H, 'bob', back(k));
for (const k of [2, 3]) await insertPast(H, 'carol', back(k));
await insertPast(H, 'dave', back(3));
let s = await status('alice', H);
check('H1 no missed check-ins is green (Active)', s.bob.health === 'active' && s.bob.missed_streak === 0);
check('H2 one missed Sunday is yellow (Warning)', s.carol.health === 'warning' && s.carol.missed_streak === 1);
check('H3 two missed Sundays in a row is red (Flagged)', s.dave.health === 'flagged' && s.dave.missed_streak === 2);
check('H4 someone who joined yesterday is not penalised for cycles that ended before they were there', s.erin.health === 'active' && s.erin.missed_streak === 0);
check('H5 the founder is listed first, and is marked as the founder', Object.values(s)[0].is_owner === true && s.alice.is_owner === true);
check('H6 the table shows each person\'s latest proof link, summary and Blocked state', s.bob.last_proof_url?.startsWith('https://') && s.bob.last_summary === 'did a thing');
check('H7 a check-in this cycle does not repair the past: a missed run is judged on completed cycles only, so checking in now keeps Flagged until a full cycle passes... but it is shown as checked in', await (async () => { await as('dave', `select submit_pulse_checkin($1,'active','https://github.com/a/b/pull/5','Back at it',null,'github_pr','I fixed the build')`, [H]); const t = await status('alice', H); return t.dave.checked_in_now === true && t.dave.missed_streak === 2; })());
check('H8 checking in on the most recent completed cycle resets the streak', await (async () => { await insertPast(H, 'carol', back(1)); const t = await status('alice', H); return t.carol.health === 'active' && t.carol.missed_streak === 0; })());
check('H9 a Blocked check-in counts as checking in (it is honest, not a miss) but is shown as blocked', await (async () => { await su(`delete from pulse_checkins where project_id=$1 and user_id=$2 and cycle_start=$3`, [H, U.bob, back(1).toISOString()]); await insertPast(H, 'bob', back(1), 'blocked'); const t = await status('alice', H); return t.bob.health === 'active' && t.bob.missed_streak === 0; })());
check('H10 outsiders and signed-out visitors cannot see who is flagged', (await as('erin', `select * from pulse_status($1)`, [await proj('carol', 'Other')])).rows.length === 0 && (await as('anon', `select * from pulse_status($1)`, [H])).rows.length === 0 || denied(await as('anon', `select * from pulse_status($1)`, [H])));
check('H11 a long run of misses is capped (12 cycles back), so it never loops forever', await (async () => { const L = await proj('alice', 'Long ago'); await join(L, 'bob', 'x', 400); await su(`update projects set sprint_started_at = now() - interval '399 days' where id=$1`, [L]); return (await su(`select pulse_missed_streak($1,$2) s`, [L, U.bob]))[0].s === 12; })());

// ═════════ Re-opening a role ═════════
console.log('\n— re-opening a role');
const R = await proj('alice', 'Reopen'); await su(`update projects set recruiting=false where id=$1`, [R]);
const role = (await su(`insert into project_roles (project_id, title, hours_per_week, filled) values ($1,'ML Engineer',5,false),($1,'Designer',4,false) returning id, title`, [R]));
const mlRole = role.find((r) => r.title === 'ML Engineer').id;
await su(`insert into applications (project_id, role_id, applicant_id, message, status, stage) values ($1,$2,$3,'hi','accepted','applied')`, [R, mlRole, U.dave]);
await join(R, 'dave', 'ML Engineer', 30); await join(R, 'erin', 'Designer', 30); await su(`update projects set sprint_started_at = now() - interval '28 days', sprint_ends_on = current_date + 2 where id=$1`, [R]);
const r0 = await cyc(); const rb = (k) => new Date(r0.getTime() - k * WEEK);
await insertPast(R, 'erin', rb(1)); await insertPast(R, 'erin', rb(2));      // erin is fine; dave has missed everything
await su(`update project_roles set filled = true where project_id=$1`, [R]);   // both roles are now filled, as after acceptance
check('O1 a teammate who is not flagged cannot be removed this way', /missed two check-ins/.test((await as('alice', `select reopen_role($1,$2)`, [R, U.erin])).err ?? ''));
check('O2 only the founder can re-open a role; and not their own', denied(await as('erin', `select reopen_role($1,$2)`, [R, U.dave])) && denied(await as('alice', `select reopen_role($1,$2)`, [R, U.alice])));
check('O3 the flagged person is removed, told, and their record shows they were removed', !(await as('alice', `select reopen_role($1,$2)`, [R, U.dave])).err && (await su(`select 1 from project_members where project_id=$1 and user_id=$2`, [R, U.dave])).length === 0 && (await su(`select 1 from notifications where user_id=$1 and type='member_removed'`, [U.dave])).length === 1 && (await su(`select ended_reason from contributions where project_id=$1 and user_id=$2`, [R, U.dave]))[0].ended_reason === 'removed');
check('O4 their role card is open again, the project is recruiting again, and the other role stays filled', (await su(`select filled from project_roles where id=$1`, [mlRole]))[0].filled === false && (await su(`select recruiting from projects where id=$1`, [R]))[0].recruiting === true && (await su(`select filled from project_roles where project_id=$1 and title='Designer'`, [R]))[0].filled === true);
check('O5 the open role is visible in discovery to everyone signed in, and the removed person can apply again', (await as('carol', `select 1 from project_roles where id=$1 and not filled`, [mlRole])).rows.length === 1 && (await su(`select status from applications where applicant_id=$1 and project_id=$2`, [U.dave, R]))[0].status === 'expired');
check('O6 a flagged person who joined without an application: the role with their title is re-opened', await (async () => { const Z = await proj('alice', 'No application'); const rid = (await su(`insert into project_roles (project_id, title, hours_per_week, filled) values ($1,'Tester',3,true) returning id`, [Z]))[0].id; await join(Z, 'bob', 'Tester', 30); await su(`update projects set sprint_started_at = now() - interval '28 days', sprint_ends_on = current_date + 2 where id=$1`, [Z]); const r = await as('alice', `select reopen_role($1,$2)`, [Z, U.bob]); return !r.err && (await su(`select filled from project_roles where id=$1`, [rid]))[0].filled === false; })());

// ═════════ The Sunday prompts ═════════
console.log('\n— the Sunday prompts');
const N = await proj('alice', 'Prompts'); await join(N, 'bob', 'x', 30); await join(N, 'carol', 'y', 30); await join(N, 'dave', 'z', 30);
await su(`update projects set sprint_started_at = now() - interval '28 days', sprint_ends_on = current_date + 2 where id=$1`, [N]);
const n0 = await cyc(); const nb = (k) => new Date(n0.getTime() - k * WEEK);
await insertPast(N, 'bob', nb(1)); await insertPast(N, 'bob', nb(2)); await insertPast(N, 'carol', nb(2));   // carol missed 1, dave missed 2+
await su(`delete from notifications`);
const out1 = (await su(`select send_pulse_prompts() r`))[0].r; await su(`select send_pulse_prompts()`);
const cnt = async (type, who) => (await su(`select 1 from notifications where type='${type}' and user_id=$1 and project_id=$2`, [U[who], N])).length;
check('P1 everyone on the team (founder included) is prompted exactly once per cycle, however often the job runs', await cnt('pulse_due', 'alice') === 1 && await cnt('pulse_due', 'bob') === 1 && await cnt('pulse_due', 'carol') === 1 && await cnt('pulse_due', 'dave') === 1 && await cnt('pulse_due', 'erin') === 0);
check('P2 people who missed the last check-in are told, once', await cnt('pulse_missed', 'carol') === 1 && await cnt('pulse_missed', 'dave') === 1 && await cnt('pulse_missed', 'bob') === 0);
check('P3 the founder is told about someone who has missed two in a row, once, naming them; not about someone who missed one', (await su(`select actor_id from notifications where type='pulse_flagged' and user_id=$1 and project_id=$2`, [U.alice, N])).length === 1 && (await su(`select actor_id from notifications where type='pulse_flagged' and user_id=$1 and project_id=$2`, [U.alice, N]))[0].actor_id === U.dave);  // (the job's own totals also include the other test projects above, so only this project's notifications are checked)
check('P4 projects that have not started, have shipped, or ended long ago are left alone', await (async () => { const A = await proj('alice', 'Not started'); await join(A, 'bob'); const B = await proj('alice', 'Shipped'); await join(B, 'bob'); await su(`update projects set sprint_started_at = now() - interval '10 days', sprint_ends_on = current_date + 20, shipped_at = now() where id=$1`, [B]); const C = await proj('alice', 'Long over'); await join(C, 'bob'); await su(`update projects set sprint_started_at = now() - interval '60 days', sprint_ends_on = current_date - 30 where id=$1`, [C]); await su(`delete from notifications`); await su(`select send_pulse_prompts()`); return (await su(`select 1 from notifications where project_id in ($1,$2,$3)`, [A, B, C])).length === 0; })());
check('P5 ordinary users cannot run the job (it would let anyone spam notifications)', denied(await as('bob', `select send_pulse_prompts()`)) && denied(await as('bob', `select pulse_missed_streak($1,$2)`, [N, U.dave])));

check('X1 every table still has Row Level Security (including pulse_checkins)', (await su(`select relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and not c.relrowsecurity`)).length === 0);
done();
