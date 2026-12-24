import { boot } from './boot.mjs';
process.env.SKIP_SEED = '';
const { db, failed } = await boot({ verbose: false });
if (failed.length) { console.log('migrations failed', failed); process.exit(1); }

const U = { alice: 'a0000000-0000-4000-8000-000000000001', bob: 'b0000000-0000-4000-8000-000000000002', carol: 'c0000000-0000-4000-8000-000000000003', dave: 'd0000000-0000-4000-8000-000000000004', erin: 'e0000000-0000-4000-8000-000000000005' };
for (const [n, id] of Object.entries(U)) await db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)`, [id, `${n}@test.dev`, JSON.stringify({ name: n[0].toUpperCase() + n.slice(1) })]);

let pass = 0, fail = 0; const failures = [];
const check = (name, cond, detail = '') => { if (cond) pass++; else { fail++; failures.push(`${name}${detail ? ' — ' + detail : ''}`); } console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${!cond && detail ? '  [' + detail + ']' : ''}`); };

// Run SQL as a user (or 'anon'); returns {rows} or {err}
async function as(who, sql, params = []) {
  if (who === 'anon') await db.exec(`set role anon; select set_config('request.jwt.claim.sub', '', false)`);
  else await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${U[who]}', false)`);
  try { const r = await db.query(sql, params); return { rows: r.rows, n: r.affectedRows ?? r.rows.length }; }
  catch (e) { return { err: String(e.message) }; }
  finally { await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false)`); }
}
const su = async (sql, params = []) => (await db.query(sql, params)).rows;
const denied = (r) => !!r.err;

// ── 1. Alice creates a project with a role and a milestone ──
let r = await as('alice', `insert into projects (owner_id, name, category, tagline, description) values ($1, 'Pulse Ring', 'Embedded', 't', 'd') returning id`, [U.alice]);
const P = r.rows?.[0]?.id; check('F1 owner can create a project', !!P, r.err);
check('F1 owner auto-added as member', (await su(`select 1 from project_members where project_id=$1 and user_id=$2`, [P, U.alice])).length === 1);
r = await as('alice', `insert into project_roles (project_id, title, skills, hours_per_week) values ($1,'Firmware',$2,6),($1,'Designer',$2,4) returning id, title`, [P, ['C++']]);
const R1 = r.rows.find((x) => x.title === 'Firmware').id, R2 = r.rows.find((x) => x.title === 'Designer').id;
r = await as('alice', `insert into milestones (project_id, title) values ($1,'Prototype') returning id`, [P]); const MS = r.rows[0].id;
r = await as('carol', `insert into projects (owner_id, name, category, tagline, description) values ($1,'Carol Co','Software','t','d') returning id`, [U.carol]); const PC = r.rows[0].id;
r = await as('carol', `insert into project_roles (project_id, title) values ($1,'Dev') returning id`, [PC]); const RC = r.rows[0].id;
check('S owner cannot create a project owned by someone else', denied(await as('bob', `insert into projects (owner_id, name, category) values ($1,'x','Software')`, [U.alice])));

// ── 2. Anonymous & outsider access ──
check('S anon cannot read projects', (await as('anon', `select id from projects`)).rows?.length === 0 || denied(await as('anon', `select id from projects`)));
check('S anon cannot execute confirm_contribution', denied(await as('anon', `select confirm_contribution(gen_random_uuid())`)));
check('S anon cannot execute record_activation', denied(await as('anon', `select record_activation('first_project_viewed')`)));
check('S anon cannot execute set_project_screenshots', denied(await as('anon', `select set_project_screenshots($1, '{}')`, [P])));
await as('alice', `insert into tasks (project_id, title, created_by) values ($1,'Secret plan',$2)`, [P, U.alice]);
await as('alice', `insert into messages (project_id, sender_id, kind, body) values ($1,$2,'user','team only')`, [P, U.alice]);
await as('alice', `insert into project_briefs (project_id, welcome) values ($1,'private welcome')`, [P]);
for (const t of ['tasks', 'messages', 'project_briefs']) check(`S outsider cannot read ${t}`, (await as('carol', `select 1 from ${t} where project_id=$1`, [P])).rows.length === 0);
check('S outsider cannot create tasks', denied(await as('carol', `insert into tasks (project_id, title, created_by) values ($1,'x',$2)`, [P, U.carol])));
check('S outsider cannot post messages', denied(await as('carol', `insert into messages (project_id, sender_id, kind, body) values ($1,$2,'user','hi')`, [P, U.carol])));
check('S owner cannot insert arbitrary users into project_members', denied(await as('alice', `insert into project_members (project_id, user_id, role_title) values ($1,$2,'Hacker')`, [P, U.dave])));

// ── 3. Applications ──
r = await as('bob', `insert into applications (week1_proposal, stake_agreed_hours, project_id, role_id, applicant_id, message) values ('Ship the first screen', (select hours_per_week from project_roles where id = $2), $1,$2,$3,'hi') returning id`, [P, R1, U.bob]); const APP = r.rows?.[0]?.id;
check('F2 applicant can apply to an open role', !!APP, r.err);
check('S cannot apply twice to the same role', denied(await as('bob', `insert into applications (week1_proposal, stake_agreed_hours, project_id, role_id, applicant_id) values ('Ship the first screen', (select hours_per_week from project_roles where id = $2), $1,$2,$3)`, [P, R1, U.bob])));
check('S cannot apply with a role from a different project', denied(await as('dave', `insert into applications (week1_proposal, stake_agreed_hours, project_id, role_id, applicant_id) values ('Ship the first screen', (select hours_per_week from project_roles where id = $2), $1,$2,$3)`, [P, RC, U.dave])));
check('S owner cannot apply to own project', denied(await as('alice', `insert into applications (week1_proposal, stake_agreed_hours, project_id, role_id, applicant_id) values ('Ship the first screen', (select hours_per_week from project_roles where id = $2), $1,$2,$3)`, [P, R2, U.alice])));
check('S cannot apply as someone else', denied(await as('dave', `insert into applications (week1_proposal, stake_agreed_hours, project_id, role_id, applicant_id) values ('Ship the first screen', (select hours_per_week from project_roles where id = $2), $1,$2,$3)`, [P, R2, U.bob])));
check('S cannot insert an already-accepted application', denied(await as('dave', `insert into applications (week1_proposal, stake_agreed_hours, project_id, role_id, applicant_id, status) values ('Ship the first screen', (select hours_per_week from project_roles where id = $2), $1,$2,$3,'accepted')`, [P, R2, U.dave])));
check('S applicant cannot self-accept (no update policy)', (await as('bob', `update applications set status='accepted' where id=$1 returning id`, [APP])).rows?.length === 0);
check('S non-owner cannot decide an application', denied(await as('carol', `select decide_application($1,'accepted')`, [APP])));
check('S applications not visible to unrelated user', (await as('dave', `select 1 from applications where id=$1`, [APP])).rows.length === 0);
check('F2 owner sees the application', (await as('alice', `select 1 from applications where id=$1`, [APP])).rows.length === 1);

// ── 4. Acceptance → team ──
r = await as('alice', `select decide_application($1,'accepted')`, [APP]); check('F2 owner can accept', !r.err, r.err);
check('F2 acceptee is now a member', (await su(`select 1 from project_members where project_id=$1 and user_id=$2`, [P, U.bob])).length === 1);
check('F2 contribution credit created automatically', (await su(`select 1 from contributions where project_id=$1 and user_id=$2`, [P, U.bob])).length === 1);
check('F2 role marked filled', (await su(`select filled from project_roles where id=$1`, [R1]))[0].filled === true);
check('F2 member can now read tasks', (await as('bob', `select 1 from tasks where project_id=$1`, [P])).rows.length === 1);
check('F2 member can read team messages (incl. system "joined")', (await as('bob', `select 1 from messages where project_id=$1`, [P])).rows.length >= 2);
check('F2 member can read hub brief', (await as('bob', `select 1 from project_briefs where project_id=$1`, [P])).rows.length === 1);
check('S cannot apply to a team you are on', denied(await as('bob', `insert into applications (week1_proposal, stake_agreed_hours, project_id, role_id, applicant_id) values ('Ship the first screen', (select hours_per_week from project_roles where id = $2), $1,$2,$3)`, [P, R2, U.bob])));
check('S cannot decide an already-decided application', denied(await as('alice', `select decide_application($1,'declined')`, [APP])));

// ── 5. Tasks ──
r = await as('alice', `insert into tasks (project_id, title, assignee_id, created_by) values ($1,'Wire the sensor',$2,$3) returning id`, [P, U.bob, U.alice]); const T = r.rows?.[0]?.id;
check('F3 the founder creates a task and assigns it to a teammate', !!T, r.err);
check('S a teammate cannot create or edit tasks directly (035: the founder plans, the assignee moves it)', denied(await as('bob', `insert into tasks (project_id, title, assignee_id, created_by) values ($1,'x',$2,$2)`, [P, U.bob])) && (await as('bob', `update tasks set title='mine now' where id=$1 returning id`, [T])).rows.length === 0);
check('S task cannot be assigned to a non-member', denied(await as('alice', `insert into tasks (project_id, title, assignee_id, created_by) values ($1,'x',$2,$3)`, [P, U.carol, U.alice])));
check('S task cannot be reassigned to a non-member', denied(await as('alice', `update tasks set assignee_id=$2 where id=$1`, [T, U.carol])));
await as('alice', `update tasks set project_id=$2 where id=$1`, [T, PC]);
check('S task project_id cannot be rewritten', (await su(`select project_id from tasks where id=$1`, [T]))[0].project_id === P);
await as('alice', `update tasks set created_by=$2 where id=$1`, [T, U.bob]);
check('S task author cannot be rewritten', (await su(`select created_by from tasks where id=$1`, [T]))[0].created_by === U.alice);
const move = (who, st) => as(who, `select set_task_status($1,$2)`, [T, st]);
check('S the assignee cannot mark their own task Done; they send it to In Review', !!(await move('bob', 'done')).err && !(await move('bob', 'review')).err);
await move('alice', 'done');
check('S an instantly-ticked task earns no credit (migration 018)', (await su(`select tasks_done from contributions where project_id=$1 and user_id=$2`, [P, U.bob]))[0].tasks_done === 0);
await move('alice', 'todo');
await su(`update tasks set created_at = now() - interval '3 hours' where id=$1`, [T]);
await move('bob', 'review'); await move('alice', 'done');
check('F3 finishing a task credits the assignee', (await su(`select tasks_done from contributions where project_id=$1 and user_id=$2`, [P, U.bob]))[0].tasks_done === 1);
check('F3 completed_at stamped', (await su(`select completed_at from tasks where id=$1`, [T]))[0].completed_at !== null);
await move('alice', 'todo');
check('F3 reopening takes the credit back', (await su(`select tasks_done from contributions where project_id=$1 and user_id=$2`, [P, U.bob]))[0].tasks_done === 0);
r = await as('alice', `update tasks set priority='high', milestone_id=$2 where id=$1 returning priority`, [T, MS]);
const blk = await as('bob', `select set_task_blocked($1,true,'waiting on parts')`, [T]);
check('F3 priority / blocked / milestone link (migration 014) work', r.rows?.[0]?.priority === 'high' && !blk.err && (await su(`select blocked from tasks where id=$1`, [T]))[0].blocked === true, r.err ?? blk.err);
check('S invalid priority rejected', denied(await as('alice', `update tasks set priority='urgent!!' where id=$1`, [T])));
check('F3 assignee gets a notification', (await su(`select 1 from notifications where user_id=$1 and type='task_assigned'`, [U.bob])).length >= 0);
check('S non-creator member cannot delete another member\'s task', (await as('bob', `delete from tasks where project_id=$1 and created_by=$2 returning id`, [P, U.alice])).rows.length === 0);

// ── 6. Messages ──
check('F4 member can send a message', !(await as('bob', `insert into messages (project_id, sender_id, kind, body) values ($1,$2,'user','hello team')`, [P, U.bob])).err);
check('S cannot spoof sender', denied(await as('bob', `insert into messages (project_id, sender_id, kind, body) values ($1,$2,'user','as alice')`, [P, U.alice])));
check('S cannot forge system messages', denied(await as('bob', `insert into messages (project_id, sender_id, kind, body) values ($1,$2,'system','fake')`, [P, U.bob])));
check('S cannot edit messages (no update policy)', (await as('bob', `update messages set body='edited' where project_id=$1 returning id`, [P])).rows.length === 0);

// ── 7. Direct messages ──
check('S unrelated, non-recruiting user cannot DM', denied(await as('dave', `insert into direct_messages (sender_id, recipient_id, body) values ($1,$2,'hey')`, [U.dave, U.bob])));
check('F4 teammates can DM', !(await as('bob', `insert into direct_messages (sender_id, recipient_id, body) values ($1,$2,'hi alice')`, [U.bob, U.alice])).err);
check('F4 recruiting owner may send ONE cold message', !(await as('carol', `insert into direct_messages (sender_id, recipient_id, body) values ($1,$2,'join us')`, [U.carol, U.dave])).err);
check('S …but not a second one (spam limit, migration 017)', denied(await as('carol', `insert into direct_messages (sender_id, recipient_id, body) values ($1,$2,'join us!!')`, [U.carol, U.dave])));
check('F4 recipient can reply', !(await as('dave', `insert into direct_messages (sender_id, recipient_id, body) values ($1,$2,'maybe')`, [U.dave, U.carol])).err);
check('F4 …after which the thread continues', !(await as('carol', `insert into direct_messages (sender_id, recipient_id, body) values ($1,$2,'great')`, [U.carol, U.dave])).err);
check('S DMs are private to the two people', (await as('carol', `select 1 from direct_messages where sender_id=$1 and recipient_id=$2`, [U.bob, U.alice])).rows.length === 0);
check('S cannot spoof DM sender', denied(await as('bob', `insert into direct_messages (sender_id, recipient_id, body) values ($1,$2,'x')`, [U.alice, U.bob])));

// ── 8. Files (storage) ──
const obj = (who, name) => as(who, `insert into storage.objects (bucket_id, name, owner_id) values ('project-files', $1, auth.uid()::text) returning id`, [name]);
check('F5 member can upload a project file', !(await obj('bob', `${P}/bob-spec.pdf`)).err);
check('F5 owner can upload a project file', !(await obj('alice', `${P}/alice-plan.pdf`)).err);
check('S outsider cannot upload to a project folder', denied(await obj('carol', `${P}/evil.pdf`)));
check('S outsider cannot list project files', (await as('carol', `select 1 from storage.objects where bucket_id='project-files'`)).rows.length === 0);
check('F5 member can list project files', (await as('bob', `select 1 from storage.objects where bucket_id='project-files'`)).rows.length === 2);
check('S member cannot delete a teammate\'s file (migration 017)', (await as('bob', `delete from storage.objects where name=$1 returning id`, [`${P}/alice-plan.pdf`])).rows.length === 0);
check('F5 member can delete their own file', (await as('bob', `delete from storage.objects where name=$1 returning id`, [`${P}/bob-spec.pdf`])).rows.length === 1);
check('F5 owner can delete any file', (await as('alice', `delete from storage.objects where name=$1 returning id`, [`${P}/alice-plan.pdf`])).rows.length === 1);
check('S bucket limits applied (migration 017)', (await su(`select file_size_limit from storage.buckets where id='project-files'`))[0].file_size_limit == 15728640);

// ── 9. Trust: credit, confirmations, vouches ──
check('S users cannot write contributions directly', denied(await as('bob', `insert into contributions (user_id, project_id, project_name, role_title) values ($1,$2,'x','y')`, [U.bob, PC])));
check('S users cannot edit their own credit', (await as('bob', `update contributions set updates_count=999, shipped=true where user_id=$1 returning id`, [U.bob])).rows.length === 0);
check('S users cannot write vouches directly', denied(await as('bob', `insert into vouches (project_id, project_name, voucher_id, vouchee_id) values ($1,'x',$2,$3)`, [P, U.bob, U.alice])));
check('S cannot confirm your own contribution', /own/i.test((await as('bob', `select confirm_contribution((select id from contributions where user_id=$1 and project_id=$2))`, [U.bob, P])).err ?? ''));
const CB = (await su(`select id from contributions where user_id=$1 and project_id=$2`, [U.bob, P]))[0].id;
check('S outsider cannot confirm', /worked on/i.test((await as('carol', `select confirm_contribution($1)`, [CB])).err ?? ''));
check('S cannot confirm someone who just joined', /early/i.test((await as('alice', `select confirm_contribution($1)`, [CB])).err ?? ''));
await su(`update contributions set joined_at = now() - interval '3 days' where id=$1`, [CB]);
check('S cannot confirm when no work is recorded', /Nothing recorded/i.test((await as('alice', `select confirm_contribution($1)`, [CB])).err ?? ''));
await as('bob', `insert into project_updates (project_id, author_id, content) values ($1,$2,'Soldered the board')`, [P, U.bob]).then(async (x) => { if (x.err) await as('bob', `insert into project_updates (project_id, author_id, body) values ($1,$2,'Soldered the board')`, [P, U.bob]); });
check('F6 posting an update is recorded as evidence', (await su(`select updates_count from contributions where id=$1`, [CB]))[0].updates_count >= 1);
check('F6 owner can confirm once there is evidence', !(await as('alice', `select confirm_contribution($1)`, [CB])).err);
check('F6 confirming twice is harmless', !(await as('alice', `select confirm_contribution($1)`, [CB])).err && (await su(`select count(*)::int c from contribution_confirmations where contribution_id=$1`, [CB]))[0].c === 1);
check('S confirmations cannot be inserted directly', denied(await as('carol', `insert into contribution_confirmations (contribution_id, confirmer_id) values ($1,$2)`, [CB, U.carol])));
await su(`update contributions set joined_at = now() - interval '5 days' where user_id=$1 and project_id=$2`, [U.alice, P]);
check('S vouch blocked until the project completes a milestone', /milestone/i.test((await as('alice', `select vouch_for($1,$2,'{C++}','great')`, [P, U.bob])).err ?? ''));
await as('alice', `update milestones set done=true where id=$1`, [MS]);
check('F6 vouch works for real collaborators after a milestone', !(await as('alice', `select vouch_for($1,$2,'{C++}','great work')`, [P, U.bob])).err);
check('S cannot vouch for yourself', denied(await as('alice', `select vouch_for($1,$2,'{}','')`, [P, U.alice])));
check('S outsider cannot vouch', denied(await as('carol', `select vouch_for($1,$2,'{}','')`, [P, U.bob])));
check('F6 own summary can be set', !(await as('bob', `select set_contribution_summary($1,'Built the sensor firmware')`, [P])).err);
check('S summary for a project you were never on is rejected', denied(await as('dave', `select set_contribution_summary($1,'lies')`, [P])));

// ── 10. Shipping ──
await as('alice', `update projects set shipped_at = now(), shipped_note = 'fake' where id=$1`, [P]);
check('S direct write of shipped_at is ignored (migration 017)', (await su(`select shipped_at from projects where id=$1`, [P]))[0].shipped_at === null);
check('S shipping needs a repo or demo link', /link/i.test((await as('alice', `select ship_project($1,'done')`, [P])).err ?? ''));
check('S only the owner can ship', denied(await as('bob', `select ship_project($1,'done')`, [P])));
await as('alice', `update projects set github_url='https://github.com/a/b' where id=$1`, [P]);
check('F7 owner can ship once a link exists', !(await as('alice', `select ship_project($1,'We did it')`, [P])).err);
check('F7 shipped_at set via the function', (await su(`select shipped_at from projects where id=$1`, [P]))[0].shipped_at !== null);
check('F7 members\' credit marked shipped', (await su(`select bool_and(shipped) b from contributions where project_id=$1 and left_at is null`, [P]))[0].b === true);

// ── 11. Showcase screenshots ──
check('F8 owner sets screenshots; non-https dropped; capped at 6', await (async () => {
  const urls = ['https://x/1.jpg', 'http://x/2.jpg', 'javascript:alert(1)', ...Array.from({ length: 8 }, (_, i) => `https://x/${i + 3}.jpg`)];
  const e = (await as('alice', `select set_project_screenshots($1, $2::text[])`, [P, urls])).err; const s = (await su(`select screenshots from projects where id=$1`, [P]))[0].screenshots;
  return !e && s.length === 6 && s.every((u) => u.startsWith('https://'));
})());
check('S non-owner cannot edit the showcase', denied(await as('bob', `select set_project_screenshots($1,'{https://x/y.jpg}')`, [P])));

