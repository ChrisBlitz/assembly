// Migration 047: per-person ceilings on messages, replies, comments, updates and applications. Server-side inserts are never limited.
import { createHarness, reporter } from './harness.mjs';
const { as, su, U } = await createHarness({ seed: false, users: ['alice', 'bob', 'carol'] });
const { check, denied, done } = reporter('limits.test');

const P = (await as('alice', `insert into projects (owner_id, name, category, tagline, description) values ($1,'StudyMate','Education','Pitch here','A problem and a solution.') returning id`, [U.alice])).rows[0].id;
await su(`insert into project_members (project_id, user_id, role_title, joined_at) values ($1,$2,'Engineer', now() - interval '10 days') on conflict do nothing`, [P, U.bob]);
await su(`insert into project_members (project_id, user_id, role_title, joined_at) values ($1,$2,'Engineer', now() - interval '10 days') on conflict do nothing`, [P, U.carol]);

const dm = (who, to, n) => as(who, `insert into direct_messages (sender_id, recipient_id, body) values ($1,$2,$3)`, [U[who], U[to], `hello ${n}`]);
let sent = 0; for (let i = 0; i < 30; i++) if (!(await dm('bob', 'alice', i)).err) sent++;
check('L1 30 direct messages in a minute go through (normal use is far below this)', sent === 30, `sent ${sent}`);
const r31 = await dm('bob', 'alice', 31);
check('L2 the 31st within the minute is refused with a plain message', denied(r31) && /too quickly/i.test(r31.err), r31.err);
check('L3 someone else is not affected by bob\'s limit', !(await dm('carol', 'alice', 1)).err);
check('L4 the server\'s own inserts (triggers, jobs) are never limited', await (async () => { try { await su(`insert into direct_messages (sender_id, recipient_id, body) select $1,$2,'bulk '||g from generate_series(1,40) g`, [U.bob, U.alice]); return true; } catch { return false; } })());

await su(`delete from direct_messages`);
await su(`insert into direct_messages (sender_id, recipient_id, body, created_at) select $1,$2,'old '||g, now() - interval '2 minutes' from generate_series(1,40) g`, [U.bob, U.alice]);
check('L5 messages older than the window do not count', !(await dm('bob', 'alice', 99)).err);

let team = 0; for (let i = 0; i < 31; i++) if (!(await as('bob', `insert into messages (project_id, sender_id, body) values ($1,$2,$3)`, [P, U.bob, `hi ${i}`])).err) team++;
check('L6 team discussion messages are limited to 30 a minute', team === 30, `sent ${team}`);

let upd = 0; for (let i = 0; i < 21; i++) if (!(await as('alice', `insert into project_updates (project_id, author_id, title, body) values ($1,$2,$3,'body')`, [P, U.alice, `Update ${i}`])).err) upd++;
check('L7 project updates are limited to 20 an hour', upd === 20, `posted ${upd}`);

// Applications: 10 an hour, across projects.
const roles = [];
for (let i = 0; i < 11; i++) {
  const p = (await as('alice', `insert into projects (owner_id, name, category, tagline, description) values ($1,$2,'Education','Pitch here','A problem and a solution.') returning id`, [U.alice, `Proj ${i}`])).rows[0].id;
  roles.push((await as('alice', `insert into project_roles (project_id, title, skills, hours_per_week) values ($1,'Frontend','{React}',6) returning id`, [p])).rows[0].id);
  roles[i] = { p, r: roles[i] };
}
let apps = 0; let lastErr = '';
for (const { p, r } of roles) { const x = await as('carol', `insert into applications (project_id, role_id, applicant_id, message, week1_proposal, stake_agreed_hours) values ($1,$2,$3,'hi','Ship the sign-up screen',6)`, [p, r, U.carol]); if (!x.err) apps++; else lastErr = x.err; }
check('L8 applications are limited to 10 an hour (the 11th is refused with the plain message)', apps === 10 && /too quickly/i.test(lastErr), `applied ${apps}: ${lastErr}`);

check('L9 the limiter function can\'t be called directly by signed-in or signed-out users', denied(await as('bob', `select public.limit_inserts()`)) && denied(await as('anon', `select public.limit_inserts()`)));
done();
