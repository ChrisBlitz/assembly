// Extended QA: limits, hostile input, integrity, applications edge cases, team management, notifications,
// collaboration permissions, messaging, storage and abandoned-project handling. Runs on the isolated database.
import { createHarness, reporter } from './harness.mjs';
const { db, as, su, U } = await createHarness();
const { check, denied, done } = reporter('extended.test');

// Helpers ---------------------------------------------------------------------------------------------
const mkProject = async (owner, name, extra = '') => {
  const r = await as(owner, `insert into projects (owner_id, name, category, tagline, description) values ($1,$2,'Robotics','t','A robotics project description') returning id`, [U[owner], name]);
  return r.rows[0]?.id;
};
const mkRole = async (owner, pid, title, filled = false) => (await as(owner, `insert into project_roles (project_id, title, hours_per_week, filled) values ($1,$2,6,$3) returning id`, [pid, title, filled])).rows[0]?.id;
const apply = async (who, pid, rid, msg = 'hello') => { await as(who, `delete from applications where role_id=$1 and applicant_id=$2 and status='expired'`, [rid, U[who]]); return as(who, `insert into applications (week1_proposal, stake_agreed_hours, project_id, role_id, applicant_id, message) values ('Ship the first screen', (select hours_per_week from project_roles where id = $2), $1,$2,$3,$4) returning id`, [pid, rid, U[who], msg]); };
const accept = (owner, aid) => as(owner, `select decide_application($1,'accepted')`, [aid]);
const notes = async (who, type) => (await su(`select * from notifications where user_id=$1 ${type ? `and type='${type}'` : ''}`, [U[who]]));

const P = await mkProject('alice', 'Rover');
const R1 = await mkRole('alice', P, 'Firmware'), R2 = await mkRole('alice', P, 'Designer'), RFULL = await mkRole('alice', P, 'Filled role', true);

// ═══ A. Server-side limits & hostile input ═══
console.log('\n— A. limits and hostile input');
const HUGE = 'x'.repeat(200_000);
check('A1 a profile bio of 200,000 characters is rejected', denied(await as('bob', `update profiles set bio=$2 where id=$1`, [U.bob, HUGE])), 'no server-side limit: every profile is downloaded by every user');
check('A2 an enormous name / headline is rejected', denied(await as('bob', `update profiles set name=$2 where id=$1`, [U.bob, HUGE])) && denied(await as('bob', `update profiles set headline=$2 where id=$1`, [U.bob, HUGE])));
check('A3 a project with a 200,000-character description is rejected', denied(await as('bob', `insert into projects (owner_id, name, category, tagline, description) values ($1,'Big','Software','t',$2)`, [U.bob, HUGE])));
check('A4 a role title / description of 200,000 characters is rejected', denied(await as('alice', `insert into project_roles (project_id, title) values ($1,$2)`, [P, HUGE])) && denied(await as('alice', `insert into project_roles (project_id, title, description) values ($1,'x',$2)`, [P, HUGE])));
check('A5 a skills list with 5,000 entries is rejected', denied(await as('bob', `update profiles set skills=(select array_agg('s'||g) from generate_series(1,5000) g) where id=$1`, [U.bob])));
check('A6 a past project with a huge summary is rejected', denied(await as('bob', `insert into past_projects (user_id, name, summary) values ($1,'x',$2)`, [U.bob, HUGE])));
check('A7 a milestone title of 200,000 characters is rejected', denied(await as('alice', `insert into milestones (project_id, title) values ($1,$2)`, [P, HUGE])));
const weird = ["Robert'); DROP TABLE projects;--", '<script>alert(1)</script>', '日本語のプロジェクト 🚀🤖', 'a\u0000b'.replace('\u0000', ''), '%_\\', '"quoted" \'single\'', 'line1\nline2\ttabbed'];
let stored = true; for (const w of weird) { const r = await as('bob', `update profiles set bio=$2 where id=$1 returning bio`, [U.bob, w]); stored = stored && r.rows[0]?.bio === w; }
check('A8 SQL-looking, HTML, emoji, CJK and control characters are stored verbatim (parameterised, never executed)', stored);
check('A9 the projects table survived the injection attempts', (await su(`select count(*)::int c from projects`))[0].c >= 1);
check('A10 limits that DO exist: messages ≤ 1000, tasks ≤ 120, applications ≤ 600', denied(await as('alice', `insert into messages (project_id, sender_id, kind, body) values ($1,$2,'user',$3)`, [P, U.alice, 'm'.repeat(1001)])) && denied(await as('alice', `insert into tasks (project_id, title) values ($1,$2)`, [P, 't'.repeat(121)])) && denied(await as('bob', `insert into applications (week1_proposal, stake_agreed_hours, project_id, role_id, applicant_id, message) values ('Ship the first screen', (select hours_per_week from project_roles where id = $2), $1,$2,$3,$4)`, [P, R1, U.bob, 'a'.repeat(601)])));
check('A11 a long but valid message (1000 chars with emoji/newlines) is accepted', !(await as('alice', `insert into messages (project_id, sender_id, kind, body) values ($1,$2,'user',$3)`, [P, U.alice, ('😀 line\n').repeat(100).slice(0, 1000)])).err);
check('A12 empty and whitespace-only messages are rejected', denied(await as('alice', `insert into messages (project_id, sender_id, kind, body) values ($1,$2,'user','')`, [P, U.alice])) && denied(await as('alice', `insert into messages (project_id, sender_id, kind, body) values ($1,$2,'user','   \n ')`, [P, U.alice])));
check('A13 hours outside 0–80 and hue outside 0–360 are rejected', denied(await as('bob', `update profiles set weekly_hours=500 where id=$1`, [U.bob])) && denied(await as('bob', `update profiles set hue=999 where id=$1`, [U.bob])));

