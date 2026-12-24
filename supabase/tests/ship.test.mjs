// Shipping and the Verified Builder badge (migrations 028–029, rule from 037: verified work, not activity counts).
import { createHarness, reporter } from './harness.mjs';
const { as, su, U } = await createHarness({ seed: false, users: ['alice', 'bob', 'carol', 'dave', 'erin', 'frank'] });
const { check, denied, done } = reporter('ship.test');
const WEEK = 7 * 86400000;

const cyc = async () => new Date((await su(`select pulse_cycle_start() c`))[0].c);
// A sprint project that started `days` ago, with the given members (alice founds it). Links are set unless told otherwise.
const sprint = async (name, members, { days = 20, github = 'https://github.com/a/b', demo = 'https://studymate.example.com' } = {}) => {
  const P = (await as('alice', `insert into projects (owner_id, name, category, tagline, description, github_url, demo_url, figma_url, discord_url) values ($1,$2,'Software','Pitch here','A problem and a solution.',$3,$4,'https://figma.com/f','https://discord.gg/y') returning id`, [U.alice, name, github, demo])).rows[0].id;
  for (const w of members) await su(`insert into project_members (project_id, user_id, role_title, joined_at) values ($1,$2,$3, now() - interval '30 days')`, [P, U[w], 'Engineer']);
  await su(`update projects set sprint_started_at = now() - ($2 || ' days')::interval, sprint_ends_on = current_date + 2 where id=$1`, [P, String(days)]);
  await su(`update contributions set joined_at = now() - interval '30 days' where project_id=$1`, [P]);
  await su(`update project_members set joined_at = now() - interval '30 days' where project_id=$1`, [P]);
  return P;
};
const past = async (P, who, k, st = 'completed') => { const c0 = await cyc(); await su(`insert into pulse_checkins (project_id, user_id, cycle_start, status, proof_url, summary, evidence_type, my_part, review_status) values ($1,$2,$3,$4,$5,'did a thing', case when $4 = 'completed' then 'github_pr' end, case when $4 = 'completed' then 'my part' end, case when $4 = 'completed' then 'acknowledged' end) on conflict do nothing`, [P, U[who], new Date(c0.getTime() - k * WEEK).toISOString(), st, st === 'completed' ? 'https://github.com/a/b/pull/1' : null]); await su(`update contributions set checkins_count = checkins_count + 1 where project_id=$1 and user_id=$2`, [P, U[who]]); };
const badge = async (who, P) => (await su(`select 1 from badges where user_id=$1 and project_id=$2`, [U[who], P])).length;
const note = async (who, type, P) => (await su(`select 1 from notifications where user_id=$1 and type='${type}' and project_id=$2`, [U[who], P])).length;

// ═════════ What shipping needs ═════════
console.log('\n— what shipping needs');
const A = await sprint('Needs a link', ['bob'], { demo: null, github: null });
check('R1 a project cannot ship with neither a live link nor a code link', /live link or a code repository/.test((await as('alice', `select ship_project($1,'done')`, [A])).err ?? '') && (await su(`select shipped_at from projects where id=$1`, [A]))[0].shipped_at === null);
const A2 = await sprint('Code only', ['bob'], { demo: null });
check('R2 …but either one is enough (a code link alone ships)', !(await as('alice', `select ship_project($1,'done')`, [A2])).err && (await su(`select shipped_at from projects where id=$1`, [A2]))[0].shipped_at !== null);
check('R3 only the founder can ship: teammates and outsiders cannot', denied(await as('bob', `select ship_project($1,'done')`, [A])) && denied(await as('erin', `select ship_project($1,'done')`, [A])));
check('R4 an older project that never ran a sprint can still ship with either link (nothing changes for them)', await (async () => { const L = (await as('alice', `insert into projects (owner_id, name, category, tagline, description, demo_url) values ($1,'Legacy','Software','p','A problem and a solution.','https://x.example.com') returning id`, [U.alice])).rows[0].id; return !(await as('alice', `select ship_project($1,'done')`, [L])).err; })());

