// A role is one seat (proposed migration 053, supabase/proposed/053_role_capacity.sql, applied here on top of the real migrations): accepting into a taken seat is refused, in the database, with a plain message.
// This file covers the rules on the in-process test database; the "two requests at the same instant" case needs two real database
// connections and lives in tests/database/concurrent_accept.test.mjs (real PostgreSQL).
import fs from 'node:fs';
import { createHarness, reporter } from './harness.mjs';
const { db, as, su, U } = await createHarness({ seed: false, users: ['alice', 'bob', 'carol', 'dave', 'erin', 'frank'] });
const { check, done } = reporter('role_capacity_proposed.test');
if (process.env.WITHOUT_053 !== '1') await db.exec(fs.readFileSync(new URL('../proposed/053_role_capacity.sql', import.meta.url), 'utf8'));   // WITHOUT_053=1 runs the same checks on the old database (they must fail)

const P = (await as('alice', `insert into projects (owner_id, name, category, tagline, description) values ($1,'Seat Test','Software','A seat test','Two people want the same seat.') returning id`, [U.alice])).rows[0].id;
const R = (await as('alice', `insert into project_roles (project_id, title, skills, hours_per_week) values ($1,'Frontend','{React}',6),($1,'Backend','{Python}',8),($1,'Designer','{Figma}',4) returning id, title`, [P])).rows;
const role = Object.fromEntries(R.map((r) => [r.title, r.id]));
const apply = async (who, title) => (await as(who, `insert into applications (project_id, role_id, applicant_id, message, week1_proposal, stake_agreed_hours) values ($1,$2,$3,'hi','Ship the first screen and share it with the team',6) returning id`, [P, role[title], U[who]])).rows[0]?.id;
const accept = (id, who = 'alice') => as(who, `select decide_application($1,'accepted')`, [id]);
const member = async (who) => (await su(`select 1 from project_members where project_id=$1 and user_id=$2`, [P, U[who]])).length === 1;
const status = async (id) => (await su(`select status::text s from applications where id=$1`, [id]))[0].s;
const filled = async (title) => (await su(`select filled from project_roles where id=$1`, [role[title]]))[0].filled;
const FULL = /This role is already filled/;

const bob = await apply('bob', 'Frontend'), carol = await apply('carol', 'Frontend'), dave = await apply('dave', 'Backend'), erin = await apply('erin', 'Backend'), frank = await apply('frank', 'Designer');
check('C0 five applicants applied: two for Frontend, two for Backend, one for Designer (applying to an open role is unchanged)', [bob, carol, dave, erin, frank].every(Boolean));

console.log('\n— the last seat');
const r1 = await accept(bob);
check('C1 accepting the final open seat works as before: the person joins, the role is filled, the team is told, the applicant is notified', !r1.err && (await member('bob')) && (await filled('Frontend')) && (await status(bob)) === 'accepted'
  && (await su(`select 1 from messages where project_id=$1 and kind='system' and body like '%joined as Frontend%'`, [P])).length === 1
  && (await su(`select 1 from notifications where user_id=$1 and type='application_accepted'`, [U.bob])).length === 1, r1.err);

console.log('\n— a second acceptance for the same seat');
const r2 = await accept(carol);
check('C2 accepting another applicant for the now-full role is refused with a plain message', FULL.test(r2.err ?? '') && /Decline this application, or re-open the role/.test(r2.err ?? ''), r2.err);
check('C3 the refusal changes nothing: carol is not a member, her application is still pending, the team still has one Frontend, no second welcome message', !(await member('carol')) && (await status(carol)) === 'pending'
  && (await su(`select 1 from messages where project_id=$1 and kind='system' and body like '%joined as Frontend%'`, [P])).length === 1
  && (await su(`select 1 from notifications where user_id=$1 and type='application_accepted'`, [U.carol])).length === 0);
const r2b = await accept(carol);
check('C4 trying again (a second attempt at the same moment of the day) is refused the same way and still changes nothing', FULL.test(r2b.err ?? '') && !(await member('carol')));
check('C5 the founder can still decline the pending applicant for the full role', !(await as('alice', `select decide_application($1,'declined')`, [carol])).err && (await status(carol)) === 'declined');

console.log('\n— two sequential attempts on a fresh role');
const s1 = await accept(dave), s2 = await accept(erin);
check('C6 Backend: the first of two sequential acceptances succeeds, the second is refused, exactly one person joined', !s1.err && FULL.test(s2.err ?? '') && (await member('dave')) && !(await member('erin')) && (await su(`select 1 from project_members where project_id=$1 and role_title='Backend'`, [P])).length === 1, s2.err);

console.log('\n— other roles are unaffected');
const d1 = await accept(frank);
check('C7 Designer (a different role, applications untouched by the full roles) is accepted normally', !d1.err && (await member('frank')) && (await filled('Designer')), d1.err);
check('C8 accepting an application that was already accepted says it is no longer pending (not a capacity error)', /no longer pending/.test((await accept(bob)).err ?? ''));

console.log('\n— who may decide');
check('C9 an applicant (not the founder) cannot accept anyone, and a signed-out visitor cannot either', /Only the project owner can decide/.test((await accept(erin, 'bob')).err ?? '') && !!(await accept(erin, 'anon')).err && !(await member('erin')));
check('C10 a stranger asking to accept into a full role gets the ownership refusal, not information about the seat', /Only the project owner can decide/.test((await accept(carol, 'frank')).err ?? ''));

console.log('\n— a seat that opens again can be filled again');
await as('alice', `select remove_member($1,$2)`, [P, U.bob]);
check('C11 after the Frontend member leaves, the role re-opens and their old application is closed', !(await filled('Frontend')) && (await status(bob)) === 'expired');
await su(`delete from applications where applicant_id=$1 and role_id=$2`, [U.carol, role.Frontend]);   // her earlier, declined application
const carol3 = await apply('carol', 'Frontend');
const reopened = await accept(carol3);
check('C12 a new applicant for the re-opened Frontend seat can be accepted', !reopened.err && (await member('carol')) && (await filled('Frontend')), reopened.err);

console.log('\n— the safety net');
const dupe = await su(`update applications set status='accepted' where id=$1`, [erin]).then(() => null, (e) => String(e.message));   // a back-door write, bypassing the function
check('C13 even a direct write by the database owner cannot make a second accepted application for one role (unique index)', /applications_one_accepted_per_role|duplicate key/.test(dupe ?? ''), dupe);
check('C14 two accepted applications on DIFFERENT roles are fine (index is per role)', (await su(`select count(*)::int n from applications where project_id=$1 and status='accepted'`, [P]))[0].n === 3);

console.log('\n— old data that was never marked filled');
await su(`update project_roles set filled=false where id=$1`, [role.Backend]);   // simulates a legacy row: an accepted applicant but the flag was never set
const erinBackend = erin;   // still pending for Backend, whose seat dave holds
const lr = await accept(erinBackend);
check('C15 a role whose flag was never set but already has an accepted applicant is still protected, with the same plain message (never a raw "duplicate key")', FULL.test(lr.err ?? '') && !/duplicate key/.test(lr.err ?? ''), lr.err);

done();
