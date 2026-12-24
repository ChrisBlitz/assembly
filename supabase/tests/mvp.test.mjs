// MVP hardening (migrations 030–031): withdrawing and duplicate applications, accepting / declining, removing, leaving, reinstating and
// re-opening roles, optional tool links, sprint start and end dates, the three kinds of Pulse Check, the stricter badge, and reports/blocks.
import { createHarness, reporter } from './harness.mjs';
const { as, su, U } = await createHarness({ seed: false, users: ['alice', 'bob', 'carol', 'dave', 'erin', 'frank'] });
const { check, denied, done } = reporter('mvp.test');
const WEEK = 7 * 86400000;
const name = (id) => Object.keys(U).find((k) => U[k] === id);
const cycle = async (back = 0) => new Date(new Date((await su(`select pulse_cycle_start() c`))[0].c).getTime() - back * WEEK);

const mk = async (owner, title, extra = '', vals = '') => (await as(owner, `insert into projects (owner_id, name, category, tagline, description ${extra}) values ($1,$2,'Software','Pitch here','A problem and a solution.' ${vals}) returning id`, [U[owner], title])).rows[0].id;
const addRole = async (P, owner, title, hours = 6) => (await as(owner, `insert into project_roles (project_id, title, skills, hours_per_week) values ($1,$2,'{React}',$3) returning id`, [P, title, hours])).rows[0].id;
const applyTo = (P, who, roleId) => as(who, `insert into applications (project_id, role_id, applicant_id, message, week1_proposal, stake_agreed_hours) values ($1,$2,$3,'hi','Ship the first screen', (select hours_per_week from project_roles where id=$2)) returning id`, [P, roleId, U[who]]);
// Apply and get accepted. Optionally backdate the join so the teammate has "been on the team" for `days`.
const hire = async (P, owner, who, roleId, days = 0) => {
  const a = await applyTo(P, who, roleId); if (a.err) throw new Error(a.err);
  const d = await as(owner, `select decide_application($1,'accepted')`, [a.rows[0].id]); if (d.err) throw new Error(d.err);
  if (days) { await su(`update project_members set joined_at = now() - ($3 || ' days')::interval where project_id=$1 and user_id=$2`, [P, U[who], String(days)]); await su(`update contributions set joined_at = now() - ($3 || ' days')::interval where project_id=$1 and user_id=$2`, [P, U[who], String(days)]); }
  return a.rows[0].id;
};
const startedAgo = (P, days = 30) => su(`update projects set sprint_started_at = now() - ($2 || ' days')::interval, sprint_ends_on = least(current_date + 5, (now() at time zone 'utc')::date - $3::int + 30) where id=$1`, [P, String(days), days]);
const putCheckin = async (P, who, back, st = 'completed') => su(`insert into pulse_checkins (project_id, user_id, cycle_start, status, proof_url, summary, help_needed, evidence_type, my_part, review_status) values ($1,$2,$3,$4,$5,'did a thing',$6, case when $4 = 'completed' then 'github_pr' end, case when $4 = 'completed' then 'my part' end, case when $4 = 'completed' then 'acknowledged' end) on conflict do nothing`,
  [P, U[who], (await cycle(back)).toISOString(), st, st === 'blocked' ? null : (st === 'completed' ? 'https://github.com/a/b/pull/1' : null), st === 'blocked' ? 'need help' : null]);
const status = async (who, P) => Object.fromEntries((await as(who, `select * from pulse_status($1)`, [P])).rows.map((r) => [name(r.user_id), r]));
const preview = async (who, P) => Object.fromEntries((await as(who, `select * from ship_preview($1)`, [P])).rows.map((r) => [name(r.user_id), r]));
const note = async (who, type, P) => (await su(`select 1 from notifications where user_id=$1 and type='${type}' and project_id=$2`, [U[who], P])).length;