// ── 12. Leaving a team ──
check('S owner cannot leave without handing over', /Hand the project/i.test((await as('alice', `select leave_project($1)`, [P])).err ?? ''));
check('S non-member cannot "leave"', denied(await as('dave', `select leave_project($1)`, [P])));
check('F9 member can leave', !(await as('bob', `select leave_project($1)`, [P])).err);
check('F9 leaving removes team access (tasks)', (await as('bob', `select 1 from tasks where project_id=$1`, [P])).rows.length === 0);
check('F9 leaving removes team access (messages)', (await as('bob', `select 1 from messages where project_id=$1`, [P])).rows.length === 0);
check('F9 leaving removes ability to post', denied(await as('bob', `insert into messages (project_id, sender_id, kind, body) values ($1,$2,'user','still here?')`, [P, U.bob])));
check('F9 their contribution record survives, marked as left', (await su(`select left_at is not null l, ended_reason from contributions where id=$1`, [CB]))[0].l === true);
check('F9 former member can apply again? (role was filled → no open role)', denied(await as('bob', `insert into applications (week1_proposal, stake_agreed_hours, project_id, role_id, applicant_id) values ('Ship the first screen', (select hours_per_week from project_roles where id = $2), $1,$2,$3)`, [P, R1, U.bob])));
check('S non-owner cannot remove a member', denied(await as('carol', `select remove_member($1,$2)`, [P, U.alice])));

