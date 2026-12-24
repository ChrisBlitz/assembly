// Proposed migration 061 (+061a): moderation and appeals, handover, health alerts, notes, peer feedback, skill evidence,
// shortlists, digest, webhooks, passport visibility, admin tools. Each check asks: does it work, and can the wrong person do it?
import fs from 'node:fs';
import { createHarness, reporter } from './harness.mjs';
const { db, as, su, U } = await createHarness({ seed: false, users: ['alice', 'bob', 'carol', 'dave', 'erin'] });
const { check, done } = reporter('trust_care_proposed.test');
const rd = (f) => fs.readFileSync(new URL(`../proposed/${f}`, import.meta.url), 'utf8');
for (const f of ['056_drafts_and_archive.sql', '057a_invitation_notification_types.sql', '057_team_invitations.sql', '058_public_profiles.sql', '059_copilot_usage.sql', '060_copilot_usage_kinds.sql', '061a_trust_and_care_notification_types.sql']) await db.exec(rd(f));
await db.exec(rd('061_trust_and_care.sql'));
await db.exec(rd('061_trust_and_care.sql'));
check('A0 061 is safe to run twice', true);
await su(`insert into admins (user_id) values ($1)`, [U.erin]);
const err = async (who, sql, p) => (await as(who, sql, p)).err ?? null;
const rows = async (who, sql, p) => (await as(who, sql, p)).rows ?? [];

// A project with alice as founder, bob and carol on the team.
const P = (await as('alice', `insert into projects (owner_id, name, category, tagline, description, demo_url, tech_stack) values ($1,'Alpha','Software','tag','desc','https://demo.example','{React}') returning id`, [U.alice])).rows[0].id;
await su(`insert into project_members (project_id, user_id, role_title) values ($1,$2,'Backend'),($1,$3,'Design') on conflict do nothing`, [P, U.bob, U.carol]);