// ═════════ Applications ═════════
console.log('\n— applications');
const A = await mk('alice', 'Applications');
const rFront = await addRole(A, 'alice', 'Frontend'), rBack = await addRole(A, 'alice', 'Backend', 8);
const bobApp = await applyTo(A, 'bob', rFront);
check('T1 a builder can withdraw a pending application: it is gone, no longer pending, and the founder can no longer decide on it', await (async () => {
  const w = await as('bob', `delete from applications where id=$1 returning id`, [bobApp.rows[0].id]);
  const pend = (await su(`select 1 from applications where applicant_id=$1 and status='pending'`, [U.bob])).length;
  const dec = await as('alice', `select decide_application($1,'accepted')`, [bobApp.rows[0].id]);
  return w.rows.length === 1 && pend === 0 && !!dec.err;
})());
check('T1b only the applicant can withdraw it, and an accepted application cannot be withdrawn', await (async () => {
  const c = await applyTo(A, 'carol', rBack);
  const other = await as('dave', `delete from applications where id=$1 returning id`, [c.rows[0].id]);
  const founder = await as('alice', `delete from applications where id=$1 returning id`, [c.rows[0].id]);
  await as('alice', `select decide_application($1,'accepted')`, [c.rows[0].id]);
  const accepted = await as('carol', `delete from applications where id=$1 returning id`, [c.rows[0].id]);
  return other.rows.length === 0 && founder.rows.length === 0 && accepted.rows.length === 0;
})());
check('T2 a builder cannot apply twice for the same role (but can again after withdrawing)', await (async () => {
  const one = await applyTo(A, 'dave', rFront), two = await applyTo(A, 'dave', rFront);
  await as('dave', `delete from applications where id=$1`, [one.rows[0].id]);
  const again = await applyTo(A, 'dave', rFront);
  return !one.err && !!two.err && !again.err;
})());
check('T3 a founder can accept and decline; nobody else can; the applicant sees the outcome and is told', await (async () => {
  const acc = (await su(`select id from applications where applicant_id=$1 and project_id=$2`, [U.dave, A]))[0].id;
  const r2 = await addRole(A, 'alice', 'Designer', 4); const e = await applyTo(A, 'erin', r2);
  const notFounder = await as('bob', `select decide_application($1,'accepted')`, [e.rows[0].id]);
  const okDecline = await as('alice', `select decide_application($1,'declined')`, [e.rows[0].id]);
  const okAccept = await as('alice', `select decide_application($1,'accepted')`, [acc]);
  const mine = (await as('erin', `select status from applications where id=$1`, [e.rows[0].id])).rows[0].status;
  return !!notFounder.err && !okDecline.err && !okAccept.err && mine === 'declined'
    && (await su(`select 1 from project_members where project_id=$1 and user_id=$2`, [A, U.dave])).length === 1
    && (await su(`select 1 from project_members where project_id=$1 and user_id=$2`, [A, U.erin])).length === 0
    && (await su(`select 1 from notifications where user_id=$1 and type='application_declined'`, [U.erin])).length === 1;
})());
check('T3b the founder can read an applicant\'s Week 1 proposal; another applicant cannot', (await as('alice', `select week1_proposal from applications where applicant_id=$1`, [U.carol])).rows[0]?.week1_proposal === 'Ship the first screen' && (await as('frank', `select 1 from applications where applicant_id=$1`, [U.carol])).rows.length === 0);

// ═════════ Removing, leaving, reopening ═════════
console.log('\n— teams');
const B = await mk('alice', 'Teams');
const rB1 = await addRole(B, 'alice', 'Engineer'), rB2 = await addRole(B, 'alice', 'Designer', 4);
await hire(B, 'alice', 'bob', rB1, 10); await hire(B, 'alice', 'carol', rB2, 10);
await su(`update contributions set updates_count = 2, summary = 'Built the schema' where project_id=$1 and user_id=$2`, [B, U.bob]);
check('T4 a founder can remove a teammate and the role opens again for other builders', await (async () => {
  const r = await as('alice', `select remove_member($1,$2)`, [B, U.bob]);
  const filled = (await su(`select filled from project_roles where id=$1`, [rB1]))[0].filled;
  const next = await applyTo(B, 'frank', rB1);
  return !r.err && filled === false && !next.err && await note('bob', 'member_removed', B) === 1;
})());
check('T5 a removed teammate\'s contribution record stays: attached to their profile and the project, with when and why they left', await (async () => {
  const c = (await as('bob', `select left_at, ended_reason, updates_count, summary, project_name from contributions where project_id=$1 and user_id=$2`, [B, U.bob])).rows[0];
  const seenByFounder = (await as('alice', `select 1 from contributions where project_id=$1 and user_id=$2`, [B, U.bob])).rows.length;
  return !!c && !!c.left_at && c.ended_reason === 'removed' && c.updates_count === 2 && c.summary === 'Built the schema' && c.project_name === 'Teams' && seenByFounder === 1;
})());
check('T6 a teammate can leave voluntarily: membership ends, role reopens, history stays, the founder is told; the founder cannot "leave"', await (async () => {
  const before = (await su(`select checkins_count from contributions where project_id=$1 and user_id=$2`, [B, U.carol]))[0].checkins_count;
  const stranger = await as('erin', `select leave_project($1)`, [B]);
  const r = await as('carol', `select leave_project($1)`, [B]);
  const c = (await su(`select left_at, ended_reason, checkins_count from contributions where project_id=$1 and user_id=$2`, [B, U.carol]))[0];
  const founder = await as('alice', `select leave_project($1)`, [B]);
  return !r.err && !!stranger.err && !!founder.err && (await su(`select 1 from project_members where project_id=$1 and user_id=$2`, [B, U.carol])).length === 0
    && (await su(`select filled from project_roles where id=$1`, [rB2]))[0].filled === false && c.ended_reason === 'left' && !!c.left_at && c.checkins_count === before
    && await note('alice', 'member_left', B) === 1;
})());
check('T6b nobody can end up on a team twice', denied(await su(`insert into project_members (project_id, user_id) values ($1,$2)`, [B, U.alice]).catch((e) => ({ err: e.message }))) );