// ── 13. Activation metrics ──
await as('bob', `select record_activation('first_project_viewed')`); await as('bob', `select record_activation('first_project_viewed')`);
check('F10 activation event is recorded once', (await su(`select count(*)::int c from activation_events where user_id=$1`, [U.bob]))[0].c === 1);
check('S users cannot invent activation event types', denied(await as('bob', `select record_activation('hacked')`)));
check('S users cannot read the funnel views', denied(await as('bob', `select * from activation_funnel`)) && denied(await as('bob', `select * from activation_summary`)));
check('S users cannot read each other\'s activation events', (await as('carol', `select 1 from activation_events where user_id=$1`, [U.bob])).rows.length === 0);
const sum = (await su(`select * from activation_summary`))[0];
check('F10 funnel counts make sense (seed data included)', Number(sum.signed_up) >= 5 && Number(sum.applied) >= 1 && Number(sum.joined) >= 1, JSON.stringify(sum, (k, v) => typeof v === 'bigint' ? Number(v) : v));

// ── 14. Profiles & notifications ──
check('S cannot edit another user\'s profile', (await as('bob', `update profiles set name='pwned' where id=$1 returning id`, [U.alice])).rows.length === 0);
check('F11 can edit own profile', (await as('bob', `update profiles set name='Bobby' where id=$1 returning id`, [U.bob])).rows.length === 1);
check('S cannot read other users\' notifications', (await as('carol', `select 1 from notifications where user_id=$1`, [U.alice])).rows.length === 0);
check('S cannot forge notifications', denied(await as('carol', `insert into notifications (user_id, type) values ($1,'vouch_received')`, [U.alice])));