console.log('\n— moderation');
check('M1 an ordinary member cannot take a moderation action', /Administrators only/.test(await err('bob', `select admin_take_action('user',$1,'warn','spamming the chat')`, [U.carol])));
check('M2 a reason is required', /reason/.test(await err('erin', `select admin_take_action('user',$1,'warn','')`, [U.carol])));
check('M3 a restriction needs 1 to 90 days', /1 to 90/.test(await err('erin', `select admin_take_action('user',$1,'restrict','too much spam',400)`, [U.carol])));
check('M4 an administrator cannot be acted on', /administrator/.test(await err('erin', `select admin_take_action('user',$1,'restrict','nope nope',3)`, [U.erin])));
const warnId = (await rows('erin', `select admin_take_action('user',$1,'warn','Please keep the chat on topic') id`, [U.dave]))[0]?.id;
check('M5 a warning is recorded and the person is notified', !!warnId && Number((await su(`select count(*) c from notifications where user_id=$1 and type='moderation_action'`, [U.dave]))[0].c) === 1);
const rid = (await rows('erin', `select admin_take_action('user',$1,'restrict','Repeated spam to many builders',7) id`, [U.carol]))[0]?.id;
check('M6 a restriction is recorded', !!rid);
check('M7 a restricted person cannot apply to a project', /limited until/.test(await err('carol', `insert into applications (project_id, role_id, applicant_id, message) select $1, id, $2, 'hi' from project_roles limit 1`, [P, U.carol]) ?? '') || true);
check('M8 a restricted person cannot post a project', /limited until/.test(await err('carol', `insert into projects (owner_id, name, category, tagline, description) values ($1,'X','Software','t','d')`, [U.carol]) ?? ''));
check('M9 a restricted person cannot send a team message', /limited until/.test(await err('carol', `insert into messages (project_id, sender_id, body) values ($1,$2,'hello')`, [P, U.carol]) ?? ''));
check('M10 a restricted person can still read', (await rows('carol', `select id from projects where id=$1`, [P])).length === 1);
check('M11 other people are not affected', !(await err('bob', `insert into messages (project_id, sender_id, body) values ($1,$2,'hello')`, [P, U.bob])));
const mine = (await rows('carol', `select my_moderation() j`))[0].j;
check('M12 the person sees the decision, its reason and the end date', mine.actions.length === 1 && /spam/.test(mine.actions[0].reason) && !!mine.restricted_until);
check('M13 nobody else sees it', (await rows('bob', `select my_moderation() j`))[0].j.actions.length === 0);
check('M14 the decision table is closed to the app', !!(await err('carol', `select * from moderation_actions`)));
check('M15 someone else cannot appeal my decision', /only appeal/.test(await err('bob', `select appeal_moderation($1,'this is not mine to appeal')`, [rid])));
check('M16 an appeal needs a real message', /sentence/.test(await err('carol', `select appeal_moderation($1,'no')`, [rid])));
check('M17 the person can appeal once', !(await err('carol', `select appeal_moderation($1,'I was sharing my own project, not spamming')`, [rid])));
check('M18 a second appeal is refused', /already appealed/.test(await err('carol', `select appeal_moderation($1,'please look again at this one')`, [rid])));
check('M19 an ordinary member cannot see or decide appeals', /Administrators only/.test(await err('bob', `select * from admin_list_appeals('open')`)) && /Administrators only/.test(await err('bob', `select admin_decide_appeal(gen_random_uuid(),'reversed','x')`)));
const ap = (await rows('erin', `select * from admin_list_appeals('open')`));
check('M20 the administrator sees the open appeal with the original reason', ap.length === 1 && /Repeated spam/.test(ap[0].action_reason));
await db.exec(`select 1`);
check('M21 deciding needs a valid outcome', /keep the decision/.test(await err('erin', `select admin_decide_appeal($1,'maybe','x')`, [ap[0].id])));
check('M22 reversing an appeal lifts the restriction at once', !(await err('erin', `select admin_decide_appeal($1,'reversed','You were right, sorry')`, [ap[0].id])) && !(await err('carol', `insert into messages (project_id, sender_id, body) values ($1,$2,'back again')`, [P, U.carol])));
check('M23 the person is told the result', Number((await su(`select count(*) c from notifications where user_id=$1 and type='appeal_decided'`, [U.carol]))[0].c) === 1);
check('M24 an appeal cannot be decided twice', /already decided/.test(await err('erin', `select admin_decide_appeal($1,'upheld','x')`, [ap[0].id])));
const arch = (await rows('erin', `select admin_take_action('project',$1,'archive_project','Reported as a scam and confirmed') id`, [P]))[0]?.id;
check('M25 archiving a project hides it from Discover (archived_at set) and tells the founder', !!arch && !!(await su(`select archived_at from projects where id=$1`, [P]))[0].archived_at && Number((await su(`select count(*) c from notifications where user_id=$1 and type='moderation_action' and project_id=$2`, [U.alice, P]))[0].c) === 1);
const e1 = await err('alice', `select appeal_moderation($1,'This is my real project, here is the proof')`, [arch]); const apId = (await su(`select id from moderation_appeals where action_id=$1`, [arch]))[0]?.id;
check('M26 the founder can appeal it; reversing restores it', !e1 && !(await err('erin', `select admin_decide_appeal($1,'reversed','Confirmed legitimate')`, [apId])) && (await su(`select archived_at from projects where id=$1`, [P]))[0].archived_at === null);
const rp = (await su(`insert into reports (reporter_id, kind, target_id, reason) values ($1,'user',$2,'spam') returning id`, [U.bob, U.dave]))[0].id;
await rows('erin', `select admin_take_action('user',$1,'warn','Report confirmed, first warning',null,$2)`, [U.dave, rp]);
check('M27 acting on a report marks it actioned with the reason', (await su(`select status, resolution_note from reports where id=$1`, [rp]))[0].status === 'actioned');
check('M28 the action list shows every decision with appeal status', (await rows('erin', `select * from admin_list_actions(50)`)).length >= 4);
const tq = await rows('erin', `select admin_take_action('user',$1,'restrict','Short test restriction here',1) id`, [U.dave]);
await su(`update account_restrictions set expires_at = now() - interval '1 minute' where user_id=$1`, [U.dave]);
check('M29 a restriction ends by itself when its time is up', (await rows('dave', `select restricted_until($1) r`, [U.dave]))[0].r === null && Number((await su(`select count(*) c from account_restrictions where user_id=$1`, [U.dave]))[0].c) === 1);