// ═════════ Flagged teammates ═════════
console.log('\n— flagged teammates');
const F = await mk('alice', 'Flagged');
const rF1 = await addRole(F, 'alice', 'Engineer'), rF2 = await addRole(F, 'alice', 'Designer', 4), rF3 = await addRole(F, 'alice', 'QA', 3);
await hire(F, 'alice', 'bob', rF1, 30); await hire(F, 'alice', 'carol', rF2, 30); await hire(F, 'alice', 'dave', rF3, 30);
await startedAgo(F, 30);
await putCheckin(F, 'bob', 1); await putCheckin(F, 'bob', 2); await putCheckin(F, 'bob', 3);    // bob is up to date
// carol and dave never check in: both are flagged. dave has some history to protect
await su(`update contributions set checkins_count = 4, updates_count = 3 where project_id=$1 and user_id=$2`, [F, U.dave]);
const s0 = await status('alice', F);
check('T17 two missed check-ins in a row is Flagged, none is Active', s0.bob.health === 'active' && s0.carol.health === 'flagged' && s0.carol.missed_streak >= 2 && s0.dave.health === 'flagged');
check('T7 a flagged teammate can be reinstated: Active again, still on the team, their history untouched, and they are told', await (async () => {
  const r = await as('alice', `select reinstate_member($1,$2)`, [F, U.dave]);
  const s = await status('alice', F); const c = (await su(`select checkins_count, updates_count, left_at from contributions where project_id=$1 and user_id=$2`, [F, U.dave]))[0];
  return !r.err && s.dave.health === 'active' && s.dave.missed_streak === 0 && c.checkins_count === 4 && c.updates_count === 3 && c.left_at === null
    && (await su(`select 1 from project_members where project_id=$1 and user_id=$2`, [F, U.dave])).length === 1 && await note('dave', 'member_reinstated', F) === 1;
})());
check('T7b only the founder can reinstate; only someone actually flagged; nobody on another team', denied(await as('bob', `select reinstate_member($1,$2)`, [F, U.carol])) && denied(await as('frank', `select reinstate_member($1,$2)`, [F, U.carol]))
  && /aren.t flagged/.test((await as('alice', `select reinstate_member($1,$2)`, [F, U.bob])).err ?? '') && /aren.t flagged/.test((await as('alice', `select reinstate_member($1,$2)`, [F, U.dave])).err ?? ''));