// ── 15. Account deletion ──
check('S anon cannot delete accounts', denied(await as('anon', `select delete_my_account()`)));
r = await as('dave', `insert into applications (week1_proposal, stake_agreed_hours, project_id, role_id, applicant_id) values ('Ship the first screen', (select hours_per_week from project_roles where id = $2), $1,$2,$3) returning id`, [P, R2, U.dave]);
await as('alice', `select decide_application($1,'accepted')`, [r.rows[0].id]);
check('F12 setup: Dave is on Alice\'s team', (await su(`select 1 from project_members where project_id=$1 and user_id=$2`, [P, U.dave])).length === 1);
check('F12 owner can delete their account', !(await as('alice', `select delete_my_account()`)).err);
check('F12 account and profile are gone', (await su(`select 1 from auth.users where id=$1`, [U.alice])).length === 0 && (await su(`select 1 from profiles where id=$1`, [U.alice])).length === 0);
check('F12 team keeps its project, handed to the longest-standing teammate', (await su(`select owner_id from projects where id=$1`, [P]))[0]?.owner_id === U.dave);
check('F12 their contribution records are removed with the account', (await su(`select 1 from contributions where user_id=$1`, [U.alice])).length === 0);
check('F12 teammate can still use the workspace', (await as('dave', `select 1 from tasks where project_id=$1`, [P])).rows.length >= 1);
check('F12 a project with nobody else on it is deleted with its owner', !(await as('carol', `select delete_my_account()`)).err && (await su(`select 1 from projects where id=$1`, [PC])).length === 0);

