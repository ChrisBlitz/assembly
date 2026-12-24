// Applying with a commitment (migration 025): a Week 1 proposal, a staked agreement, and a 48-hour answer window.
import { createHarness, reporter } from './harness.mjs';
const { as, su, U } = await createHarness({ seed: false, users: ['alice', 'bob', 'carol', 'dave', 'erin'] });
const { check, denied, done } = reporter('apply.test');
const words = (n) => Array.from({ length: n }, (_, i) => 'w' + i).join(' ');

const P = (await as('alice', `insert into projects (owner_id, name, category, tagline, description) values ($1,'StudyMate','Software','A study app','Students need quizzes from their notes.') returning id`, [U.alice])).rows[0].id;
const R = (await as('alice', `insert into project_roles (project_id, title, skills, hours_per_week) values ($1,'Frontend','{React}',6),($1,'Backend','{Python}',8),($1,'Designer','{Figma}',4),($1,'ML','{Python}',5) returning id, title`, [P])).rows;
const role = Object.fromEntries(R.map((r) => [r.title, r.id]));
const applyRaw = (who, rid, proposal, hours) => as(who, `insert into applications (project_id, role_id, applicant_id, message, week1_proposal, stake_agreed_hours) values ($1,$2,$3,'hi',$4,$5) returning id`, [P, rid, U[who], proposal, hours]);

console.log('\n— the application');
const ok = await applyRaw('bob', role.Frontend, 'Ship the upload screen with drag and drop', 6);
check('A1 a proposal plus the confirmed weekly hours is accepted', !!ok.rows?.[0]?.id);
check('A2 a missing or blank first-week plan is refused, with a reason', /first week/.test((await applyRaw('carol', role.Backend, '', 8)).err ?? '') && /first week/.test((await applyRaw('carol', role.Backend, '   \n ', 8)).err ?? ''));
check('A3 a proposal over 100 words is refused; exactly 100 is fine', /100 words/.test((await applyRaw('carol', role.Backend, words(101), 8)).err ?? '') && !!(await applyRaw('carol', role.Backend, words(100), 8)).rows?.[0]?.id);
check('A4 applicants say how many hours they can give: it is required and must be 1–80, but it does not have to match the role (the founder sees how it compares)', /hours a week/.test((await applyRaw('dave', role.Designer, 'Wireframes for the main flow', null)).err ?? '') && denied(await applyRaw('dave', role.Designer, 'Wireframes', 0)) && denied(await applyRaw('dave', role.Designer, 'Wireframes', 81)) && !!(await applyRaw('dave', role.Designer, 'Wireframes for the main flow', 3)).rows?.[0]?.id);
check('A5 an application made before this rule (by the database owner) still exists and reads normally', await (async () => { const id = (await su(`insert into applications (project_id, role_id, applicant_id, message) values ($1,$2,$3,'old style') returning id`, [P, role.ML, U.erin]))[0].id; return (await as('erin', `select week1_proposal, stake_agreed_hours from applications where id=$1`, [id])).rows[0].week1_proposal === ''; })());
check('A6 the creator can read the proposal and the agreed hours; another applicant cannot', (await as('alice', `select week1_proposal, stake_agreed_hours from applications where applicant_id=$1`, [U.bob])).rows[0].stake_agreed_hours === 6 && (await as('dave', `select 1 from applications where applicant_id=$1`, [U.bob])).rows.length === 0);
check('A7 the proposal and the agreement cannot be edited after applying', (await as('bob', `update applications set week1_proposal='something else', stake_agreed_hours=1 where applicant_id=$1 returning id`, [U.bob])).rows.length === 0);