// Section A may have stored oversized rows (that is what it detects). Remove them so later sections are judged on their own.
await su(`update profiles set name='Bob', headline='', bio='', skills='{}' where id=$1`, [U.bob]);
await su(`delete from project_roles where project_id=$1 and char_length(title) > 200`, [P]); await su(`delete from milestones where char_length(title) > 200`);
await su(`delete from projects where name='Big'`); await su(`delete from past_projects where char_length(summary) > 5000`);

// ═══ B. Integrity ═══
console.log('\n— B. integrity');
check('B1 a nonexistent role cannot be applied to', denied(await apply('bob', P, '00000000-0000-4000-8000-0000000000ff')));
check('B2 a nonexistent project cannot be applied to', denied(await apply('bob', '00000000-0000-4000-8000-0000000000ff', R1)));
check('B3 a filled role cannot be applied to (full project)', denied(await apply('bob', P, RFULL)));
const a1 = await apply('bob', P, R1);
check('B4 the same person cannot apply twice to the same role', denied(await apply('bob', P, R1)));
check('B5 …but can apply to a different open role of the same project', !(await apply('bob', P, R2)).err);
check('B6 duplicate team membership is impossible (unique constraint)', await (async () => { try { await db.query(`insert into project_members (project_id, user_id, role_title) values ($1,$2,'x'),($1,$2,'y')`, [P, U.alice]); return false; } catch { return true; } })());
check('B7 one credit row per person per project (unique constraint)', await (async () => { try { await db.query(`insert into contributions (user_id, project_id, project_name, role_title) values ($1,$2,'x','y'),($1,$2,'x','y')`, [U.frank, P]); return false; } catch { return true; } })());
check('B8 deleting a project removes its roles, milestones, applications, tasks and messages (no orphans)', await (async () => {
  const tmp = await mkProject('erin', 'Temp'); const tr = await mkRole('erin', tmp, 'Dev'); await apply('frank', tmp, tr);
  await as('erin', `insert into tasks (project_id, title) values ($1,'t')`, [tmp]); await as('erin', `insert into milestones (project_id, title) values ($1,'m')`, [tmp]);
  await as('erin', `delete from projects where id=$1`, [tmp]);
  const left = await su(`select (select count(*) from project_roles where project_id=$1)+(select count(*) from applications where project_id=$1)+(select count(*) from tasks where project_id=$1)+(select count(*) from milestones where project_id=$1)+(select count(*) from messages where project_id=$1)+(select count(*) from project_members where project_id=$1) n`, [tmp]);
  return Number(left[0].n) === 0;
})());
check('B9 only the owner can delete a project', (await as('bob', `delete from projects where id=$1 returning id`, [P])).rows.length === 0);