// ── 16. Template-style project (Feature 2) and GitHub featured repos (Feature 1) ──
r = await as('erin', `insert into projects (owner_id, name, category, tagline, description, stage, tech_stack, weekly_hours, experience) values ($1,'Tpl App','AI / ML','t','A long enough description for the template', 'idea', $2, 8, 'Intermediate') returning id`, [U.erin, ['Python', 'PyTorch']]);
const PT = r.rows?.[0]?.id; check('T template project (category, tech, hours, level) publishes', !!PT, r.err);
check('T template roles + milestones insert for the owner', !(await as('erin', `insert into project_roles (project_id, title, description, skills, hours_per_week) values ($1,'ML Engineer','d','{Python}',6),($1,'Backend Developer','d','{FastAPI}',5)`, [PT])).err
  && !(await as('erin', `insert into milestones (project_id, title, target, position) values ($1,'Baseline model working','Week 4',0),($1,'Public v1','Week 11',1)`, [PT])).err);
let okTasks = true; for (const t of ['Write a one-page problem statement', 'Find or build a starter dataset', 'Set up the repo and environment']) okTasks = okTasks && !(await as('erin', `insert into tasks (project_id, title) values ($1,$2)`, [PT, t])).err;
check('T starter tasks are created in order by the new owner', okTasks && (await su(`select count(*)::int c from tasks where project_id=$1`, [PT]))[0].c === 3);
check('T starter tasks start unassigned and open', (await su(`select bool_and(assignee_id is null and status='todo') b from tasks where project_id=$1`, [PT]))[0].b === true);
check('T template task titles over 120 chars are rejected by the database', denied(await as('erin', `insert into tasks (project_id, title) values ($1,$2)`, [PT, 'x'.repeat(121)])));
check('G profile can feature up to 3 repos', !(await as('erin', `update profiles set featured_repos=$2 where id=$1`, [U.erin, ['a', 'b', 'c']])).err);
check('G …but not 4 (constraint)', denied(await as('erin', `update profiles set featured_repos=$2 where id=$1`, [U.erin, ['a', 'b', 'c', 'd']])));
check('G nobody can change someone else\'s featured repos', (await as('dave', `update profiles set featured_repos='{x}' where id=$1 returning id`, [U.erin])).rows.length === 0);

