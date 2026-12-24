// Proposed migrations 057a + 057 (team invitations), on top of the real migrations and 053/056 (as on Production).
import fs from 'node:fs';
import { createHarness, reporter } from './harness.mjs';
const { db, as, su, U } = await createHarness({ seed: false, users: ['alice', 'bob', 'carol', 'dave', 'erin', 'frank'] });
const { check, done } = reporter('invitations_proposed.test');
const rd = (f) => fs.readFileSync(new URL(`../proposed/${f}`, import.meta.url), 'utf8');
for (const f of ['053_role_capacity.sql', '056_drafts_and_archive.sql', '057a_invitation_notification_types.sql']) await db.exec(rd(f));
if (process.env.WITHOUT_057 !== '1') await db.exec(rd('057_team_invitations.sql'));

const P = (await as('alice', `insert into projects (owner_id, name, category, tagline, description) values ($1,'Invite Test','Software','Invitations','A founder invites people.') returning id`, [U.alice])).rows[0].id;
const R = Object.fromEntries((await as('alice', `insert into project_roles (project_id, title, skills, hours_per_week) values ($1,'Frontend','{React}',6),($1,'Backend','{Go}',6),($1,'Design','{Figma}',4) returning id, title`, [P])).rows.map((r) => [r.title, r.id]));
const invite = (who, invitee, role, msg = 'We would love you on the team') => as(who, `select invite_to_project($1,$2,$3,$4) id`, [P, R[role], U[invitee], msg]);
const respond = (who, id, yes) => as(who, `select respond_to_invitation($1,$2)`, [id, yes]);
const member = async (who) => (await su(`select role_title from project_members where project_id=$1 and user_id=$2`, [P, U[who]]))[0]?.role_title;
const notif = async (who, type) => (await su(`select detail from notifications where user_id=$1 and type=$2`, [U[who], type])).length;

console.log('\n— inviting');
const i1 = await invite('alice', 'bob', 'Frontend');
check('V1 the founder invites bob to Frontend', !i1.err && !!i1.rows[0].id, i1.err);
check('V2 bob is notified (team_invite, with the role)', (await notif('bob', 'team_invite')) === 1);
check('V3 bob sees his invitation; carol (not involved) does not', (await as('bob', `select id from project_invitations`)).rows.length === 1 && (await as('carol', `select id from project_invitations`)).rows.length === 0);
check('V4 a second invitation to bob for this project is refused while one is pending', /already invited/.test((await invite('alice', 'bob', 'Backend')).err ?? ''));
check('V5 only the founder can invite', /Only the founder/.test((await as('carol', `select invite_to_project($1,$2,$3,'hi')`, [P, R.Backend, U.dave])).err ?? ''));
check('V6 nobody can write invitations directly (only through the functions)', !!(await as('alice', `insert into project_invitations (project_id, role_id, inviter_id, invitee_id) values ($1,$2,$3,$4)`, [P, R.Design, U.alice, U.dave])).err);
check('V7 you cannot invite yourself', /invite yourself/.test((await invite('alice', 'alice', 'Design')).err ?? ''));
await su(`insert into user_blocks (blocker_id, blocked_id) values ($1,$2)`, [U.erin, U.alice]);
check('V8 you cannot invite someone who blocked you', /can.t invite this person/.test((await invite('alice', 'erin', 'Design')).err ?? ''));

console.log('\n— answering');
check('V9 someone else cannot answer bob’s invitation', /not found/.test((await respond('carol', i1.rows[0].id, true)).err ?? ''));
const a1 = await respond('bob', i1.rows[0].id, true);
check('V10 bob accepts: he joins as Frontend, the role is filled, the team gets a welcome message, the founder is told', !a1.err && (await member('bob')) === 'Frontend'
  && (await su(`select filled from project_roles where id=$1`, [R.Frontend]))[0].filled === true
  && (await su(`select 1 from messages where project_id=$1 and kind='system' and body like '%joined as Frontend%'`, [P])).length === 1
  && (await notif('alice', 'invite_accepted')) === 1, a1.err);