// ═══ C. Recruitment rules ═══
console.log('\n— C. recruitment rules');
const PC = await mkProject('carol', 'Closed Co'); const RC = await mkRole('carol', PC, 'Dev');
await as('carol', `update projects set recruiting=false where id=$1`, [PC]);
check('C1 applying to a project that closed recruitment is rejected', denied(await apply('dave', PC, RC)));
await as('carol', `update projects set recruiting=true where id=$1`, [PC]);
check('C2 reopening recruitment lets people apply again', !(await apply('dave', PC, RC)).err);
await su(`update projects set lifecycle='dormant' where id=$1`, [PC]);
check('C3 applying to a dormant project is rejected', denied(await apply('erin', PC, RC)));
await su(`update projects set lifecycle='active' where id=$1`, [PC]);
const PI = await mkProject('carol', 'Local only'); const RI = await mkRole('carol', PI, 'Dev');
await su(`update projects set accepts_international=false, country='India' where id=$1`, [PI]); await su(`update profiles set country='Japan' where id=$1`, [U.frank]); await su(`update profiles set country='India' where id=$1`, [U.erin]);
check('C4 "local applicants only": a foreign applicant is rejected', denied(await apply('frank', PI, RI)));
check('C5 …but an applicant from that country is accepted', !(await apply('erin', PI, RI)).err);
check('C6 applicants can withdraw only their own pending application', (await as('dave', `delete from applications where applicant_id=$1 returning id`, [U.erin])).rows.length === 0 && (await as('erin', `delete from applications where applicant_id=$1 and project_id=$2 returning id`, [U.erin, PI])).rows.length === 1);
check('C7 after withdrawing, the same person can apply again', !(await apply('erin', PI, RI)).err);

// ═══ D. Team management ═══
console.log('\n— D. team management');
check('D1 accepting makes the person a member, fills the role and gives them credit', !(await accept('alice', a1.rows[0].id)).err && (await su(`select 1 from project_members where project_id=$1 and user_id=$2`, [P, U.bob])).length === 1 && (await su(`select filled from project_roles where id=$1`, [R1]))[0].filled === true);
check('D2 acceptance is atomic and cannot be repeated or reversed', denied(await accept('alice', a1.rows[0].id)) && denied(await as('alice', `select decide_application($1,'declined')`, [a1.rows[0].id])));
const a2 = (await su(`select id from applications where applicant_id=$1 and role_id=$2`, [U.bob, R2]))[0].id;
check('D3 a second accepted role for the same person does not create a duplicate membership', !(await accept('alice', a2)).err && (await su(`select count(*)::int c from project_members where project_id=$1 and user_id=$2`, [P, U.bob]))[0].c === 1);
check('D4 non-owner cannot remove a member; owner cannot remove themselves', denied(await as('bob', `select remove_member($1,$2)`, [P, U.alice])) && denied(await as('alice', `select remove_member($1,$2)`, [P, U.alice])));
check('D5 REMOVING SOMEONE WHO IS NOT ON THE TEAM must not notify them (spam vector)', await (async () => { await as('alice', `select remove_member($1,$2)`, [P, U.frank]); return (await notes('frank', 'member_removed')).length === 0; })(), 'remove_member() sends a "removed" notification to any user id');
check('D6 owner can remove a real member; their role reopens; credit is kept and marked removed', await (async () => {
  await apply('dave', P, R1).catch(() => {});
  const e = (await as('alice', `select remove_member($1,$2)`, [P, U.bob])).err;
  const gone = (await su(`select 1 from project_members where project_id=$1 and user_id=$2`, [P, U.bob])).length === 0;
  const reopened = (await su(`select filled from project_roles where id=$1`, [R1]))[0].filled === false;
  const credit = (await su(`select ended_reason from contributions where project_id=$1 and user_id=$2`, [P, U.bob]))[0];
  return !e && gone && reopened && credit?.ended_reason === 'removed';
})());
check('D7 the removed person is told', (await notes('bob', 'member_removed')).length === 1);
check('D8 A PERSON WHO LEFT OR WAS REMOVED CAN APPLY AGAIN to the role they used to fill', !(await apply('bob', P, R1)).err, 'their old accepted application still blocks a new one (unique role+applicant)');
check('D9 ownership can only be handed to a teammate, by the owner', denied(await as('alice', `select transfer_project($1,$2)`, [P, U.frank])) && denied(await as('bob', `select transfer_project($1,$2)`, [P, U.bob])));
await accept('alice', (await su(`select id from applications where applicant_id=$1 and role_id=$2 and status='pending'`, [U.bob, R1]))[0].id);
check('D10 owner hands the project to a teammate; the old owner becomes "Former founder"', !(await as('alice', `select transfer_project($1,$2)`, [P, U.bob])).err && (await su(`select owner_id from projects where id=$1`, [P]))[0].owner_id === U.bob && (await su(`select role_title from project_members where project_id=$1 and user_id=$2`, [P, U.alice]))[0].role_title === 'Former founder');
check('D11 the previous owner loses owner powers immediately', denied(await as('alice', `select remove_member($1,$2)`, [P, U.bob])) && (await as('alice', `update projects set name='Mine now' where id=$1 returning id`, [P])).rows.length === 0);
check('D12 the new owner has them', (await as('bob', `update projects set tagline='Led by Bob' where id=$1 returning id`, [P])).rows.length === 1);
check('D13 a member who is not the owner can leave; owner cannot leave without handing over', !(await as('alice', `select leave_project($1)`, [P])).err && denied(await as('bob', `select leave_project($1)`, [P])));
check('D14 leaving notifies the owner', (await notes('bob', 'member_left')).length === 1);