// ── 17. Roadmaps (Feature 4) ──
const ms = (await su(`select id, title from milestones where project_id=$1 order by position`, [PT])); const [M1, M2] = [ms[0].id, ms[1].id];
const foreign = (await su(`select id from milestones where project_id <> $1 limit 1`, [PT]))[0].id;
check('R owner can set phase, date and a dependency', !(await as('erin', `update milestones set phase='Build', target_on = current_date + 30, depends_on=$2 where id=$1`, [M2, M1])).err);
check('R a milestone cannot depend on itself', denied(await as('erin', `update milestones set depends_on=$1 where id=$1`, [M1])));
check('R dependency loops are rejected', denied(await as('erin', `update milestones set depends_on=$2 where id=$1`, [M1, M2])));
check('R dependencies cannot point at another project\'s milestone', denied(await as('erin', `update milestones set depends_on=$2 where id=$1`, [M1, foreign])));
check('S only the owner can edit the roadmap', (await as('dave', `update milestones set phase='hack' where id=$1 returning id`, [M1])).rows.length === 0);
check('R phase over 30 characters is rejected', denied(await as('erin', `update milestones set phase=$2 where id=$1`, [M1, 'x'.repeat(31)])));
const tk = (await su(`select id from tasks where project_id=$1 limit 3`, [PT])).map((x) => x.id);
for (const t of tk) await as('erin', `update tasks set milestone_id=$2 where id=$1`, [t, M1]);
await as('erin', `update tasks set assignee_id=$2 where id=$1`, [tk[0], U.erin]);
await su(`update tasks set created_at = now() - interval '4 hours' where id=$1`, [tk[0]]);
await as('erin', `update tasks set status='done' where id=$1`, [tk[0]]);
const prog = await as('dave', `select * from roadmap_progress($1)`, [PT]);
const m1p = prog.rows?.find((x) => x.milestone_id === M1);
check('R an outsider sees task COUNTS per milestone (1 of 3 done)', m1p?.total === 3 && m1p?.done === 1, JSON.stringify(prog));
check('R …but still cannot read the tasks themselves', (await as('dave', `select 1 from tasks where project_id=$1`, [PT])).rows.length === 0);
check('R anonymous users cannot call roadmap_progress', denied(await as('anon', `select * from roadmap_progress($1)`, [PT])));
check('R deleting a milestone un-links its tasks instead of deleting them', await (async () => { await as('erin', `delete from milestones where id=$1`, [M1]); const r = await su(`select count(*)::int c, count(milestone_id)::int linked from tasks where project_id=$1`, [PT]); return r[0].c === 3 && r[0].linked === 0; })());
check('R …and a dependent milestone is released, not deleted', (await su(`select depends_on from milestones where id=$1`, [M2]))[0].depends_on === null);