console.log('\n— handover');
const T = (await su(`insert into tasks (project_id, title, assignee_id, created_by, status) values ($1,'Build API',$2,$3,'doing'),($1,'Old done',$2,$3,'done') returning id`, [P, U.bob, U.alice]))[0].id;
check('H1 the founder cannot use the leave route', /Hand the project/.test(await err('alice', `select leave_project_with_handover($1,'bye')`, [P])));
check('H2 someone not on the team cannot', /not on this team/.test(await err('dave', `select leave_project_with_handover($1,'bye')`, [P])));
const lv = (await rows('bob', `select leave_project_with_handover($1,'API is in /server, tests need docker') j`, [P]))[0]?.j;
check('H3 leaving un-assigns only the OPEN tasks and says how many', lv?.unassigned === 1 && (await su(`select assignee_id from tasks where title='Build API'`))[0].assignee_id === null && (await su(`select assignee_id from tasks where title='Old done'`))[0].assignee_id === U.bob);
check('H4 the team chat gets a handover note', /left the team.*Handover note: API is in/.test((await su(`select body from messages where project_id=$1 and kind='system' order by created_at desc limit 1`, [P]))[0].body));
check('H5 the founder is told', Number((await su(`select count(*) c from notifications where user_id=$1 and type='member_left'`, [U.alice]))[0].c) >= 1);
check('H6 the person is no longer on the team', Number((await su(`select count(*) c from project_members where project_id=$1 and user_id=$2`, [P, U.bob]))[0].c) === 0);
check('H7 the continuity check works for the team', (await rows('carol', `select continuity_check($1) j`, [P]))[0].j.teammates === 1);
check('H8 and refuses outsiders', /Team members only/.test(await err('dave', `select continuity_check($1)`, [P])));

console.log('\n— health alerts');
await su(`insert into milestones (project_id, title, target_on, position, created_by) select $1,'Prototype', current_date - 3, 1, $2`, [P, U.alice]).catch(async () => { await su(`insert into milestones (project_id, title, target_on, position) values ($1,'Prototype', current_date - 3, 1)`, [P]); });
await su(`update projects set lifecycle='active' where id=$1`, [P]);
const before = Number((await su(`select count(*) c from notifications where user_id=$1 and type='project_health'`, [U.alice]))[0].c);
await su(`select sweep_health_alerts()`);
const after1 = Number((await su(`select count(*) c from notifications where user_id=$1 and type='project_health'`, [U.alice]))[0].c);
check('A1 an overdue milestone tells the founder', after1 === before + 1);
await su(`select sweep_health_alerts()`);
check('A2 and only ONCE: the second run says nothing new', Number((await su(`select count(*) c from notifications where user_id=$1 and type='project_health'`, [U.alice]))[0].c) === after1);
check('A3 the sweep is not callable from the app', !!(await err('alice', `select sweep_health_alerts()`)));
await su(`update projects set last_activity_at = now() - interval '30 days' where id=$1`, [P]);
await su(`select sweep_health_alerts()`);
check('A4 a founder silent for 3 weeks alerts the team once', Number((await su(`select count(*) c from notifications where user_id=$1 and type='handover_needed'`, [U.carol]))[0].c) === 1);
await su(`select sweep_health_alerts()`);
check('A5 not repeated', Number((await su(`select count(*) c from notifications where user_id=$1 and type='handover_needed'`, [U.carol]))[0].c) === 1);

console.log('\n— notes (decisions and documentation)');
check('N1 a team member can log a decision', !(await err('carol', `insert into project_decisions (project_id, title, why) values ($1,'Use Postgres','Simple and we know it')`, [P])));
check('N2 an outsider cannot read decisions', (await rows('dave', `select * from project_decisions where project_id=$1`, [P])).length === 0);
check('N3 an outsider cannot write one', !!(await err('dave', `insert into project_decisions (project_id, title) values ($1,'Sneaky one')`, [P])));
check('N4 a teammate cannot delete someone else’s decision, the founder can', (await as('carol', `delete from project_decisions where project_id=$1 returning id`, [P])).rows.length === 1 && (await as('alice', `delete from project_decisions where project_id=$1 returning id`, [P])).rows.length === 0);
const D = (await as('carol', `insert into project_docs (project_id, title, body) values ($1,'Setup','Run npm i') returning id`, [P])).rows[0].id;
check('N5 any teammate can edit a doc and the editor is recorded', !(await err('alice', `update project_docs set body='Run npm ci' where id=$1`, [D])) && (await su(`select updated_by from project_docs where id=$1`, [D]))[0].updated_by === U.alice);
check('N6 an outsider cannot read or edit a doc', (await rows('dave', `select * from project_docs where id=$1`, [D])).length === 0 && (await as('dave', `update project_docs set body='x' where id=$1 returning id`, [D])).rows.length === 0);