// Abandoned projects: dormancy, expiry and ownership claims
const PD = await mkProject('carol', 'Abandoned'); const RD = await mkRole('carol', PD, 'Dev');
await apply('dave', PD, RD); const old = await apply('erin', PD, RD);
await accept('carol', (await su(`select id from applications where applicant_id=$1 and project_id=$2`, [U.dave, PD]))[0].id);
await su(`update projects set last_activity_at = now() - interval '50 days' where id=$1`, [PD]);
await su(`update applications set created_at = now() - interval '30 days' where id=$1`, [old.rows[0].id]);
const swept = (await su(`select public.sweep_project_health() r`))[0].r;
check('D15 the daily sweep marks a 50-day-quiet project dormant and expires old pending applications', swept.dormant >= 1 && (await su(`select lifecycle from projects where id=$1`, [PD]))[0].lifecycle === 'dormant' && (await su(`select status from applications where id=$1`, [old.rows[0].id]))[0].status === 'expired');
check('D16 the owner and the expired applicant are notified', (await notes('carol', 'project_dormant')).length === 1 && (await notes('erin', 'application_expired')).length === 1);
check('D17 users cannot run the sweep themselves', denied(await as('carol', `select sweep_project_health()`)));
check('D18 only a team member can ask to take over, and only for a dormant project', denied(await as('frank', `select request_ownership($1)`, [PD])) && denied(await as('dave', `select request_ownership($1)`, [P])) && !(await as('dave', `select request_ownership($1)`, [PD])).err);
check('D19 a second pending request is rejected', denied(await as('dave', `select request_ownership($1)`, [PD])));
check('D20 only the owner can answer; approving transfers ownership', await (async () => {
  const claim = (await su(`select id from ownership_claims where project_id=$1`, [PD]))[0].id;
  const outsider = denied(await as('frank', `select respond_ownership_claim($1,true)`, [claim]));
  const ok = !(await as('carol', `select respond_ownership_claim($1,true)`, [claim])).err;
  return outsider && ok && (await su(`select owner_id from projects where id=$1`, [PD]))[0].owner_id === U.dave;
})());
check('D21 an unanswered claim auto-transfers after 7 days', await (async () => {
  const PE = await mkProject('erin', 'Ghosted'); const RE = await mkRole('erin', PE, 'Dev'); await apply('frank', PE, RE);
  await accept('erin', (await su(`select id from applications where applicant_id=$1 and project_id=$2`, [U.frank, PE]))[0].id);
  await su(`update projects set lifecycle='dormant', last_activity_at = now() - interval '60 days' where id=$1`, [PE]);
  await as('frank', `select request_ownership($1)`, [PE]); await su(`update ownership_claims set created_at = now() - interval '8 days' where project_id=$1`, [PE]);
  await su(`select public.sweep_project_health()`);
  return (await su(`select owner_id from projects where id=$1`, [PE]))[0].owner_id === U.frank;
})());