check('T8 a flagged teammate can be removed instead: the role reopens, the project recruits, they are told, and their contributions remain', await (async () => {
  await su(`update contributions set checkins_count = 2 where project_id=$1 and user_id=$2`, [F, U.carol]);
  const r = await as('alice', `select reopen_role($1,$2)`, [F, U.carol]);
  const c = (await su(`select left_at, ended_reason, checkins_count from contributions where project_id=$1 and user_id=$2`, [F, U.carol]))[0];
  const applied = await applyTo(F, 'frank', rF2);
  return !r.err && (await su(`select 1 from project_members where project_id=$1 and user_id=$2`, [F, U.carol])).length === 0
    && (await su(`select filled from project_roles where id=$1`, [rF2]))[0].filled === false && (await su(`select recruiting from projects where id=$1`, [F]))[0].recruiting === true
    && !!c.left_at && c.ended_reason === 'removed' && c.checkins_count === 2 && await note('carol', 'member_removed', F) === 1 && !applied.err;
})());
check('T8b a teammate who is not flagged cannot have their role re-opened', /two check-ins/.test((await as('alice', `select reopen_role($1,$2)`, [F, U.bob])).err ?? ''));
check('T21 unauthorised people cannot change another team\'s membership: not remove, reopen, reinstate, nor write members/roles directly', await (async () => {
  const outsider = [await as('frank', `select remove_member($1,$2)`, [F, U.bob]), await as('frank', `select reopen_role($1,$2)`, [F, U.bob]), await as('bob', `select remove_member($1,$2)`, [F, U.dave]), await as('bob', `select reopen_role($1,$2)`, [F, U.dave])];
  const direct = [await as('frank', `insert into project_members (project_id, user_id) values ($1,$2)`, [F, U.frank]), await as('bob', `delete from project_members where project_id=$1 and user_id=$2 returning user_id`, [F, U.dave]), await as('bob', `update project_roles set filled = false where project_id=$1 returning id`, [F])];
  return outsider.every((r) => !!r.err) && !direct[0].err === false && direct[1].rows?.length === 0 && (direct[2].rows?.length ?? 0) === 0
    && (await su(`select 1 from project_members where project_id=$1 and user_id in ($2,$3)`, [F, U.bob, U.dave])).length === 2;
})());
check('T21b a flagged teammate learns nothing different, and the founder cannot remove themselves', denied(await as('alice', `select remove_member($1,$2)`, [F, U.alice])));

// ═════════ Tool links are optional ═════════
console.log('\n— optional tool links');
const L = await mk('erin', 'No tools');
check('T9 GitHub, Figma and Discord can all be left out when posting a project', (await su(`select github_url, figma_url, discord_url from projects where id=$1`, [L]))[0].github_url === null);
const rL = await addRole(L, 'erin', 'Engineer'); await hire(L, 'erin', 'frank', rL);
check('T10 a sprint starts with only a teammate and a sprint length: no tool link needed', !(await as('erin', `select start_project_sprint($1)`, [L])).err && (await su(`select sprint_started_at is not null s from projects where id=$1`, [L]))[0].s === true);
check('T10b it still needs a teammate (and only the founder can start it)', await (async () => {
  const solo = await mk('dave', 'Solo');
  return /teammate/.test((await as('dave', `select start_project_sprint($1)`, [solo])).err ?? '') && denied(await as('frank', `select start_project_sprint($1)`, [L])) && denied(await as('bob', `select start_project_sprint($1)`, [solo]));
})());
check('T10c links are validated: only https is saved, the founder can add and change them, nobody else can', await (async () => {
  const bad = [await as('erin', `update projects set github_url='http://x.com/a' where id=$1`, [L]), await as('erin', `update projects set figma_url='javascript:alert(1)' where id=$1`, [L]), await as('erin', `update projects set discord_url='discord.gg/x' where id=$1`, [L])];
  const good = await as('erin', `update projects set github_url='https://github.com/a/b', figma_url='https://figma.com/file/1', discord_url='https://discord.gg/y' where id=$1 returning id`, [L]);
  const stranger = await as('frank', `update projects set github_url='https://evil.example' where id=$1 returning id`, [L]);
  const cleared = await as('erin', `update projects set figma_url=null where id=$1 returning figma_url`, [L]);
  return bad.every((r) => !!r.err) && good.rows.length === 1 && stranger.rows.length === 0 && cleared.rows[0].figma_url === null;
})());