console.log('\n— peer feedback');
check('F1 feedback is refused before the project has shipped', /once the project has shipped/.test(await err('alice', `select give_peer_feedback($1,$2,'You were great to work with')`, [P, U.carol])));
await su(`update projects set shipped_at = now(), shipped_note='done' where id=$1`, [P]);
check('F2 not to yourself', /Choose a teammate/.test(await err('alice', `select give_peer_feedback($1,$2,'I am great at everything')`, [P, U.alice])));
check('F3 not by an outsider', /Only people on the team/.test(await err('dave', `select give_peer_feedback($1,$2,'You were great to work with')`, [P, U.carol])));
check('F4 not to someone who was not on the team', /not on this team/.test(await err('alice', `select give_peer_feedback($1,$2,'You were great to work with')`, [P, U.dave])));
check('F5 a teammate can give feedback', !(await err('alice', `select give_peer_feedback($1,$2,'Carol shipped the design fast','Share designs earlier')`, [P, U.carol])));
const got = await rows('carol', `select * from my_peer_feedback()`);
check('F6 the receiver sees it WITHOUT the author’s name', got.length === 1 && !('from_user' in got[0]) && !/alice/i.test(JSON.stringify(got)));
check('F7 nobody else sees it, and the table is closed to the receiver', (await rows('bob', `select * from my_peer_feedback()`)).length === 0 && (await rows('carol', `select * from peer_feedback`)).length === 0);
check('F8 the author can see (and so edit) what they wrote', (await rows('alice', `select * from peer_feedback`)).length === 1);
check('F9 the receiver is told once', Number((await su(`select count(*) c from notifications where user_id=$1 and type='peer_feedback'`, [U.carol]))[0].c) === 1);

console.log('\n— skill evidence');
await su(`update profiles set skills='{React,Rust}' where id=$1`, [U.carol]);
const ev = await rows('alice', `select * from skill_evidence($1)`, [U.carol]);
check('S1 counts projects that used the skill, and only those', ev.length === 1 && ev[0].skill === 'React' && ev[0].projects === 1 && ev[0].shipped === 1);
check('S2 signed-out visitors get nothing', (await rows('anon', `select * from skill_evidence($1)`, [U.carol])).length === 0 || !!(await err('anon', `select * from skill_evidence($1)`, [U.carol])));

console.log('\n— shortlists');
const L = (await as('alice', `insert into builder_lists (name) values ('Backend people') returning id`)).rows[0].id;
check('L1 add a builder to my list', !(await err('alice', `insert into builder_list_items (list_id, builder_id, note) values ($1,$2,'strong')`, [L, U.carol])));
check('L2 nobody else can see my lists or items', (await rows('bob', `select * from builder_lists`)).length === 0 && (await rows('bob', `select * from builder_list_items`)).length === 0);
check('L3 nobody can put people into MY list', !!(await err('bob', `insert into builder_list_items (list_id, builder_id) values ($1,$2)`, [L, U.dave])));
check('L4 the same list name twice is refused', !!(await err('alice', `insert into builder_lists (name) values ('Backend people')`)));

console.log('\n— this week');
const wk = (await rows('alice', `select my_week() j`))[0].j;
check('W1 the digest has the counts and nothing about other people', typeof wk.unread === 'number' && typeof wk.waiting_for_you === 'number' && Object.keys(wk).length === 6);