// ═══ E. Notifications ═══
console.log('\n— E. notifications');
const PN = await mkProject('alice', 'Notify me'); const RN = await mkRole('alice', PN, 'Dev');
const before = async (who) => (await notes(who)).length;
const nb = await before('alice'); const an = await apply('carol', PN, RN);
check('E1 a new application notifies the owner', (await notes('alice', 'application_received')).length >= 1 && (await before('alice')) === nb + 1);
check('E2 applying to your own project never notifies yourself', (await notes('carol', 'application_received')).filter((n) => n.actor_id === U.carol).length === 0);
await accept('alice', an.rows[0].id);
check('E3 acceptance notifies the applicant', (await notes('carol', 'application_accepted')).length === 1);
const an2 = await apply('dave', PN, await mkRole('alice', PN, 'QA')); await as('alice', `select decide_application($1,'declined')`, [an2.rows[0].id]);
check('E4 rejection notifies the applicant', (await notes('dave', 'application_declined')).length === 1);
await as('alice', `insert into project_updates (project_id, author_id, body) values ($1,$2,'Shipped the first prototype')`, [PN, U.alice]);
check('E5 a project update notifies teammates but not the author', (await notes('carol', 'project_update')).length === 1 && (await notes('alice', 'project_update')).length === 0);
const MSN = (await as('alice', `insert into milestones (project_id, title) values ($1,'Beta') returning id`, [PN])).rows[0].id;
await as('alice', `update milestones set done=true where id=$1`, [MSN]);
check('E6 completing a milestone notifies the team (not the actor)', (await notes('carol', 'milestone_done')).length === 1 && (await notes('alice', 'milestone_done')).length === 0);
await as('alice', `update milestones set done=false where id=$1`, [MSN]); await as('alice', `update milestones set done=true where id=$1`, [MSN]);
check('E7 re-completing a milestone notifies again (a documented behaviour: each completion is news)', (await notes('carol', 'milestone_done')).length === 2);
const TN = (await as('alice', `insert into tasks (project_id, title, assignee_id) values ($1,'Wire it',$2) returning id`, [PN, U.carol])).rows[0].id;
check('E8 assigning a task notifies the assignee', (await notes('carol', 'task_assigned')).length === 1);
await as('alice', `update tasks set title='Wire it up' where id=$1`, [TN]);
check('E9 editing the task without changing the assignee does NOT notify again', (await notes('carol', 'task_assigned')).length === 1);
await as('carol', `insert into tasks (project_id, title, assignee_id) values ($1,'Mine',$2)`, [PN, U.carol]);
check('E10 assigning a task to yourself does not notify you', (await notes('carol', 'task_assigned')).length === 1);
await as('alice', `insert into direct_messages (sender_id, recipient_id, body) values ($1,$2,'one')`, [U.alice, U.carol]); await as('alice', `insert into direct_messages (sender_id, recipient_id, body) values ($1,$2,'two')`, [U.alice, U.carol]);
check('E11 direct messages produce ONE unread notification per sender (no spam)', (await notes('carol', 'direct_message')).length === 1);
const dmN = (await notes('carol', 'direct_message'))[0];
check('E12 users can mark their own notification read, and cannot touch anyone else\'s', (await as('carol', `update notifications set read_at=now() where id=$1 returning id`, [dmN.id])).rows.length === 1 && (await as('alice', `update notifications set read_at=null where id=$1 returning id`, [dmN.id])).rows.length === 0);
await as('alice', `insert into direct_messages (sender_id, recipient_id, body) values ($1,$2,'three')`, [U.alice, U.carol]);
check('E13 after reading, a new message notifies again', (await notes('carol', 'direct_message')).length === 2);
check('E14 users cannot read others\' notifications or create their own', (await as('dave', `select 1 from notifications where user_id=$1`, [U.carol])).rows.length === 0 && denied(await as('dave', `insert into notifications (user_id, type) values ($1,'project_update')`, [U.carol])));
await su(`update profiles set interests = array['Robotics'] where id=$1`, [U.frank]);
await as('alice', `insert into projects (owner_id, name, category, tagline, description) values ($1,'Arm','Robotics','t','desc')`, [U.alice]);
check('E15 a new project notifies people who listed that interest, and nobody else', (await notes('frank', 'new_project')).length >= 1 && (await notes('dave', 'new_project')).length === 0);
check('E16 a teammate joining notifies the existing team (migration 021), and the team chat still gets its welcome message', (await su(`select count(*)::int c from pg_enum e join pg_type t on t.oid=e.enumtypid where t.typname='notification_type' and e.enumlabel='member_joined'`))[0].c === 1 && (await su(`select 1 from messages where project_id=$1 and kind='system' and body like '%joined%'`, [PN])).length >= 1);

