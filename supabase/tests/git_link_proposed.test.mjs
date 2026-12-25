// Proposed migration 064: a task cannot be submitted for review without a link to the work on a git host.
import fs from 'node:fs';
import { createHarness, reporter } from './harness.mjs';
const { db, as, su, U } = await createHarness({ seed: false, users: ['alice', 'bob'] });
const { check, done } = reporter('git_link_proposed.test');
const rd = (f) => fs.readFileSync(new URL(`../proposed/${f}`, import.meta.url), 'utf8');
const err = async (who, sql, p) => (await as(who, sql, p)).err ?? null;

await db.exec(rd('055_review_note_in_notification.sql'));
const P = (await su(`insert into projects (owner_id, name, category, tagline, description, demo_url) values ($1,'Alpha','Software','t','d','https://demo.example') returning id`, [U.alice]))[0].id;
await su(`insert into project_members (project_id, user_id, role_title) values ($1,$2,'Backend') on conflict do nothing`, [P, U.bob]);
await su(`select set_config('request.jwt.claim.sub','${U.alice}',false)`);
await su(`update projects set sprint_started_at = now() - interval '1 day', sprint_number = 1, sprint_days = 14, sprint_ends_on = current_date + 10 where id = $1`, [P]);
await db.exec(rd('063a_sprint_board_notification_types.sql'));
await db.exec(rd('063_sprint_board.sql'));
await db.exec(rd('064_require_git_link.sql'));
await db.exec(rd('064_require_git_link.sql'));
check('G0 064 is safe to run twice', true);

const mk = async (title) => { const id = (await as('alice', `insert into tasks (project_id, title, created_by, assignee_id) values ($1,$2,$3,$4) returning id`, [P, title, U.alice, U.bob])).rows[0].id; await as('bob', `select start_task($1,'I will build this and test it carefully')`, [id]); return id; };
const S = 'I built the feature and checked it works';
const t = await mk('T1');
check('G1 no link: refused, and the task stays In Progress', /link to your work on GitHub/.test(await err('bob', `select submit_task($1,$2)`, [t, S])) && (await su(`select status from tasks where id=$1`, [t]))[0].status === 'doing');
check('G2 an empty or blank link counts as no link', /link to your work/.test(await err('bob', `select submit_task($1,$2,'   ')`, [t, S])));
check('G3 a link that is not a git host is refused', /GitHub, GitLab or Bitbucket/.test(await err('bob', `select submit_task($1,$2,'https://example.com/me/app')`, [t, S])) && /GitHub, GitLab or Bitbucket/.test(await err('bob', `select submit_task($1,$2,'https://evilgithub.com/me/app')`, [t, S])));
check('G4 a bare host, or an http link, is refused', !!(await err('bob', `select submit_task($1,$2,'https://github.com/')`, [t, S])) && !!(await err('bob', `select submit_task($1,$2,'http://github.com/me/app')`, [t, S])));
check('G5 a GitHub pull request link is accepted: In Review, link kept in the history', !(await err('bob', `select submit_task($1,$2,'https://github.com/me/app/pull/7')`, [t, S])) && (await su(`select status from tasks where id=$1`, [t]))[0].status === 'review' && (await su(`select meta->>'link' l from task_events where task_id=$1 and kind='submitted'`, [t]))[0].l === 'https://github.com/me/app/pull/7');
const t2 = await mk('T2'); const t3 = await mk('T3');
check('G6 GitLab and Bitbucket links are accepted too', !(await err('bob', `select submit_task($1,$2,'https://gitlab.com/me/app/-/merge_requests/3')`, [t2, S])) && !(await err('bob', `select submit_task($1,$2,'https://bitbucket.org/me/app/commits/abc123')`, [t3, S])));
check('G7 only the assignee can still submit (the other rules of 063 are unchanged)', /Only the person/.test(await err('alice', `select submit_task($1,$2,'https://github.com/me/app')`, [await mk('T4'), S])));
check('G8 an optional screenshot link is kept in the history; a non-https one is refused', /screenshot link/.test(await err('bob', `select submit_task($1,$2,'https://github.com/me/app',null,'ftp://x/y.png')`, [await mk('T5'), S])));
const t6 = await mk('T6'); await as('bob', `select submit_task($1,$2,'https://github.com/me/app',null,'https://i.imgur.com/abc.png')`, [t6, S]);
check('G9 with a good screenshot link it is stored', (await su(`select meta->>'screenshot' s from task_events where task_id=$1 and kind='submitted'`, [t6]))[0].s === 'https://i.imgur.com/abc.png');

done();
