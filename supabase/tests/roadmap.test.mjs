// The roadmap (migrations 034–035): founder-approved milestones of any total length, tasks inside them (To Do → In Progress → In Review → Done),
// milestone completion from tasks, and consecutive sprints of up to 30 days with a review between them.
import { createHarness, reporter } from './harness.mjs';
const { as, su, U } = await createHarness({ seed: false, users: ['alice', 'bob', 'carol', 'dave', 'erin'] });
const { check, denied, done } = reporter('roadmap.test');
const WEEK = 7 * 86400000;
const cycle = async (back = 0) => new Date(new Date((await su(`select pulse_cycle_start() c`))[0].c).getTime() - back * WEEK);

const mk = async (owner, name, weeks = null) => (await as(owner, `insert into projects (owner_id, name, category, tagline, description, roadmap_weeks) values ($1,$2,'Software','Pitch here','A problem and a solution.',$3) returning id`, [U[owner], name, weeks])).rows[0]?.id;
const member = async (P, who, daysAgo = 10) => { await su(`insert into project_members (project_id, user_id, role_title, joined_at) values ($1,$2,'Engineer', now() - ($3 || ' days')::interval) on conflict do nothing`, [P, U[who], String(daysAgo)]); };
const ms = async (P, owner, title, pos, s, e, details = 'What this step means') => (await as(owner, `insert into milestones (project_id, title, details, target, position, start_week, end_week) values ($1,$2,$3,$4,$5,$6,$7) returning id`, [P, title, details, `Weeks ${s}–${e}`, pos, s, e])).rows[0]?.id;
const task = async (P, owner, title, mid, assignee = null, due = null) => as(owner, `insert into tasks (project_id, title, milestone_id, assignee_id, due_on) values ($1,$2,$3,$4,$5) returning id`, [P, title, mid, assignee ? U[assignee] : null, due]);
const move = (who, t, st) => as(who, `select set_task_status($1,$2)`, [t, st]);
const status = async (t) => (await su(`select status, blocked, status_changed_at from tasks where id=$1`, [t]))[0];
const msDone = async (m) => (await su(`select done from milestones where id=$1`, [m]))[0].done;

// ═════════ The roadmap is not limited to 30 days ═════════
console.log('\n— roadmap length');
const P = await mk('alice', 'StudyMate', 8);
check('R1 a roadmap can run longer than a sprint: 8 weeks, 6 months, up to two years; nonsense lengths are refused', !!P && !!(await mk('erin', 'Six months', 26)) && !!(await mk('erin', 'Two years', 104)) && denied(await as('erin', `insert into projects (owner_id, name, category, tagline, description, roadmap_weeks) values ($1,'Forever','Software','p','d',105)`, [U.erin])) && denied(await as('erin', `insert into projects (owner_id, name, category, tagline, description, roadmap_weeks) values ($1,'Zero','Software','p','d',0)`, [U.erin])));
check('R2 each sprint is still capped at 30 days', denied(await as('alice', `update projects set sprint_ends_on = current_date + 31 where id=$1`, [P])));