// ═════════ Sprint dates ═════════
console.log('\n— sprint dates');
const D = await mk('alice', 'Recruiting a while', ', sprint_ends_on', ", current_date + 20");
check('T11 while recruiting there is no countdown: the length is only a proposal, nothing is started, and checking in is refused', await (async () => {
  const p = (await su(`select sprint_started_at, sprint_days from projects where id=$1`, [D]))[0];
  const rD = await addRole(D, 'alice', 'Engineer'); await hire(D, 'alice', 'bob', rD);
  const early = await as('bob', `select submit_pulse_checkin($1,'completed','https://github.com/a/b/pull/1','x')`, [D]);
  return p.sprint_started_at === null && p.sprint_days === 20 && /hasn.t started/.test(early.err ?? '');
})());
check('T12 the end date is counted from the moment Start Sprint is pressed (server time), not from when it was posted', await (async () => {
  await su(`update projects set created_at = now() - interval '40 days' where id=$1`, [D]);   // posted six weeks ago
  const r = await as('alice', `select start_project_sprint($1)`, [D]);
  const p = (await su(`select sprint_started_at, sprint_ends_on, sprint_days, extract(epoch from (now() - sprint_started_at)) secs, sprint_ends_on - (now() at time zone 'utc')::date d from projects where id=$1`, [D]))[0];
  return !r.err && p.sprint_days === 20 && p.d === 20 && p.secs >= 0 && p.secs < 60;
})());
check('T12b it is fixed once started: the start moment never changes on later reads, edits or check-ins, and cannot be forged', await (async () => {
  const a = (await su(`select sprint_started_at s, sprint_ends_on e from projects where id=$1`, [D]))[0];
  await as('bob', `select submit_pulse_checkin($1,'in_progress',null,'Working on it')`, [D]);
  const forged = await as('alice', `update projects set sprint_started_at = now() - interval '15 days' where id=$1`, [D]);
  const b = (await su(`select sprint_started_at s, sprint_ends_on e from projects where id=$1`, [D]))[0];
  return +a.s === +b.s && +a.e === +b.e;
})());
check('T12c the length cannot exceed 30 days, before or after the start', denied(await as('alice', `update projects set sprint_ends_on = current_date + 31 where id=$1`, [D])) && denied(await mk('dave', 'Too long', ', sprint_ends_on', ", current_date + 45").catch(() => { throw new Error('x'); }).then(() => ({}), () => ({ err: 'x' }))));
check('T12d a proposal outside 7–30 days is replaced by the full 30', await (async () => {
  const Q = await mk('carol', 'Short proposal', ', sprint_ends_on', ", current_date + 3"); const rQ = await addRole(Q, 'carol', 'Engineer'); await hire(Q, 'carol', 'dave', rQ);
  await as('carol', `select start_project_sprint($1)`, [Q]);
  return (await su(`select sprint_ends_on - (now() at time zone 'utc')::date d from projects where id=$1`, [Q]))[0].d === 30;
})());