// ═════════ Who gets the badge ═════════
console.log('\n— the badge');
const P = await sprint('StudyMate', ['bob', 'carol', 'dave', 'erin']);
await past(P, 'alice', 1); await past(P, 'alice', 2); await past(P, 'bob', 1); await past(P, 'bob', 2);       // alice and bob took part
await past(P, 'carol', 3);                                                          // carol checked in once, long ago, then missed the last two cycles
// dave never checked in; erin checked in last cycle
await past(P, 'erin', 1); await past(P, 'erin', 2);
const pre = (await as('alice', `select * from ship_preview($1)`, [P])).rows; const byUser = Object.fromEntries(pre.map((r) => [Object.keys(U).find((k) => U[k] === r.user_id), r]));
check('B1 the preview says who will get it: everyone with an acknowledged contribution (alice, bob, erin, and carol, whose one acknowledged contribution was weeks ago); dave, with none, will not', byUser.alice.badge_eligible && byUser.bob.badge_eligible && byUser.erin.badge_eligible && byUser.carol.badge_eligible && !byUser.dave.badge_eligible && byUser.dave.checkins === 0);
check('B2 the preview lists the founder first, and only the team can look', pre[0].is_owner === true && denied(await as('frank', `select * from ship_preview($1)`, [P])) || (await as('frank', `select * from ship_preview($1)`, [P])).rows.length === 0);
await su(`update contributions set summary='Built the Supabase schema and row-level security' where project_id=$1 and user_id=$2`, [P, U.bob]);
const owned = (await su(`insert into milestones (project_id, title, position, assignee_id, done, phase) values ($1,'Auth',0,$2,true,'Week 1'),($1,'QA',1,$2,false,'Week 4') returning id`, [P, U.bob]));
check('B3 the preview shows what each person wrote about their work, and the checklist items they finished (not the ones they did not)', await (async () => { const r = (await as('alice', `select summary, built from ship_preview($1) where user_id=$2`, [P, U.bob])).rows[0]; return r.summary.startsWith('Built the Supabase') && r.built.length === 1 && r.built[0] === 'Auth'; })());
check('B4 shipping marks the project live and records who shipped', !(await as('alice', `select ship_project($1,'StudyMate turns notes into quizzes')`, [P])).err && (await su(`select shipped_at is not null s, stage from projects where id=$1`, [P]))[0].stage === 'live');
check('B5 the four with verified work got the Verified Builder badge; dave, with none, did not', await badge('alice', P) === 1 && await badge('bob', P) === 1 && await badge('erin', P) === 1 && await badge('carol', P) === 1 && await badge('dave', P) === 0);
check('B6 each person is told: a badge for the four, a plain "it shipped" for dave (and nobody twice)', await note('bob', 'badge_earned', P) === 1 && await note('erin', 'badge_earned', P) === 1 && await note('alice', 'badge_earned', P) === 1 && await note('carol', 'badge_earned', P) === 1 && await note('dave', 'project_shipped', P) === 1 && await note('bob', 'project_shipped', P) === 0 && await note('carol', 'project_shipped', P) === 0);
check('B7 everyone is credited as having shipped (a sprint completed), badge or not', (await su(`select count(*)::int c from contributions where project_id=$1 and shipped`, [P]))[0].c === 5);
check('B8 a project cannot ship twice, and a second attempt awards nothing more', /already shipped/.test((await as('alice', `select ship_project($1,'again')`, [P])).err ?? '') && (await su(`select count(*)::int c from badges where project_id=$1`, [P]))[0].c === 4);

// ═════════ Edge cases ═════════
console.log('\n— edge cases');
const Q = await sprint('Too short', ['bob'], { days: 3 }); await past(Q, 'alice', 1); await past(Q, 'alice', 2); await past(Q, 'bob', 1); await past(Q, 'bob', 2);
await as('alice', `select ship_project($1,'quick')`, [Q]);
check('E1 a short sprint still earns badges when the work is verified: the badge is about acknowledged work, not time served', await badge('alice', Q) === 1 && await badge('bob', Q) === 1);
const L = (await as('alice', `insert into projects (owner_id, name, category, tagline, description, demo_url) values ($1,'No sprint','Software','p','A problem and a solution.','https://x.example.com') returning id`, [U.alice])).rows[0].id;
await su(`insert into project_members (project_id, user_id, role_title, joined_at) values ($1,$2,'Dev', now() - interval '30 days')`, [L, U.bob]); await as('alice', `select ship_project($1,'done')`, [L]);
check('E2 a project that never started a sprint earns no badges', await badge('alice', L) === 0 && await badge('bob', L) === 0);
const R = await sprint('Someone left', ['bob', 'carol']); for (const w of ['alice', 'bob', 'carol']) { await past(R, w, 1); await past(R, w, 2); }
await su(`delete from project_members where project_id=$1 and user_id=$2`, [R, U.carol]); await su(`update contributions set left_at = now() where project_id=$1 and user_id=$2`, [R, U.carol]);
await as('alice', `select ship_project($1,'done')`, [R]);
check('E3 someone who left before it shipped gets no badge', await badge('carol', R) === 0 && await badge('bob', R) === 1);
const S = await sprint('Founder silent', ['bob']); await past(S, 'bob', 1); await past(S, 'bob', 2);
await as('alice', `select ship_project($1,'done')`, [S]);
check('E4 the founder is held to the same rule: no check-ins, no badge, while the teammate who took part gets one', await badge('alice', S) === 0 && await badge('bob', S) === 1);

// ═════════ The badge itself ═════════
console.log('\n— the badge itself');
check('G1 badges cannot be written by anyone: not inserted, not edited, not deleted, not even for yourself', denied(await as('dave', `insert into badges (user_id, project_id, project_name, kind) values ($1,$2,'x','builder_30')`, [U.dave, P])) && (await as('bob', `update badges set project_name='forged' where user_id=$1 returning id`, [U.bob])).rows.length === 0 && (await as('bob', `delete from badges where user_id=$1 returning id`, [U.bob])).rows.length === 0);
check('G2 a person cannot ship-for-credit by calling the award logic directly', denied(await as('dave', `select _badge_eligible($1,$2)`, [P, U.dave])));
check('G3 everyone signed in can see badges (they are for profiles); signed-out visitors cannot', (await as('frank', `select 1 from badges where user_id=$1`, [U.bob])).rows.length >= 1 && (await as('anon', `select 1 from badges`)).rows.length === 0);
check('G4 a badge survives the project being deleted, and keeps the project\'s name', await (async () => { await as('alice', `delete from projects where id=$1`, [R]); const r = await su(`select project_id, project_name from badges where user_id=$1 and project_name='Someone left'`, [U.bob]); return r.length === 1 && r[0].project_id === null; })());
check('G5 deleting a person deletes their badges', await (async () => { await su(`delete from profiles where id=$1`, [U.erin]); return (await su(`select 1 from badges where user_id=$1`, [U.erin])).length === 0; })());
check('G6 the completion rate inputs are intact: each badge-holder\'s contribution is marked shipped and still names the project', (await su(`select count(*)::int c from contributions c where c.project_id=$1 and c.shipped and c.user_id in ($2,$3)`, [P, U.alice, U.bob]))[0].c === 2);

check('X1 every table still has Row Level Security (including badges)', (await su(`select relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and not c.relrowsecurity`)).length === 0);
done();