// ═════════ Founder-approved milestones ═════════
console.log('\n— milestones');
const M = [await ms(P, 'alice', 'Planning & Design', 0, 1, 2), await ms(P, 'alice', 'Core Development', 1, 3, 4), await ms(P, 'alice', 'Integration & Testing', 2, 5, 6), await ms(P, 'alice', 'Launch', 3, 7, 8)];
check('R3 the founder posts the roadmap they approved: titles, what each step means, which weeks it covers', M.every(Boolean) && (await su(`select count(*)::int c from milestones where project_id=$1 and details is not null and start_week is not null`, [P]))[0].c === 4);
check('R4 the founder can reorder, rename, re-time and remove milestones', await (async () => {
  const a = await as('alice', `update milestones set position = 1 where id=$1 returning id`, [M[0]]), b = await as('alice', `update milestones set position = 0, title = 'Build the core' where id=$1 returning id`, [M[1]]);
  const order = (await su(`select title from milestones where project_id=$1 order by position, title`, [P])).map((r) => r.title);
  await as('alice', `update milestones set position = 0, title = 'Planning & Design' where id=$1`, [M[0]]); await as('alice', `update milestones set position = 1, title = 'Core Development' where id=$1`, [M[1]]);
  const extra = await ms(P, 'alice', 'Extra step', 9, 2, 3); const del = await as('alice', `delete from milestones where id=$1 returning id`, [extra]);
  return a.rows.length === 1 && b.rows.length === 1 && order[0] === 'Build the core' && del.rows.length === 1;
})());
check('R5 week ranges must make sense (start before end, within two years) and the description is short', denied(await as('alice', `update milestones set start_week = 5, end_week = 2 where id=$1`, [M[0]])) && denied(await as('alice', `update milestones set end_week = 200 where id=$1`, [M[0]])) && denied(await as('alice', `update milestones set details = $2 where id=$1`, [M[0], 'x'.repeat(301)])));
await member(P, 'bob'); await member(P, 'carol'); await member(P, 'dave', 0);
check('R6 teammates and outsiders cannot change the roadmap', (await as('bob', `update milestones set title='mine' where id=$1 returning id`, [M[0]])).rows.length === 0 && denied(await as('bob', `insert into milestones (project_id, title) values ($1,'sneaky')`, [P])) && (await as('erin', `delete from milestones where id=$1 returning id`, [M[0]])).rows.length === 0);
check('R7 the founder can give a milestone an owner, only someone on the team', !(await as('alice', `update milestones set assignee_id=$2 where id=$1`, [M[1], U.bob])).err && denied(await as('alice', `update milestones set assignee_id=$2 where id=$1`, [M[1], U.erin])));

// ═════════ Starting Sprint 1 ═════════
console.log('\n— sprint 1');
await su(`update projects set sprint_ends_on = current_date + 30 where id=$1`, [P]);
const s1 = await as('alice', `select start_project_sprint($1)`, [P]);
const p1 = (await su(`select roadmap_started_at, sprint_started_at, sprint_number, sprint_ends_on - current_date d from projects where id=$1`, [P]))[0];
check('R8 starting the roadmap starts Sprint 1 and the roadmap clock together', !s1.err && p1.sprint_number === 1 && +p1.roadmap_started_at === +p1.sprint_started_at && p1.d === 30);
check('R9 the approved milestones are kept (no default roadmap on top) and get real deadlines from their weeks', (await su(`select count(*)::int c from milestones where project_id=$1`, [P]))[0].c === 4 && (await su(`select target_on - current_date n from milestones where id=$1`, [M[3]]))[0].n === 55 && (await su(`select target_on - current_date n from milestones where id=$1`, [M[0]]))[0].n === 13);
check('R10 nobody can forge when the roadmap started or which sprint it is', await (async () => { await as('alice', `update projects set roadmap_started_at = now() - interval '90 days', sprint_number = 7 where id=$1`, [P]); const x = (await su(`select roadmap_started_at, sprint_number from projects where id=$1`, [P]))[0]; return +x.roadmap_started_at === +p1.roadmap_started_at && x.sprint_number === 1; })());