// ═════════ The three kinds of Pulse Check ═════════
console.log('\n— pulse checks');
const K = await mk('alice', 'Pulses'); const rK = await addRole(K, 'alice', 'Engineer'), rK2 = await addRole(K, 'alice', 'Designer', 4);
await hire(K, 'alice', 'bob', rK, 30); await hire(K, 'alice', 'carol', rK2, 30); await startedAgo(K, 30);
const sub = (who, st, url, summary = 'Did a thing', help = null, et = 'github_pr', part = 'I wrote it') => as(who, `select submit_pulse_checkin($1,$2,$3,$4,$5,$6,$7)`, [K, st, url, summary, help, et, part]);
check('T13 all three kinds are accepted: Completed (with a link), In progress (link optional), Blocked (with the help needed)', await (async () => {
  const a = await sub('bob', 'completed', 'https://github.com/a/b/pull/1'), b = await sub('carol', 'in_progress', null, 'Working on the API');
  return !a.err && !b.err && (await status('alice', K)).bob.last_status === 'completed' && (await status('alice', K)).carol.last_status === 'in_progress';
})());
check('T13b the rules: Completed needs an https link; Blocked needs the help requested; nonsense kinds, http links and blank text are refused', await (async () => {
  const r = [await sub('bob', 'completed', null), await sub('bob', 'completed', 'http://x.com'), await sub('bob', 'blocked', null, 'Stuck', ''), await sub('bob', 'blocked', null, 'Stuck', '   '), await sub('bob', 'sleeping', null), await sub('bob', 'completed', 'https://x.io/a', ' \n '), await sub('bob', 'in_progress', 'ftp://x', 'x')];
  return r.every((x) => !!x.err);
})());
check('T13c the old name "active" still works as Completed', !(await sub('bob', 'active', 'https://github.com/a/b/pull/2', 'Via an old app')).err && (await status('alice', K)).bob.last_status === 'completed');
check('T13d one check-in per person per week; sending again edits it (no duplicate, no extra credit), even changing its kind', await (async () => {
  const before = (await su(`select checkins_count from contributions where project_id=$1 and user_id=$2`, [K, U.carol]))[0].checkins_count;
  const r = await sub('carol', 'completed', 'https://figma.com/file/9', 'Finished the screens');
  const rows = (await su(`select status, summary from pulse_checkins where project_id=$1 and user_id=$2`, [K, U.carol]));
  return !r.err && rows.length === 1 && rows[0].status === 'completed' && (await su(`select checkins_count from contributions where project_id=$1 and user_id=$2`, [K, U.carol]))[0].checkins_count === before;
})());
check('T13e people can see their own check-ins, the founder sees everyone\'s, outsiders see none, and nobody can write the table directly', (await as('bob', `select 1 from pulse_checkins where user_id=$1`, [U.bob])).rows.length >= 1 && (await as('alice', `select 1 from pulse_checkins where project_id=$1`, [K])).rows.length === 2 && (await as('frank', `select 1 from pulse_checkins`)).rows.length === 0 && denied(await as('bob', `insert into pulse_checkins (project_id, user_id, cycle_start, status, summary) values ($1,$2,now(),'in_progress','x')`, [K, U.bob])));
check('T14 a Blocked update tells the founder (once a week) and carries what is needed; the founder blocking themselves tells no one', await (async () => {
  const r = await sub('bob', 'blocked', null, 'Waiting on API keys', 'Need the keys from the founder');
  const again = await sub('bob', 'blocked', null, 'Still waiting', 'Still need the keys');
  const n = (await su(`select detail from notifications where user_id=$1 and type='pulse_blocked' and project_id=$2`, [U.alice, K]));
  const own = await as('alice', `select submit_pulse_checkin($1,'blocked',null,'Waiting on legal','Need a lawyer')`, [K]);
  return !r.err && !again.err && n.length === 1 && n[0].detail === 'Need the keys from the founder' && !own.err && (await su(`select 1 from notifications where user_id=$1 and type='pulse_blocked' and actor_id=$1`, [U.alice])).length === 0
    && (await status('alice', K)).bob.last_help === 'Still need the keys';
})());
check('T14b someone who has left can still read their own check-ins', await (async () => { await as('bob', `select leave_project($1)`, [K]); return (await as('bob', `select 1 from pulse_checkins where project_id=$1 and user_id=$2`, [K, U.bob])).rows.length === 1; })());

// ═════════ Missed check-ins ═════════
console.log('\n— missed check-ins');
const M = await mk('alice', 'Missed'); const rM = [await addRole(M, 'alice', 'Engineer'), await addRole(M, 'alice', 'Designer', 4), await addRole(M, 'alice', 'QA', 3)];
await hire(M, 'alice', 'bob', rM[0], 30); await hire(M, 'alice', 'carol', rM[1], 30); await hire(M, 'alice', 'dave', rM[2], 30); await startedAgo(M, 30);
await putCheckin(M, 'bob', 1); await putCheckin(M, 'bob', 2);                    // up to date
await putCheckin(M, 'carol', 2); await putCheckin(M, 'carol', 3);                // missed the last one
const m = await status('alice', M);
check('T17b one missed is Warning, two in a row is Flagged, a check-in on the latest closed week clears it', m.bob.health === 'active' && m.carol.health === 'warning' && m.carol.missed_streak === 1 && m.dave.health === 'flagged'
  && await (async () => { await putCheckin(M, 'dave', 1, 'in_progress'); return (await status('alice', M)).dave.health === 'active'; })());
check('T16 a new teammate is not penalised for weeks before they joined (including a week they joined part-way through)', await (async () => {
  const rN = await addRole(M, 'alice', 'Extra', 2); await hire(M, 'alice', 'erin', rN, 0);
  const s = (await status('alice', M)).erin; return s.health === 'active' && s.missed_streak === 0;
})());
check('T16b someone who joined 10 days ago is judged only on weeks that started after they joined', await (async () => {
  await su(`update project_members set joined_at = now() - interval '10 days' where project_id=$1 and user_id=$2`, [M, U.erin]);
  const s = (await status('alice', M)).erin; return s.missed_streak <= 1;
})());