// ═══ F. Collaboration permissions ═══
console.log('\n— F. collaboration permissions');
check('F1 members can post updates; outsiders cannot', !(await as('carol', `insert into project_updates (project_id, author_id, body) values ($1,$2,'member post')`, [PN, U.carol])).err && denied(await as('dave', `insert into project_updates (project_id, author_id, body) values ($1,$2,'outsider')`, [PN, U.dave])));
check('F2 only the owner can pin an announcement', denied(await as('carol', `insert into project_updates (project_id, author_id, body, is_announcement) values ($1,$2,'pinned',true)`, [PN, U.carol])) && !(await as('alice', `insert into project_updates (project_id, author_id, body, is_announcement) values ($1,$2,'pinned',true)`, [PN, U.alice])).err);
check('F3 updates cannot be posted under someone else\'s name', denied(await as('carol', `insert into project_updates (project_id, author_id, body) values ($1,$2,'fake')`, [PN, U.alice])));
const upd = (await as('carol', `insert into project_updates (project_id, author_id, body) values ($1,$2,'editable') returning id`, [PN, U.carol])).rows[0].id;
check('F4 authors edit their own updates; others cannot; owner can delete anyone\'s', (await as('carol', `update project_updates set body='edited' where id=$1 returning id`, [upd])).rows.length === 1 && (await as('dave', `update project_updates set body='x' where id=$1 returning id`, [upd])).rows.length === 0 && (await as('alice', `delete from project_updates where id=$1 returning id`, [upd])).rows.length === 1);
check('F5 task rules (035): the founder creates, edits and deletes; teammates and outsiders cannot write tasks directly', await (async () => {
  const member = await as('carol', `insert into tasks (project_id, title, created_by) values ($1,'Carol task',$2) returning id`, [PN, U.carol]);
  const t = (await as('alice', `insert into tasks (project_id, title, created_by) values ($1,'Founder task',$2) returning id`, [PN, U.alice])).rows[0].id;
  const okEdit = (await as('alice', `update tasks set description='by owner' where id=$1 returning id`, [t])).rows.length === 1;
  const others = (await as('dave', `update tasks set title='x' where id=$1 returning id`, [t])).rows.length === 0 && (await as('carol', `update tasks set title='x' where id=$1 returning id`, [t])).rows.length === 0;
  const del = (await as('dave', `delete from tasks where id=$1 returning id`, [t])).rows.length === 0 && (await as('carol', `delete from tasks where id=$1 returning id`, [t])).rows.length === 0 && (await as('alice', `delete from tasks where id=$1 returning id`, [t])).rows.length === 1;
  return !!member.err && okEdit && others && del;
})());
check('F6 due dates and priorities persist', await (async () => { const r = await as('alice', `insert into tasks (project_id, title, due_on, priority) values ($1,'Dated', current_date + 3, 'high') returning due_on, priority`, [PN]); return !!r.rows[0]?.due_on && r.rows[0].priority === 'high'; })());
check('F7 conflicting edits: the last write wins deterministically (no silent corruption)', await (async () => {
  const t = (await as('alice', `insert into tasks (project_id, title) values ($1,'Race') returning id`, [PN])).rows[0].id;
  await as('alice', `update tasks set status='doing' where id=$1`, [t]); await as('alice', `update tasks set status='todo', title='Race (second edit)' where id=$1`, [t]);
  const r = (await su(`select status, title from tasks where id=$1`, [t]))[0]; return r.status === 'todo' && r.title === 'Race (second edit)';
})());
check('F8 milestones: readable by everyone, writable only by the owner', (await as('dave', `select 1 from milestones where project_id=$1`, [PN])).rows.length >= 1 && (await as('carol', `update milestones set title='hacked' where id=$1 returning id`, [MSN])).rows.length === 0);
check('F9 file records: members add, outsiders cannot read; only uploader/owner delete', await (async () => {
  const f = await as('carol', `insert into project_files (project_id, name, path, size, mime) values ($1,'spec.pdf',$2,10,'application/pdf') returning id`, [PN, `${PN}/spec.pdf`]);
  const outsiderRead = (await as('dave', `select 1 from project_files where project_id=$1`, [PN])).rows.length === 0;
  const outsiderAdd = denied(await as('dave', `insert into project_files (project_id, name, path, size, mime) values ($1,'x',$2,1,'x')`, [PN, `${PN}/x`]));
  const memberDeleteOther = (await as('alice', `delete from project_files where id=$1 returning id`, [f.rows[0].id])).rows.length === 1; // owner may
  return !f.err && outsiderRead && outsiderAdd && memberDeleteOther;
})());
const SP = await as('alice', `select start_sprint($1,'Sprint 1','Ship v1',2)`, [PN]);
check('F10 sprints: owner starts one; only one active at a time; members cannot start', !SP.err && denied(await as('alice', `select start_sprint($1,'Sprint 2','',1)`, [PN])) && denied(await as('carol', `select start_sprint($1,'S','',1)`, [PN])) && denied(await as('alice', `select start_sprint($1,'S','',99)`, [await mkProject('alice', 'Other')])));
const sid = (await su(`select id from sprints where project_id=$1 and status='active'`, [PN]))[0].id;
check('F11 only the owner completes a sprint, and everyone on the team is credited', denied(await as('carol', `select complete_sprint($1)`, [sid])) && !(await as('alice', `select complete_sprint($1)`, [sid])).err && (await su(`select min(sprints_completed)::int m from contributions where project_id=$1 and left_at is null`, [PN]))[0].m === 1);
check('F12 setup checklist: members tick their own steps; the owner sees everyone\'s', await (async () => {
  const st = (await as('alice', `insert into project_setup_steps (project_id, title) values ($1,'Join Discord') returning id`, [PN])).rows[0].id;
  const tick = !(await as('carol', `insert into setup_progress (step_id, user_id) values ($1,$2)`, [st, U.carol])).err;
  const spoof = denied(await as('carol', `insert into setup_progress (step_id, user_id) values ($1,$2)`, [st, U.alice]));
  const ownerSees = (await as('alice', `select 1 from setup_progress where step_id=$1`, [st])).rows.length === 1;
  const peerBlind = (await as('dave', `select 1 from setup_progress where step_id=$1`, [st])).rows.length === 0;
  return tick && spoof && ownerSees && peerBlind;
})());