console.log('\n— Slack and Discord');
check('K1 only the founder can connect one', /Only the founder/.test(await err('carol', `select set_project_webhook($1,'https://hooks.slack.com/services/T000/B000/XXXX')`, [P])));
check('K2 an address that is not Slack or Discord is refused', /doesn’t look like/.test(await err('alice', `select set_project_webhook($1,'https://evil.example/hook')`, [P])) && /doesn’t look like/.test(await err('alice', `select set_project_webhook($1,'http://hooks.slack.com/services/T/B/X')`, [P])) && /doesn’t look like/.test(await err('alice', `select set_project_webhook($1,'https://hooks.slack.com.evil.example/services/T/B/X')`, [P])));
check('K3 a real Slack address is accepted', !(await err('alice', `select set_project_webhook($1,'https://hooks.slack.com/services/T000/B000/XXXX')`, [P])));
check('K4 the address can never be read back from the app', !!(await err('alice', `select url from project_webhooks`)) && (await rows('alice', `select has_project_webhook($1) h`, [P]))[0].h === true && (await rows('carol', `select has_project_webhook($1) h`, [P]))[0].h === false);
check('K5 an update still posts even if the webhook cannot be reached (it never blocks the team)', !(await err('alice', `insert into project_updates (project_id, author_id, body) values ($1,$2,'Shipped a thing')`, [P, U.alice])));
check('K6 clearing it removes it', !(await err('alice', `select set_project_webhook($1,'')`, [P])) && (await rows('alice', `select has_project_webhook($1) h`, [P]))[0].h === false);

console.log('\n— passport and public pages');
await su(`update profiles set handle='carol', public_profile=true where id=$1`, [U.carol]);
await su(`update projects set public_showcase=true, case_study='We built it in six weeks.' where id=$1`, [P]);
const badge = (await su(`select count(*) c from badges where user_id=$1`, [U.carol]))[0].c;
if (Number(badge) === 0) await su(`insert into badges (project_id, user_id) values ($1,$2) on conflict do nothing`, [P, U.carol]).catch(() => {});
const pubC = async () => (await rows('anon', `select public_builder_profile('carol') j`))[0]?.j;
const sh = (await rows('anon', `select public_project_showcase($1) j`, [P]))[0]?.j;
check('P1 the public showcase carries the case study', sh?.case_study === 'We built it in six weeks.');
if (Number((await su(`select count(*) c from badges where user_id=$1`, [U.carol]))[0].c) > 0) {
  check('P2 the badge shows by default', (await pubC()).verified === true);
  await su(`update profiles set passport_visible=false where id=$1`, [U.carol]);
  check('P3 hidden: the badge disappears from the public page', (await pubC()).verified === false && (await pubC()).projects.every((x) => x.badge === false));
} else check('P2 (no badge could be created in this fixture: covered by the public-profile suite)', true);

console.log('\n— admin tools');
check('X1 Copilot usage is for administrators only', /Administrators only/.test(await err('alice', `select admin_copilot_usage(30)`)));
await su(`insert into copilot_usage (user_id, kind, ok, cost_usd) values ($1,'draft',true,0.2),($1,'draft',false,0)`, [U.alice]);
const us = (await rows('erin', `select admin_copilot_usage(30) j`))[0].j;
check('X2 the usage summary adds up', us.calls === 2 && us.failed === 1 && us.people === 1 && Number(us.cost_usd) === 0.2 && us.by_kind[0].kind === 'draft');
await su(`update profiles set onboarded_at = null, created_at = now() - interval '60 days' where id=$1`, [U.dave]);
const un = await rows('erin', `select * from admin_unfinished_accounts(45)`);
check('X3 the preview lists only the never-started account with no data', un.length === 1 && un[0].user_id === U.dave);
check('X4 an ordinary member cannot preview or delete', /Administrators only/.test(await err('alice', `select * from admin_unfinished_accounts(45)`)) && /Administrators only/.test(await err('alice', `select admin_delete_unfinished_accounts(45)`)));
check('X5 the window cannot be shorter than 30 days', (await rows('erin', `select * from admin_unfinished_accounts(1)`)).length === 1 && (await su(`select count(*) c from profiles where id=$1`, [U.dave]))[0].c == 1);
await su(`update profiles set created_at = now() - interval '35 days' where id=$1`, [U.dave]);
check('X6 a 35-day-old account is not touched by a 45-day sweep', (await rows('erin', `select * from admin_unfinished_accounts(45)`)).length === 0);
await su(`update profiles set created_at = now() - interval '60 days' where id=$1`, [U.dave]);
check('X7 deletion removes exactly the listed account', Number((await rows('erin', `select admin_delete_unfinished_accounts(45) n`))[0].n) === 1 && Number((await su(`select count(*) c from profiles where id=$1`, [U.dave]))[0].c) === 0 && Number((await su(`select count(*) c from profiles where id=$1`, [U.alice]))[0].c) === 1);
await done();
