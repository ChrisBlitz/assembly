// Proposed migration 055 (supabase/proposed/055_review_note_in_notification.sql), applied here on top of the real migrations:
// sending a task for review with a note puts the note in the founder's notification; everything else about moving tasks is unchanged.
import fs from 'node:fs';
import { createHarness, reporter } from './harness.mjs';
const { db, as, su, U } = await createHarness({ seed: false, users: ['alice', 'bob', 'carol', 'erin'] });
const { check, done } = reporter('review_note_proposed.test');
if (process.env.WITHOUT_055 !== '1') await db.exec(fs.readFileSync(new URL('../proposed/055_review_note_in_notification.sql', import.meta.url), 'utf8'));   // WITHOUT_055=1 runs the same checks on the old database (the note checks must fail)

const P = (await as('alice', `insert into projects (owner_id, name, category, tagline, description) values ($1,'Review Note','Software','A review note test','Tasks go to review with a note.') returning id`, [U.alice])).rows[0].id;
await su(`insert into project_members (project_id, user_id, role_title) values ($1,$2,'Frontend'),($1,$3,'Backend') on conflict do nothing`, [P, U.bob, U.carol]);
const task = async (title, assignee) => (await as('alice', `insert into tasks (project_id, title, assignee_id) values ($1,$2,$3) returning id`, [P, title, U[assignee]])).rows[0].id;
const T1 = await task('Quiz screen layout', 'bob'), T2 = await task('Notes upload', 'bob'), T3 = await task('Magic link', 'carol'), T4 = await task('Blank note', 'bob');
const detail = async (title) => (await su(`select detail from notifications where user_id=$1 and type='task_in_review' and detail like $2 order by created_at desc limit 1`, [U.alice, `${title}%`]))[0]?.detail;
const status = async (id) => (await su(`select status from tasks where id=$1`, [id]))[0].status;
const NOTE = 'Built the quiz screen: one question at a time, with a progress bar and the score at the end.';

console.log('\n— a note goes into the founder’s notification');
const r1 = await as('bob', `select set_task_status($1,'review',$2)`, [T1, NOTE]);
check('N1 bob sends his task for review with a note: it moves to In Review', !r1.err && (await status(T1)) === 'review', r1.err);
check('N2 the founder is notified, and the detail is the task title, a line break, then the note', (await detail('Quiz screen layout')) === `Quiz screen layout\n${NOTE}`, await detail('Quiz screen layout'));
check('N3 only the founder is notified (not bob, not carol)', (await su(`select user_id from notifications where type='task_in_review' and detail like 'Quiz screen layout%'`)).every((r) => r.user_id === U.alice));

console.log('\n— the old two-argument call still works');
const r2 = await as('bob', `select set_task_status($1,'review')`, [T2]);
check('N4 sending for review without a note still works and the notification is the title alone, as before', !r2.err && (await detail('Notes upload')) === 'Notes upload', r2.err);
const r3 = await as('bob', `select set_task_status($1,'review',$2)`, [T4, '   ']);
check('N5 a blank note is treated as no note', !r3.err && (await detail('Blank note')) === 'Blank note', r3.err);

console.log('\n— limits');
const T5 = await task('Long note', 'bob');
await as('bob', `select set_task_status($1,'review',$2)`, [T5, 'x'.repeat(2000)]);
check('N6 a very long note is cut to 300 characters in the notification', (await detail('Long note')).length === 'Long note'.length + 1 + 300, String((await detail('Long note'))?.length));

console.log('\n— the rules are unchanged');
check('N7 the person assigned still cannot mark their own task Done', /Move it to In Review/.test((await as('bob', `select set_task_status($1,'done',$2)`, [T1, 'done'])).err ?? '') && (await status(T1)) === 'review');
check('N8 a teammate who is not assigned cannot move it', /Only the person it.s assigned to/.test((await as('carol', `select set_task_status($1,'review',$2)`, [(await task('Someone else', 'bob')), NOTE])).err ?? ''));
check('N9 someone outside the project cannot touch it', /Task not found/.test((await as('erin', `select set_task_status($1,'review',$2)`, [T3, NOTE])).err ?? ''));
check('N10 the founder can mark it Done, and no review notification is sent for that', !(await as('alice', `select set_task_status($1,'done')`, [T1])).err && (await status(T1)) === 'done');
check('N11 the founder moving a task to review does not notify themselves', !(await as('alice', `select set_task_status($1,'review',$2)`, [T3, NOTE])).err && (await su(`select 1 from notifications where user_id=$1 and type='task_in_review' and detail like 'Magic link%'`, [U.alice])).length === 0);

console.log('\n— permissions');
const fns = await su(`select pg_get_function_identity_arguments(p.oid) a from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname='set_task_status'`);
check('N12 there is exactly one set_task_status (so the page never hits an ambiguous call)', fns.length === 1, JSON.stringify(fns));
check('N13 signed-in people can run it, signed-out people cannot', (await su(`select has_function_privilege('authenticated', p.oid, 'execute') a, has_function_privilege('anon', p.oid, 'execute') b from pg_proc p where p.proname='set_task_status'`))[0].a === true && (await su(`select has_function_privilege('anon', p.oid, 'execute') b from pg_proc p where p.proname='set_task_status'`))[0].b === false);
await done();