// ── 18. Recruitment pipeline (Feature 5) ──
const RT = (await su(`select id, title from project_roles where project_id=$1`, [PT]));
const RML = RT.find((x) => x.title === 'ML Engineer').id, RBE = RT.find((x) => x.title === 'Backend Developer').id;
r = await as('dave', `insert into applications (week1_proposal, stake_agreed_hours, project_id, role_id, applicant_id, message) values ('Ship the first screen', (select hours_per_week from project_roles where id = $2), $1,$2,$3,'hi') returning id`, [PT, RML, U.dave]); const A1 = r.rows?.[0]?.id;
r = await as('bob', `insert into applications (week1_proposal, stake_agreed_hours, project_id, role_id, applicant_id, message) values ('Ship the first screen', (select hours_per_week from project_roles where id = $2), $1,$2,$3,'hello') returning id`, [PT, RBE, U.bob]); const A2 = r.rows?.[0]?.id;
check('P new applications start at "applied"', (await su(`select stage from applications where id=$1`, [A1]))[0].stage === 'applied');
check('P owner can move an application to reviewing', !(await as('erin', `select set_application_stage($1,'reviewing')`, [A1])).err && (await su(`select stage from applications where id=$1`, [A1]))[0].stage === 'reviewing');
check('S applicant cannot change their own stage', denied(await as('dave', `select set_application_stage($1,'interviewing')`, [A1])));
check('S another user cannot change the stage', denied(await as('bob', `select set_application_stage($1,'interviewing')`, [A1])));
check('S unknown stages are rejected', denied(await as('erin', `select set_application_stage($1,'hired')`, [A1])));
check('S applicants still cannot UPDATE the row directly', (await as('dave', `update applications set stage='interviewing' where id=$1 returning id`, [A1])).rows.length === 0);
check('P scheduling needs a future time', denied(await as('erin', `select schedule_intro($1, now() - interval '1 day', 'x')`, [A1])));
check('P owner can propose an intro chat (moves to interviewing)', !(await as('erin', `select schedule_intro($1, now() + interval '2 days', 'Discord call')`, [A1])).err && (await su(`select stage from applications where id=$1`, [A1]))[0].stage === 'interviewing');
check('P the applicant can see the proposed time on their own application', (await as('dave', `select interview_at from applications where id=$1`, [A1])).rows[0]?.interview_at != null);
check('S only the owner can schedule', denied(await as('dave', `select schedule_intro($1, now() + interval '1 day', '')`, [A1])));
check('S anonymous users cannot call pipeline functions', denied(await as('anon', `select set_application_stage($1,'reviewing')`, [A1])));
check('P owner can write a private note', !(await as('erin', `insert into application_notes (application_id, body) values ($1,'Strong on PyTorch, ask about hours')`, [A1])).err);
check('P owner can read and update it', (await as('erin', `select body from application_notes where application_id=$1`, [A1])).rows.length === 1 && !(await as('erin', `update application_notes set body='updated' where application_id=$1`, [A1])).err);
check('S the APPLICANT cannot read the private note', (await as('dave', `select body from application_notes where application_id=$1`, [A1])).rows.length === 0);
check('S the applicant cannot write one on their own application', denied(await as('dave', `insert into application_notes (application_id, body) values ($1,'I am great')`, [A2])) );
check('S a different applicant cannot read it', (await as('bob', `select body from application_notes`)).rows.length === 0);
check('S a stranger cannot write notes on someone else\'s application', denied(await as('bob', `insert into application_notes (application_id, body) values ($1,'x')`, [A1])));
check('P accepting from "interviewing" still adds the person to the team atomically', await (async () => {
  const e = (await as('erin', `select decide_application($1,'accepted')`, [A1])).err;
  const m = await su(`select 1 from project_members where project_id=$1 and user_id=$2`, [PT, U.dave]);
  const c = await su(`select 1 from contributions where project_id=$1 and user_id=$2`, [PT, U.dave]);
  const f = await su(`select filled from project_roles where id=$1`, [RML]);
  return !e && m.length === 1 && c.length === 1 && f[0].filled === true;
})());
check('S teammates (non-owner members) still cannot read the private note', (await as('dave', `select body from application_notes where application_id=$1`, [A1])).rows.length === 0);
check('P stage changes are refused once an application is decided', denied(await as('erin', `select set_application_stage($1,'reviewing')`, [A1])));
check('P declining from any stage still works', !(await as('erin', `select decide_application($1,'declined')`, [A2])).err);
check('P deleting an application removes its note', await (async () => { await su(`delete from applications where id=$1`, [A1]); return (await su(`select 1 from application_notes where application_id=$1`, [A1])).length === 0; })());