check('V11 answering twice is refused', /no longer open/.test((await respond('bob', i1.rows[0].id, true)).err ?? ''));
check('V12 inviting someone already on the team is refused', /already on the team/.test((await invite('alice', 'bob', 'Backend')).err ?? ''));
check('V13 inviting to a filled role is refused', /already filled/.test((await invite('alice', 'carol', 'Frontend')).err ?? ''));

console.log('\n— declining, cancelling, expiry, the seat');
const i2 = await invite('alice', 'carol', 'Backend');
check('V14 carol declines: she is not on the team and the role stays open', !(await respond('carol', i2.rows[0].id, false)).err && !(await member('carol')) && (await su(`select filled from project_roles where id=$1`, [R.Backend]))[0].filled === false);
const i3 = await invite('alice', 'dave', 'Backend');
check('V15 after a decline the founder may invite someone else to the role', !i3.err, i3.err);
check('V16 the founder cancels dave’s invitation; dave can no longer accept it', !(await as('alice', `select cancel_invitation($1)`, [i3.rows[0].id])).err && /no longer open/.test((await respond('dave', i3.rows[0].id, true)).err ?? ''));
const i4 = await invite('alice', 'dave', 'Backend');
await su(`update project_invitations set created_at = now() - interval '8 days' where id = $1`, [i4.rows[0].id]);
check('V17 an invitation older than 7 days cannot be accepted', /expired/.test((await respond('dave', i4.rows[0].id, true)).err ?? ''));
check('V18 an expired invitation does not block a fresh one', !(await invite('alice', 'dave', 'Backend')).err);
const i5 = (await su(`select id from project_invitations where invitee_id=$1 and status='pending'`, [U.dave]))[0].id;
const app = (await as('frank', `insert into applications (project_id, role_id, applicant_id, message, week1_proposal, stake_agreed_hours) values ($1,$2,$3,'hi','Ship the first screen and share it with the team',6) returning id`, [P, R.Backend, U.frank])).rows[0].id;
await as('alice', `select decide_application($1,'accepted')`, [app]);
check('V19 if the role was filled meanwhile (an application was accepted), accepting the invitation is refused and changes nothing', /filled in the meantime/.test((await respond('dave', i5, true)).err ?? '') && !(await member('dave')));

console.log('\n— drafts, archived, limits');
const D = (await as('alice', `insert into projects (owner_id, name, category, tagline, description, published_at) values ($1,'Draft','Software','x','A draft.', null) returning id`, [U.alice])).rows[0].id;
const DR = (await as('alice', `insert into project_roles (project_id, title, skills, hours_per_week) values ($1,'X','{}',4) returning id`, [D])).rows[0].id;
check('V20 you cannot invite people to a draft', /Publish the project/.test((await as('alice', `select invite_to_project($1,$2,$3,'')`, [D, DR, U.carol])).err ?? ''));
await as('alice', `update projects set archived_at = now() where id = $1`, [P]);
check('V21 you cannot invite people to an archived project', /isn.t taking new teammates/.test((await invite('alice', 'carol', 'Design')).err ?? ''));
await as('alice', `update projects set archived_at = null where id = $1`, [P]);
const long = await invite('alice', 'carol', 'Design', 'x'.repeat(1000));
check('V22 a long note is cut to 300 characters', !long.err && (await su(`select char_length(message) n from project_invitations where id=$1`, [long.rows[0].id]))[0].n === 300, long.err);
await su(`insert into project_invitations (project_id, role_id, inviter_id, invitee_id, status, created_at) select $1, $2, $3, id, 'cancelled', now() from profiles where id <> $3 limit 5`, [P, R.Design, U.alice]);
await su(`insert into project_invitations (project_id, role_id, inviter_id, invitee_id, status, created_at) select $1, $2, $3, $4, 'declined', now() from generate_series(1, 15)`, [P, R.Design, U.alice, U.carol]);
check('V23 more than 20 invitations in an hour are refused', /too quickly/.test((await invite('alice', 'frank', 'Design')).err ?? ''));
const anon = await db.query(`select has_function_privilege('anon', 'public.invite_to_project(uuid,uuid,uuid,text)', 'execute') a, has_table_privilege('anon', 'public.project_invitations', 'select') b`);
check('V24 signed-out visitors can neither call the functions nor read invitations', anon.rows[0].a === false && anon.rows[0].b === false);
await done();