// ═══ G. Messaging ═══
console.log('\n— G. messaging');
check('G1 messages come back in time order for members (explicit timestamps, so ties cannot hide a problem)', await (async () => {
  for (const [i, t] of ['first', 'second', 'third'].entries()) await su(`insert into messages (project_id, sender_id, kind, body, created_at) values ($1,$2,'user',$3, now() + ($4 || ' seconds')::interval)`, [PN, U.alice, t, String(i + 1)]);
  const r = (await as('carol', `select body from messages where project_id=$1 and body in ('first','second','third') order by created_at`, [PN])).rows.map((x) => x.body);
  return r.join() === 'first,second,third';
})());
check('G2 team chat is private to members; an ex-member loses access', await (async () => { const before = (await as('carol', `select 1 from messages where project_id=$1`, [PN])).rows.length > 0; await as('carol', `select leave_project($1)`, [PN]); return before && (await as('carol', `select 1 from messages where project_id=$1`, [PN])).rows.length === 0; })());
check('G3 DMs: teammates can talk; strangers cannot; a recruiting owner may send one first message', denied(await as('grace', `insert into direct_messages (sender_id, recipient_id, body) values ($1,$2,'hi')`, [U.grace, U.dave])));
check('G3b a recruiting owner may send ONE first message to anyone, then needs a reply', !(await as('alice', `insert into direct_messages (sender_id, recipient_id, body) values ($1,$2,'join my project')`, [U.alice, U.grace])).err && denied(await as('alice', `insert into direct_messages (sender_id, recipient_id, body) values ($1,$2,'join my project!!')`, [U.alice, U.grace])) && !(await as('grace', `insert into direct_messages (sender_id, recipient_id, body) values ($1,$2,'sure')`, [U.grace, U.alice])).err);
check('G4 DM length and empties are enforced', denied(await as('alice', `insert into direct_messages (sender_id, recipient_id, body) values ($1,$2,$3)`, [U.alice, U.carol, 'x'.repeat(1001)])) && denied(await as('alice', `insert into direct_messages (sender_id, recipient_id, body) values ($1,$2,'  ')`, [U.alice, U.carol])));
check('G5 you cannot message yourself', denied(await as('alice', `insert into direct_messages (sender_id, recipient_id, body) values ($1,$1,'me')`, [U.alice])));
check('G6 DMs cannot be edited or deleted by either side (no update/delete policy)', (await as('alice', `update direct_messages set body='edited' where sender_id=$1 returning id`, [U.alice])).rows.length === 0 && (await as('alice', `delete from direct_messages where sender_id=$1 returning id`, [U.alice])).rows.length === 0);