// ═════════ Tasks inside milestones ═════════
console.log('\n— tasks');
const t1 = (await task(P, 'alice', 'Build the dashboard', M[1], 'bob', null)).rows[0].id;
const t2 = (await task(P, 'alice', 'Set up authentication', M[1], 'carol')).rows[0].id;
check('R11 the founder adds tasks to a milestone and assigns them; each starts in To Do and the assignee is told', (await status(t1)).status === 'todo' && (await su(`select 1 from notifications where user_id=$1 and type='task_assigned'`, [U.bob])).length === 1);
check('R12 teammates cannot create, rename or reassign tasks directly; tasks only go to milestones of the same project', await (async () => {
  const other = await mk('erin', 'Other'); const om = await ms(other, 'erin', 'Theirs', 0, 1, 1);
  return denied(await task(P, 'bob', 'My own idea', M[1], 'bob')) && (await as('bob', `update tasks set title='renamed', assignee_id=$2 where id=$1 returning id`, [t1, U.carol])).rows.length === 0 && denied(await task(P, 'alice', 'Wrong project', om));
})());
check('R13 the assignee moves their task: To Do → In Progress → In Review, and the founder is told it is ready for review', !(await move('bob', t1, 'doing')).err && !(await move('bob', t1, 'review')).err && (await status(t1)).status === 'review' && (await su(`select detail from notifications where user_id=$1 and type='task_in_review'`, [U.alice]))[0]?.detail === 'Build the dashboard');
check('R14 the assignee cannot mark their own task Done; a teammate who is not assigned (and not an established reviewer) cannot move it, nor can an outsider', /In Review/.test((await move('bob', t1, 'done')).err ?? '') && denied(await move('dave', t1, 'doing')) && denied(await move('erin', t1, 'done')) && denied(await move('bob', t1, 'finished')));
check('R15 the founder, or an established teammate, approves it (Done) or sends it back; a teammate who joined today cannot', await (async () => {
  const fresh = await move('dave', t1, 'done');
  const back = await move('carol', t1, 'doing'); await move('bob', t1, 'review');
  const ok = await move('carol', t1, 'done');
  return !!fresh.err && !back.err && !ok.err && (await status(t1)).status === 'done';
})());
check('R16 every status change is time-stamped (it is what fills in the weekly check-in)', !!(await status(t1)).status_changed_at && !!(await status(t2)).status_changed_at);
check('R17 blockers: the assignee flags one with a reason (required), the team sees it, and finishing the task clears it', await (async () => {
  const none = await as('carol', `select set_task_blocked($1,true,'')`, [t2]), other = await as('bob', `select set_task_blocked($1,true,'x')`, [t2]);
  const ok = await as('carol', `select set_task_blocked($1,true,'Waiting on API keys')`, [t2]);
  const seen = (await as('bob', `select blocked, blocked_reason from tasks where id=$1`, [t2])).rows[0];
  const pulse = (await as('alice', `select tasks_blocked from project_pulse($1)`, [P])).rows[0].tasks_blocked;
  await move('carol', t2, 'review'); await move('alice', t2, 'done');
  return !!none.err && !!other.err && !ok.err && seen.blocked && seen.blocked_reason === 'Waiting on API keys' && pulse === 1 && (await status(t2)).blocked === false;
})());
check('R18 a milestone is done exactly when all its tasks are, and reopens if one is reopened', await (async () => {
  const doneNow = await msDone(M[1]);
  await move('alice', t2, 'doing'); const reopened = await msDone(M[1]);
  await move('alice', t2, 'done'); const again = await msDone(M[1]);
  return doneNow === true && reopened === false && again === true && (await su(`select 1 from notifications where type='milestone_done' and project_id=$1`, [P])).length >= 1;
})());
check('R19 a milestone with no tasks is still ticked by hand', !(await as('alice', `select set_checklist_item($1,true)`, [M[0]])).err && (await msDone(M[0])) === true);
check('R20 overdue tasks are tracked', await (async () => { await task(P, 'alice', 'Write the test plan', M[2], 'bob', '2020-01-01'); return (await as('alice', `select tasks_overdue from project_pulse($1)`, [P])).rows[0].tasks_overdue === 1; })());

