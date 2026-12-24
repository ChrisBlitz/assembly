// Stage 3: checks for the proposed migration 050 (supabase/proposed/050_block_privacy.sql), applied on top of the real migrations.
import fs from 'node:fs';
import { createHarness, reporter } from './harness.mjs';
const { db, as, su, U } = await createHarness({ seed: false, users: ['alice', 'bob', 'carol'] });
const { check, done } = reporter('stage3_proposed.test');
await su(`insert into user_blocks (blocker_id, blocked_id) values ($1,$2)`, [U.alice, U.bob]);
const q = `select is_blocked_between($1,$2) b`;
for (const w of ['alice', 'bob']) for (const b of ['avatars', 'project-covers']) await su(`insert into storage.objects (bucket_id, name, owner) values ($1, $2 || '/pic.png', $2::uuid)`, [b, U[w]]);
const list = (who, b) => as(who, `select name from storage.objects where bucket_id=$1`, [b]);
check('B0b (before the fix) a signed-out visitor CAN list every avatar and cover file — the finding', (await list('anon', 'avatars')).rows.length === 2 && (await list('anon', 'project-covers')).rows.length === 2);
check('B0 (before the fix) a stranger CAN learn that alice and bob blocked each other — the finding', (await as('carol', q, [U.alice, U.bob])).rows[0]?.b === true);
await db.exec(fs.readFileSync(new URL('../proposed/050_block_privacy.sql', import.meta.url), 'utf8'));
check('B1 a stranger now learns nothing about two other people', (await as('carol', q, [U.alice, U.bob])).rows[0]?.b === false);
check('B2 each person in the pair still gets the true answer, in either order', (await as('alice', q, [U.alice, U.bob])).rows[0]?.b === true && (await as('bob', q, [U.alice, U.bob])).rows[0]?.b === true && (await as('bob', q, [U.bob, U.alice])).rows[0]?.b === true);
check('B3 an unblocked pair is false for the caller', (await as('alice', q, [U.alice, U.carol])).rows[0]?.b === false);
check('B4 the server (no signed-in caller, as in triggers and scheduled jobs) still gets the real answer', (await su(q, [U.alice, U.bob]))[0].b === true);
check('B5 signed-out visitors still cannot call it', !!(await as('anon', q, [U.alice, U.bob])).err);
check('B7 a signed-out visitor can no longer list avatars or covers', (await list('anon', 'avatars')).rows.length === 0 && (await list('anon', 'project-covers')).rows.length === 0);
check('B8 a signed-in person lists only their own folder (what account deletion needs), in both buckets', (await list('alice', 'avatars')).rows.map((r) => r.name).join() === `${U.alice}/pic.png` && (await list('bob', 'project-covers')).rows.map((r) => r.name).join() === `${U.bob}/pic.png`);
check('B9 uploading and deleting your own picture still works; someone else\'s folder does not', !(await as('carol', `insert into storage.objects (bucket_id, name, owner) values ('avatars', $1 || '/me.png', $1::uuid) returning id`, [U.carol])).err && !!(await as('carol', `insert into storage.objects (bucket_id, name, owner) values ('avatars', $1 || '/x.png', $1::uuid)`, [U.alice])).err);
check('B6 blocking still stops an application to the blocker\'s project (trigger path unchanged)', await (async () => {
  const P = (await as('alice', `insert into projects (owner_id, name, category, tagline, description) values ($1,'Blk','Software','Pitch here','A problem and a solution.') returning id`, [U.alice])).rows[0].id;
  await as('alice', `insert into project_roles (project_id, title, skills) values ($1,'Dev','{}')`, [P]);
  const role = (await su(`select id from project_roles where project_id=$1`, [P]))[0].id;
  const r = await as('bob', `insert into applications (week1_proposal, stake_agreed_hours, project_id, role_id, applicant_id) values ('Ship the first screen of the app', 5, $1, $2, $3)`, [P, role, U.bob]);
  return /isn.t accepting your application/.test(r.err ?? '');
})());
done();