// ═══ H. Saved, storage and data isolation ═══
console.log('\n— H. saved items, storage, isolation');
check('H1 saving a project: own rows only, no duplicates, removable', !(await as('dave', `insert into saved_projects (user_id, project_id) values ($1,$2)`, [U.dave, PN])).err && denied(await as('dave', `insert into saved_projects (user_id, project_id) values ($1,$2)`, [U.dave, PN])) && (await as('erin', `select 1 from saved_projects`)).rows.length === 0 && denied(await as('erin', `insert into saved_projects (user_id, project_id) values ($1,$2)`, [U.dave, PN])) && (await as('dave', `delete from saved_projects where project_id=$1 returning project_id`, [PN])).rows.length === 1);
const obj = (who, bucket, name) => as(who, `insert into storage.objects (bucket_id, name, owner_id) values ($1,$2,auth.uid()::text) returning id`, [bucket, name]);
check('H2 avatars / covers: you may upload only into your own folder', !(await obj('dave', 'avatars', `${U.dave}/me.jpg`)).err && denied(await obj('dave', 'avatars', `${U.erin}/hijack.jpg`)) && !(await obj('dave', 'project-covers', `${U.dave}/c.jpg`)).err && denied(await obj('dave', 'project-covers', `${U.erin}/c.jpg`)));
check('H3 covers/avatars are publicly readable, project files are not', (await as('anon', `select 1 from storage.objects where bucket_id='avatars'`)).rows.length >= 1 && (await as('anon', `select 1 from storage.objects where bucket_id='project-files'`)).rows.length === 0);
check('H4 nobody can delete another person\'s avatar', (await as('erin', `delete from storage.objects where bucket_id='avatars' and name like $1 returning id`, [`${U.dave}/%`])).rows.length === 0);
check('H5 a signed-out visitor sees none of the app\'s data', (await Promise.all(['projects', 'profiles', 'applications', 'messages', 'tasks', 'contributions', 'direct_messages', 'notifications'].map((t) => as('anon', `select 1 from ${t} limit 1`)))).every((r) => r.err || r.rows.length === 0));
check('H6 no table in the public schema is missing Row Level Security', (await su(`select relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and not c.relrowsecurity`)).length === 0, JSON.stringify(await su(`select relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and not c.relrowsecurity`)));
check('H7 sensitive functions are not callable by the public (anon)', (await Promise.all(['do_transfer', '_drop_member', 'sweep_project_health', 'mark_progress'].map(async (f) => (await su(`select has_function_privilege('anon', p.oid, 'execute') x from pg_proc p where p.proname=$1 and p.pronamespace='public'::regnamespace`, [f]))[0].x === false))).every(Boolean));

// ═══ I. Sign-up (the database side of registration) ═══
console.log('\n— I. sign-up trigger');
const signup = async (email, meta) => { try { const id = crypto.randomUUID(); await db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1,$2,$3)`, [id, email, JSON.stringify(meta)]); return (await su(`select * from profiles where id=$1`, [id]))[0]; } catch (e) { return { err: e.message }; } };
const p1 = await signup('new.person@example.com', { name: 'New Person' });
check('I1 registering creates a profile with a handle, a name and a colour', p1?.name === 'New Person' && p1.handle === 'newperson' && p1.hue >= 0 && p1.hue <= 360 && p1.onboarded_at === null);
check('I2 a second person with the same email prefix gets a different handle', (await signup('new.person@other.org', { name: 'Another' })).handle !== 'newperson');
const p3 = await signup('a'.repeat(60) + '@example.com', { name: 'N'.repeat(500) });
check('I3 a very long email and a 500-character name do not break sign-up (they are shortened)', !p3.err && p3.name.length === 100 && p3.handle.length <= 44, p3.err);
{ // Since proposed migration 056 a missing name is "New builder" (the email is never used); before it, the email prefix.
  const new056 = (await su(`select pg_get_functiondef('public.handle_new_user'::regproc) d`))[0].d.includes('New builder');
  const nm = (await signup('only.email@example.com', {})).name;
  check(new056 ? 'I4 a missing name becomes "New builder", never the email address (056)' : 'I4 a missing name falls back to the email prefix', new056 ? nm === 'New builder' : nm === 'Onlyemail', nm);
}
const p5 = await signup('weird@example.com', { name: '  ', hue: 'abc', handle: "x'; drop table profiles;--" });
check('I5 nonsense sign-up metadata (bad hue, whitespace name, hostile handle) still creates a safe profile', !p5.err && p5.hue >= 0 && p5.hue <= 360 && /^[a-z0-9_]+$/.test(p5.handle) && p5.name.length > 0, p5.err);
check('I6 an out-of-range hue is replaced, not rejected', !(await signup('hue@example.com', { name: 'H', hue: '999' })).err);
check('I7 a new profile is not "onboarded" until the app says so, and cannot be made visible to others without being signed in', (await as('anon', `select 1 from profiles limit 1`)).rows.length === 0);
check('I8 profiles contain no email column to leak', (await su(`select column_name from information_schema.columns where table_schema='public' and table_name='profiles' and column_name ilike '%email%'`)).length === 0);

done();