console.log('\n— 48 hours');
const age = (who, hours) => su(`update applications set created_at = now() - ($2 || ' hours')::interval where applicant_id=$1`, [U[who], String(hours)]);
await age('bob', 47); await age('carol', 49); await age('dave', 60); await su(`update applications set status='declined' where applicant_id=$1`, [U.dave]);
const n1 = (await as('alice', `select expire_stale_applications() n`)).rows[0].n;
const st = async (who) => (await su(`select status from applications where applicant_id=$1`, [U[who]]))[0].status;
check('E1 at 49 hours an unanswered application expires, at 47 it does not, and one already decided is left alone', n1 >= 1 && (await st('carol')) === 'expired' && (await st('bob')) === 'pending' && (await st('dave')) === 'declined');
check('E2 the applicant is told it expired, exactly once, even if the rule runs again', await (async () => { const count = async () => (await su(`select 1 from notifications where user_id=$1 and type='application_expired'`, [U.carol])).length; const first = await count(); await as('alice', `select expire_stale_applications()`); return first === 1 && (await count()) === 1; })());
check('E3 deciding on one that has run out its 48 hours is refused, even before it is swept', await (async () => {
  await age('bob', 50);
  const r = await as('alice', `select decide_application((select id from applications where applicant_id=$1), 'accepted')`, [U.bob]);
  return /expired after 48 hours/.test(r.err ?? '') && (await su(`select 1 from project_members where project_id=$1 and user_id=$2`, [P, U.bob])).length === 0;
})());
check('E4 a fresh application can still be accepted: the person joins and the role is filled', await (async () => {
  await su(`delete from applications where applicant_id=$1`, [U.bob]);
  const id = (await applyRaw('bob', role.Frontend, 'Ship the upload screen', 6)).rows[0].id;
  const r = await as('alice', `select decide_application($1,'accepted')`, [id]);
  return !r.err && (await su(`select 1 from project_members where project_id=$1 and user_id=$2`, [P, U.bob])).length === 1 && (await su(`select filled from project_roles where id=$1`, [role.Frontend]))[0].filled === true;
})());
check('E5 someone with an interview still ahead is not expired; once it has passed, they are', await (async () => {
  await su(`delete from applications where applicant_id=$1`, [U.erin]);
  const a = (await applyRaw('erin', role.ML, 'Prototype the quiz generator', 5)).rows[0].id;
  await su(`update applications set stage='interviewing', interview_at = now() + interval '1 day', created_at = now() - interval '72 hours' where id=$1`, [a]);
  await as('alice', `select expire_stale_applications()`); const kept = (await su(`select status from applications where id=$1`, [a]))[0].status === 'pending';
  await su(`update applications set interview_at = now() - interval '1 hour' where id=$1`, [a]);
  await as('alice', `select expire_stale_applications()`); return kept && (await su(`select status from applications where id=$1`, [a]))[0].status === 'expired';
})());
check('E6 the daily sweep applies the same rule, and ordinary users cannot run the sweep', await (async () => {
  await su(`delete from applications where applicant_id=$1`, [U.carol]);
  const b = (await applyRaw('carol', role.Backend, 'Ship the quiz API', 8)).rows[0].id;
  await su(`update applications set created_at = now() - interval '49 hours' where id=$1`, [b]); await su(`select sweep_project_health()`);
  return (await su(`select status from applications where id=$1`, [b]))[0].status === 'expired' && denied(await as('bob', `select sweep_project_health()`));
})());
check('E7 after it expires, the person can apply to that role again', await (async () => {
  await as('carol', `delete from applications where applicant_id=$1 and status='expired'`, [U.carol]);
  return !!(await applyRaw('carol', role.Backend, 'A fresh Week 1 plan', 8)).rows?.[0]?.id;
})());
check('E8 the creator is reminded once after 24 hours, with a day still left', await (async () => {
  const id = (await su(`select id from applications where applicant_id=$1 and status='pending'`, [U.carol]))[0].id;
  await su(`update applications set created_at = now() - interval '25 hours' where id=$1`, [id]);
  await su(`select send_nudges()`); await su(`select send_nudges()`);
  return (await su(`select 1 from notifications where application_id=$1 and type='application_waiting'`, [id])).length === 1;
})());

console.log('\n— intro chats');
check('I1 scheduling an intro chat notifies the applicant with the time; clearing it does not; a stranger cannot schedule one', await (async () => {
  const id = (await su(`select id from applications where applicant_id=$1 and status='pending'`, [U.carol]))[0].id;
  const at = new Date(Date.now() + 2 * 86400000).toISOString();
  const r1 = await as('alice', `select schedule_intro($1,$2,'Meet link: meet.google.com/abc')`, [id, at]);
  const n1 = (await su(`select detail, actor_id from notifications where user_id=$1 and type='intro_scheduled' and application_id=$2`, [U.carol, id]));
  const r2 = await as('alice', `select schedule_intro($1,null,'')`, [id]);
  const n2 = (await su(`select 1 from notifications where user_id=$1 and type='intro_scheduled'`, [U.carol]));
  return !r1.err && n1.length === 1 && n1[0].actor_id === U.alice && new Date(n1[0].detail).getTime() > Date.now() && !r2.err && n2.length === 1 && denied(await as('bob', `select schedule_intro($1,$2,'x')`, [id, at]));
})());

console.log('\n— Figma handle');
check('F1 you can list your own Figma handle (up to 100 characters); nobody can set someone else\'s', !(await as('bob', `update profiles set figma='@bob-designs' where id=$1`, [U.bob])).err && denied(await as('bob', `update profiles set figma=$2 where id=$1`, [U.bob, 'x'.repeat(101)])) && (await as('carol', `update profiles set figma='x' where id=$1 returning id`, [U.bob])).rows.length === 0);
check('X1 every table still has Row Level Security', (await su(`select relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and not c.relrowsecurity`)).length === 0);
done();