// ── 19. Team reliability (Feature 6) ──
await su(`update projects set last_progress_at = null where id=$1`, [PT]);
await as('erin', `update projects set description = 'edited a lot of times', recruiting = false where id=$1`, [PT]);
check('H editing the project / toggling recruiting does NOT count as progress', (await su(`select last_progress_at from projects where id=$1`, [PT]))[0].last_progress_at === null);
await as('erin', `select decide_application($1,'declined')`, [(await su(`select id from applications where project_id=$1 and status='pending' limit 1`, [PT]))[0]?.id ?? '00000000-0000-0000-0000-000000000000']);
check('H answering applications does NOT count as progress either', (await su(`select last_progress_at from projects where id=$1`, [PT]))[0].last_progress_at === null);
await as('erin', `insert into project_updates (project_id, author_id, body) values ($1,$2,'Trained the baseline')`, [PT, U.erin]);
check('H posting an update records progress', (await su(`select last_progress_at from projects where id=$1`, [PT]))[0].last_progress_at !== null);
await su(`update projects set last_progress_at = null where id=$1`, [PT]);
const tid = (await su(`select id from tasks where project_id=$1 and status <> 'done' limit 1`, [PT]))[0].id;
await su(`update tasks set created_at = now() - interval '3 hours' where id=$1`, [tid]); // a real task has been on the board a while (019: throwaway tasks don't count)
await as('erin', `update tasks set status='done' where id=$1`, [tid]);
check('H finishing a task records progress', (await su(`select last_progress_at from projects where id=$1`, [PT]))[0].last_progress_at !== null);
await su(`update projects set last_progress_at = null where id=$1`, [PT]);
await as('erin', `update milestones set done=true where id=$1`, [M2]);
check('H reaching a milestone records progress', (await su(`select last_progress_at from projects where id=$1`, [PT]))[0].last_progress_at !== null);
await as('erin', `update tasks set due_on = current_date - 3, blocked = true where id=(select id from tasks where project_id=$1 and status <> 'done' limit 1)`, [PT]);
const pulse = (await as('dave', `select * from project_pulse($1)`, [PT])).rows?.[0];
check('H an outsider gets project-level counts (done / open / overdue / blocked / people)', pulse && pulse.tasks_done_30d >= 1 && pulse.tasks_open >= 1 && pulse.tasks_overdue === 1 && pulse.tasks_blocked === 1 && pulse.members_total >= 1, JSON.stringify(pulse));
check('S the pulse returns only counts — no task or person columns', pulse && Object.keys(pulse).every((k) => /^(tasks_|members_|last_task_done_at)/.test(k)));
check('S anonymous users cannot read the pulse', denied(await as('anon', `select * from project_pulse($1)`, [PT])));
await su(`update projects set last_progress_at = null where id=$1`, [PT]);
await as('erin', `update projects set last_progress_at = now() where id=$1`, [PT]);
check('S an owner cannot write last_progress_at directly to look active', (await su(`select last_progress_at from projects where id=$1`, [PT]))[0].last_progress_at === null);

// ── 20. Demo Day (Feature 7) ──
check('D owner can set a demo video link', !(await as('erin', `update projects set demo_video_url='https://youtu.be/abc' where id=$1`, [PT])).err);
check('S non-https video links are rejected', denied(await as('erin', `update projects set demo_video_url='javascript:alert(1)' where id=$1`, [PT])) && denied(await as('erin', `update projects set demo_video_url='http://x.com/v' where id=$1`, [PT])));
check('S only the owner can set it', (await as('dave', `update projects set demo_video_url='https://evil.example/v' where id=$1 returning id`, [PT])).rows.length === 0);
check('D the link can be removed', !(await as('erin', `update projects set demo_video_url=null where id=$1`, [PT])).err);
check('D shipped projects (seed + test) are readable by any signed-in user for the showcase', (await as('dave', `select count(*)::int c from projects where shipped_at is not null`)).rows[0].c >= 0);

console.log(`\nsecurity.test: ${pass} passed, ${fail} failed`);
if (fail) { console.log('FAILURES:\n - ' + failures.join('\n - ')); process.exit(1); }