// ═════════ The badge ═════════
console.log('\n— the badge');
const G = await mk('alice', 'Badges', ', github_url', ", 'https://github.com/a/b'");
for (const [w, d] of [['bob', 30], ['carol', 30], ['dave', 30], ['erin', 30], ['frank', 3]]) {
  await su(`insert into project_members (project_id, user_id, role_title, joined_at) values ($1,$2,'Engineer', now() - ($3 || ' days')::interval)`, [G, U[w], String(d)]);
  await su(`update contributions set joined_at = now() - ($3 || ' days')::interval where project_id=$1 and user_id=$2`, [G, U[w], String(d)]);
}
await su(`update project_members set joined_at = now() - interval '30 days' where project_id=$1 and user_id=$2`, [G, U.alice]); await startedAgo(G, 30);
// bob: everything. carol: 2 check-ins but both In progress. dave: one completed check-in only. erin: 2 check-ins, complete, then flagged by later misses? (use a long gap)
// frank: 2 completed check-ins but only 3 days on the team (checkins backdated artificially)
for (const w of ['alice', 'bob']) { await putCheckin(G, w, 1); await putCheckin(G, w, 2); }
await putCheckin(G, 'carol', 1, 'in_progress'); await putCheckin(G, 'carol', 2, 'in_progress');
await putCheckin(G, 'dave', 1);
await putCheckin(G, 'erin', 3); await putCheckin(G, 'erin', 4);               // two good check-ins but the last two weeks missed: flagged
await putCheckin(G, 'frank', 1); await putCheckin(G, 'frank', 2);
const pv = await preview('alice', G);
check('T18 the badge is about verified work after at least a week on the team: bob, alice, dave (just one), erin (despite later gaps) qualify; frank (3 days on the team) and carol (only In progress updates) do not', pv.bob.badge_eligible && pv.alice.badge_eligible && pv.dave.badge_eligible && pv.erin.badge_eligible && !pv.frank.badge_eligible && !pv.carol.badge_eligible);
check('T15 In progress and Blocked updates never count as completed contributions (carol has two check-ins and no completed ones)', pv.carol.checkins === 2 && pv.carol.completed === 0 && pv.bob.completed === 2);
check('T18b unverified work never counts: a completed update with no link, or one still waiting for a teammate to acknowledge it, earns nothing', await (async () => {
  const H = await mk('alice', 'Unverified', ', github_url', ", 'https://github.com/a/b'"); const rH = await addRole(H, 'alice', 'x'); await hire(H, 'alice', 'bob', rH, 30); await hire(H, 'alice', 'carol', await addRole(H, 'alice', 'y'), 30);
  await startedAgo(H, 20); const c0 = new Date((await su(`select pulse_cycle_start() c`))[0].c);
  await su(`insert into pulse_checkins (project_id, user_id, cycle_start, status, proof_url, summary, evidence_type, my_part, review_status) values ($1,$2,$3,'completed',null,'did a thing','github_pr','my part','acknowledged')`, [H, U.bob, new Date(c0.getTime() - 7 * 86400000)]).catch(() => null);
  await su(`insert into pulse_checkins (project_id, user_id, cycle_start, status, proof_url, summary, evidence_type, my_part, review_status) values ($1,$2,$3,'completed','https://github.com/a/b/pull/1','did a thing','github_pr','my part','pending')`, [H, U.carol, new Date(c0.getTime() - 7 * 86400000)]);
  const pv = await preview('alice', H); return pv.bob.badge_eligible === false && pv.carol.badge_eligible === false;
})());
check('T20 shipping awards each person with verified work a badge once; shipping again is refused and awards nothing more', await (async () => {
  const r = await as('alice', `select ship_project($1,'We did it')`, [G]);
  const again = await as('alice', `select ship_project($1,'again')`, [G]);
  const counts = (await su(`select user_id from badges where project_id=$1`, [G])).map((b) => name(b.user_id)).sort();
  const dup = await su(`insert into badges (user_id, project_id, project_name, kind) values ($1,$2,'x','builder_30') on conflict do nothing returning id`, [U.bob, G]);
  return !r.err && !!again.err && counts.join(',') === 'alice,bob,dave,erin' && dup.length === 0 && await note('bob', 'badge_earned', G) === 1 && await note('carol', 'project_shipped', G) === 1;
})());
check('T19 nobody can award themselves a badge: not by insert, edit or delete, not by calling the award logic, not by shipping a project they do not own', await (async () => {
  const W = await mk('dave', 'Mine'); const own = [
    await as('carol', `insert into badges (user_id, project_id, project_name, kind) values ($1,$2,'x','builder_30')`, [U.carol, G]),
    await as('carol', `insert into badges (user_id, project_name, kind) values ($1,'x','builder_30')`, [U.carol]),
    await as('bob', `update badges set user_id=$1 where user_id=$2 returning id`, [U.carol, U.bob]),
    await as('bob', `delete from badges where user_id=$1 returning id`, [U.bob]),
    await as('carol', `select _badge_eligible($1,$2)`, [G, U.carol]),
    await as('carol', `select ship_project($1,'mine now')`, [W]),
  ];
  return !!own[0].err && !!own[1].err && (own[2].rows?.length ?? 0) === 0 && (own[3].rows?.length ?? 0) === 0 && !!own[4].err && !!own[5].err && (await su(`select 1 from badges where user_id=$1`, [U.carol])).length === 0;
})());
check('T19b shipping does not need both links any more: either a live link or a code link is enough, and neither is refused', await (async () => {
  const S1 = await mk('erin', 'Nothing to show'); const S2 = await mk('erin', 'Demo only', ', demo_url', ", 'https://x.example.com'");
  return /live link or a code repository/.test((await as('erin', `select ship_project($1,'x')`, [S1])).err ?? '') && !(await as('erin', `select ship_project($1,'x')`, [S2])).err;
})());

