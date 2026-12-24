// Stage 5: checks for the proposed migration 051 (supabase/proposed/051_feedback.sql), applied on top of the real migrations.
import fs from 'node:fs';
import { createHarness, reporter } from './harness.mjs';
const { db, as, su, U } = await createHarness({ seed: false, users: ['alice', 'bob', 'carol'] });
const { check, denied, done } = reporter('stage5_proposed.test');
await db.exec(fs.readFileSync(new URL('../proposed/051_feedback.sql', import.meta.url), 'utf8'));
await db.exec(fs.readFileSync(new URL('../proposed/051_feedback.sql', import.meta.url), 'utf8'));   // safe to run twice
check('FB0 the file can be run twice', true);

const send = (who, over = {}) => as(who, `insert into feedback (category, severity, message, route, contact_ok) values ($1,$2,$3,$4,$5) returning id`,
  [over.category ?? 'onboarding', over.severity ?? 'annoying', over.message ?? 'The skills step was confusing for me.', over.route ?? '/onboarding', over.contact_ok ?? false]);
check('FB1 a signed-in person can send feedback, and it is theirs', !(await send('alice')).err && (await su(`select user_id from feedback limit 1`))[0].user_id === U.alice);
check('FB2 nobody can send feedback as someone else', denied(await as('bob', `insert into feedback (user_id, category, message) values ($1,'other','Pretending to be alice here.')`, [U.alice])));
check('FB3 signed-out visitors cannot send', denied(await as('anon', `insert into feedback (user_id, category, message) values ($1,'other','Anonymous attempt at feedback.')`, [U.alice])));
check('FB4 you read only your own feedback', (await as('alice', `select 1 from feedback`)).rows.length === 1 && (await as('bob', `select 1 from feedback`)).rows.length === 0 && (await as('anon', `select 1 from feedback`)).rows.length === 0);
check('FB5 too short, too long, and unknown topics are refused', denied(await send('bob', { message: 'short' })) && denied(await send('bob', { message: 'x'.repeat(1001) })) && denied(await send('bob', { category: 'nonsense' })));
check('FB6 you cannot edit, delete or triage your own message', (await as('alice', `update feedback set status='done' returning id`)).rows.length === 0 && (await as('alice', `delete from feedback returning id`)).rows.length === 0);
check('FB7 you cannot pre-mark your own message as triaged or add an admin note', denied(await as('bob', `insert into feedback (category, message, status) values ('other','Trying to mark this as done already.','done')`)) && denied(await as('bob', `insert into feedback (category, message, admin_note) values ('other','Trying to write an admin note on it.','x')`)));
let blocked = 0; for (let i = 0; i < 12; i++) if ((await send('carol', { message: `Feedback number ${i} about the build tools.` })).err) blocked++;
check('FB8 sending a flood is limited (10 an hour)', blocked === 2, `blocked ${blocked}`);

check('FB9 ordinary people cannot read the summary or the list', denied(await as('alice', `select * from admin_feedback_summary(30)`)) && denied(await as('alice', `select * from admin_list_feedback('new')`)) && denied(await as('anon', `select * from admin_feedback_summary(30)`)));
await su(`insert into admins (user_id) values ($1)`, [U.bob]);
await as('alice', `insert into feedback (category, severity, message, contact_ok) values ('discovery','blocked','Nothing in Discover matched my skills at all.', true)`);
const sum = (await as('bob', `select * from admin_feedback_summary(30)`)).rows;
check('FB10 an administrator sees the summary, worst topics first', sum.length >= 2 && Number(sum[0].blocked_me) >= 1, JSON.stringify(sum.slice(0, 2)));
const list = (await as('bob', `select * from admin_list_feedback('new')`)).rows;
check('FB11 the list shows the sender\'s email only when they said you may contact them', list.some((r) => r.category === 'discovery' && r.contact_email === 'alice@test.dev') && list.filter((r) => r.category === 'onboarding').every((r) => r.contact_email === null), JSON.stringify(list.map((r) => [r.category, r.contact_email])));
// Table rights (hardening): only what the app needs. Row-level security still decides which rows.
const priv = async (role, p) => (await su(`select has_table_privilege('${role}','public.feedback','${p}') ok`))[0].ok;
check('FB13 signed-out visitors (anon) hold no right at all on the table', !(await priv('anon', 'select')) && !(await priv('anon', 'insert')) && !(await priv('anon', 'update')) && !(await priv('anon', 'delete')) && !(await priv('anon', 'truncate')));
check('FB14 signed-in people keep exactly insert and select, and lose update, delete and truncate', (await priv('authenticated', 'insert')) && (await priv('authenticated', 'select')) && !(await priv('authenticated', 'update')) && !(await priv('authenticated', 'delete')) && !(await priv('authenticated', 'truncate')));
await as('bob', `insert into feedback (category, message) values ('other', 'Bob sends one more message here.')`);
check('FB15 sending and reading your own still work after the hardening', !(await send('bob')).err && (await as('bob', `select id from feedback`)).rows.length >= 2);
check('FB16 update, delete and truncate are refused outright (not just filtered), even on your own row', denied(await as('bob', `update feedback set message = 'Edited message text here.'`)) && denied(await as('bob', `delete from feedback`)) && denied(await as('bob', `truncate feedback`)));
check('FB17 the admin functions still need a signed-in administrator: the editor (no signed-in user) is refused, a signed-in admin is not', (await su(`select * from admin_list_feedback('new')`).then(() => false, (e) => /Administrators only/.test(e.message))) && !(await as('bob', `select * from admin_list_feedback('new')`)).err);
check('FB18 the table owner (SQL editor) can still read and triage directly', (await su(`select count(*)::int c from feedback`))[0].c >= 1 && !!(await su(`update feedback set status='triaged', admin_note='ok' where id = (select id from feedback limit 1) returning id`)).length);
await as('alice', `select delete_my_account()`);
check('FB12 deleting the account deletes its feedback', (await su(`select count(*)::int c from feedback where user_id=$1`, [U.alice]))[0].c === 0);
done();