// ═════════ The next sprint ═════════
console.log('\n— sprint 2');
const next = (who, review = 'Sprint 1 finished the core API and the dashboard; testing slipped.', days = 21, focus = 'Testing and the launch page') => as(who, `select start_next_sprint($1,$2,$3,$4)`, [P, review, days, focus]);
check('R21 only the founder starts the next sprint, after writing a review; the length must be 7 to 30 days', denied(await next('bob')) && denied(await next('erin')) && /review/.test((await next('alice', '  ')).err ?? '') && /7 to 30/.test((await next('alice', 'ok', 31)).err ?? '') && /7 to 30/.test((await next('alice', 'ok', 3)).err ?? ''));
await su(`update projects set sprint_started_at = now() - interval '30 days', roadmap_started_at = now() - interval '30 days', sprint_ends_on = current_date where id=$1`, [P]);
const r2 = await next('alice');
const p2 = (await su(`select roadmap_started_at, sprint_started_at, sprint_number, sprint_ends_on - (now() at time zone 'utc')::date d from projects where id=$1`, [P]))[0];
check('R22 Sprint 2 starts today with its own length and number, and the roadmap clock keeps running from the first day', !r2.err && p2.sprint_number === 2 && p2.d === 21 && Date.now() - +p2.sprint_started_at < 60000 && Date.now() - +p2.roadmap_started_at > 29 * 86400000);
check('R23 the review of Sprint 1 is kept: what happened, what to focus on next, and the team is told', await (async () => {
  const r = (await as('bob', `select number, review, next_focus, next_days from sprint_reviews where project_id=$1`, [P])).rows;
  return r.length === 1 && r[0].number === 1 && r[0].review.startsWith('Sprint 1 finished') && r[0].next_focus === 'Testing and the launch page' && r[0].next_days === 21
    && (await su(`select detail from notifications where user_id=$1 and type='sprint_started' and project_id=$2 order by created_at desc limit 1`, [U.bob, P]))[0].detail === 'Sprint 2';
})());
check('R24 sprint reviews are read by the team only and written only by the sprint function', (await as('erin', `select 1 from sprint_reviews`)).rows.length === 0 && denied(await as('alice', `insert into sprint_reviews (project_id, number, started_at, review) values ($1,9,now(),'fake')`, [P])) && (await as('alice', `update sprint_reviews set review='rewritten' where project_id=$1 returning id`, [P])).rows?.length !== 1);
check('R25 a roadmap can go on through more sprints (Sprint 3), each 30 days at most', await (async () => { const r = await next('alice', 'Sprint 2: testing done', 30); const n = (await su(`select sprint_number, sprint_ends_on - (now() at time zone 'utc')::date d from projects where id=$1`, [P]))[0]; return !r.err && n.sprint_number === 3 && n.d === 30; })());

// ═════════ Check-ins and the badge follow the roadmap, not each sprint ═════════
console.log('\n— across sprints');
check('R26 starting a new sprint does not wipe missed check-ins: someone quiet through Sprint 1 is still flagged in Sprint 2', await (async () => {
  const Q = await mk('carol', 'Quiet'); await member(Q, 'erin', 40); await su(`update project_members set joined_at = now() - interval '40 days' where project_id=$1`, [Q]);
  await su(`update projects set sprint_started_at = now() - interval '30 days', roadmap_started_at = now() - interval '30 days', sprint_number = 1, sprint_ends_on = current_date where id=$1`, [Q]);
  await as('carol', `select start_next_sprint($1,'Sprint 1 review',14,null)`, [Q]);
  const s = (await as('carol', `select health, missed_streak from pulse_status($1) where user_id=$2`, [Q, U.erin])).rows[0];
  return s.health === 'flagged' && s.missed_streak >= 2;
})());
check('R27 the badge counts the roadmap\'s first day: shipping three days into Sprint 2 of a long roadmap still qualifies', await (async () => {
  const B = await mk('alice', 'Long one', 12); await member(B, 'bob', 40);
  await su(`update project_members set joined_at = now() - interval '40 days' where project_id=$1`, [B]);
  await su(`update projects set github_url='https://github.com/a/b', sprint_started_at = now() - interval '3 days', roadmap_started_at = now() - interval '33 days', sprint_number = 2, sprint_ends_on = current_date + 20 where id=$1`, [B]);
  for (const [w, back] of [['alice', 1], ['alice', 2], ['bob', 1], ['bob', 2]]) await su(`insert into pulse_checkins (project_id, user_id, cycle_start, status, proof_url, summary, evidence_type, my_part, review_status) values ($1,$2,$3,'completed',$4,'did it','other','mine','acknowledged')`, [B, U[w], (await cycle(back)).toISOString(), `https://x.example.com/${w}${back}`]);
  return (await as('alice', `select badge_eligible from ship_preview($1) where user_id=$2`, [B, U.bob])).rows[0].badge_eligible === true;
})());

done();