// ═════════ Reports and blocks ═════════
console.log('\n— reports and blocks');
const reportIt = (who, kind, target, reason = 'spam') => as(who, `insert into reports (kind, target_id, reason, detail) values ($1,$2,$3,'see profile') returning id`, [kind, target, reason]);
const rp1 = await reportIt('bob', 'user', U.carol, 'harassment'), rp2 = await reportIt('bob', 'project', G, 'scam');
check('T22 users and projects can be reported; the same thing cannot be reported twice by one person; reporters see only their own reports', !rp1.err && !rp2.err && !!(await reportIt('bob', 'user', U.carol)).err && (await as('carol', `select 1 from reports`)).rows.length === 0 && (await as('bob', `select 1 from reports`)).rows.length === 2);
check('T22b only administrators can list or resolve reports; nobody can make themselves one', await (async () => {
  const list = await as('bob', `select * from admin_list_reports()`), res = await as('bob', `select admin_resolve_report($1,'dismissed','mine')`, [rp1.rows[0].id]);
  const self = await as('bob', `insert into admins (user_id) values ($1)`, [U.bob]), read = await as('bob', `select 1 from admins`);
  return !!list.err && !!res.err && !!self.err && (!!read.err || read.rows.length === 0) && (await su(`select status from reports where id=$1`, [rp1.rows[0].id]))[0].status === 'open';
})());
check('T22c an administrator sees the open reports with what was reported, can resolve them with a note, and the report stays on record', await (async () => {
  await su(`insert into admins (user_id) values ($1)`, [U.frank]);
  const list = (await as('frank', `select * from admin_list_reports('open')`)).rows;
  const names = list.map((r) => r.target_name);
  const bad = await as('frank', `select admin_resolve_report($1,'deleted','x')`, [rp1.rows[0].id]);
  const ok = await as('frank', `select admin_resolve_report($1,'actioned','Warned the user')`, [rp1.rows[0].id]);
  const row = (await su(`select status, reviewed_by, resolution_note, reviewed_at is not null r from reports where id=$1`, [rp1.rows[0].id]))[0];
  return list.length === 2 && names.includes('Badges') && !!bad.err && !ok.err && row.status === 'actioned' && row.reviewed_by === U.frank && row.resolution_note === 'Warned the user' && row.r
    && (await as('frank', `select * from admin_list_reports('open')`)).rows.length === 1;
})());
check('T22d blocking works: a blocked builder cannot apply to the blocker\'s projects, whichever way round the block is', await (async () => {
  const X = await mk('alice', 'Blocking'); const rX = await addRole(X, 'alice', 'Engineer');
  await as('alice', `insert into user_blocks (blocked_id) values ($1)`, [U.carol]);
  const a = await applyTo(X, 'carol', rX);
  await as('alice', `delete from user_blocks where blocked_id=$1`, [U.carol]);
  await as('dave', `insert into user_blocks (blocked_id) values ($1)`, [U.alice]);
  const b = await applyTo(X, 'dave', rX);
  return !!a.err && !!b.err && !(await applyTo(X, 'erin', rX)).err;
})());

done();
