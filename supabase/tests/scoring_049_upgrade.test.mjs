// Migration 049 on a database that is at 048 and already holds recommendation events and applications:
// every existing row survives unchanged, new columns start empty, and 049 can be run again.
// REAL PostgreSQL (PGlite) with the real migrations.
process.env.UPTO = '048';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createHarness, reporter } from './harness.mjs';
const MIG = fileURLToPath(new URL('../migrations/', import.meta.url));
const { db, as, su, U } = await createHarness({ seed: false, users: ['alice', 'bob', 'carol'] });
const { check, done } = reporter('scoring_049_upgrade.test');
const run = async (sql) => { try { await db.exec(sql); return ''; } catch (e) { return String(e.message).split('\n')[0]; } };

const P = (await as('alice', `insert into projects (owner_id, name, category, tagline, description, github_url) values ($1,'StudyMate','Education','Pitch here','A problem and a solution.','https://github.com/a/b') returning id`, [U.alice])).rows[0].id;
const R = (await as('alice', `insert into project_roles (project_id, title, skills, hours_per_week) values ($1,'Frontend','{React}',6) returning id`, [P])).rows[0].id;
await as('bob', `insert into discovery_events (user_id, project_id, kind, surface, rank, score, variant) values ($1,$2,'impression','discover',2,77,'embedding')`, [U.bob, P]);
await as('bob', `insert into discovery_events (user_id, project_id, kind, surface, variant) values ($1,$2,'open','discover','control')`, [U.bob, P]);
await as('carol', `insert into discovery_events (user_id, project_id, kind, surface, rank, variant) values ($1,$2,'impression','home',1,'control')`, [U.carol, P]);
await as('bob', `insert into applications (project_id, role_id, applicant_id, message, week1_proposal, stake_agreed_hours, source, source_rank) values ($1,$2,$3,'hi','Build the sign-up screen first.',5,'discover',2)`, [P, R, U.bob]);

const snap = async () => ({
  events: (await su(`select md5(string_agg(row_to_json(t)::text, '|' order by id)) h, count(*)::int n from (select id, user_id, project_id, kind, surface, rank, score, variant, day, created_at from discovery_events) t`))[0],
  apps: (await su(`select md5(string_agg(row_to_json(t)::text, '|' order by id)) h, count(*)::int n from (select id, project_id, role_id, applicant_id, message, status, source, source_rank, source_variant, created_at from applications) t`))[0],
  variants: (await su(`select md5(string_agg(u::text || rec_variant_of(u), '|' order by u)) h from unnest($1::uuid[]) u`, [[U.alice, U.bob, U.carol]]))[0].h,
});
const before = await snap();
check('V0 the 048 database has events and an application before the upgrade', before.events.n === 3 && before.apps.n === 1);
check('V1 049 applies on top of 048 without an error', (await run(fs.readFileSync(MIG + '049_scoring_version_and_account_kind.sql', 'utf8'))) === '');
const after = await snap();
check('V2 every existing event and application is byte-for-byte unchanged', after.events.h === before.events.h && after.events.n === 3 && after.apps.h === before.apps.h && after.apps.n === 1);
check('V3 everyone keeps exactly the group they had (assignment did not move)', after.variants === before.variants);
check('V4 the new columns are empty on the old rows (nothing is invented for history)', (await su(`select count(*)::int n from discovery_events where scoring_version is not null or ranked_with is not null`))[0].n === 0 && (await su(`select count(*)::int n from applications where source_scoring_version is not null or source_ranked_with is not null`))[0].n === 0);
check('V5 old rows still count in the reports, and show as "unknown" by scoring', (await su(`select * from recommendation_report(30)`)).length >= 1 && (await su(`select * from recommendation_report_by_scoring(30)`)).every((r) => r.scoring_version === 'unknown'));
check('V6 an app that has not been updated (sends no version) still logs events and applies', !(await as('carol', `insert into discovery_events (user_id, project_id, kind, surface, variant) values ($1,$2,'open','home','control')`, [U.carol, P])).err
  && !(await as('carol', `insert into applications (project_id, role_id, applicant_id, message, week1_proposal, stake_agreed_hours) values ($1,$2,$3,'hi','Build the sign-up screen first.',5)`, [P, R, U.carol])).err);
const oldRows = async () => ({
  e: (await su(`select md5(string_agg(row_to_json(t)::text, '|' order by id)) h from (select id, user_id, project_id, kind, surface, rank, score, variant, day, created_at from discovery_events where id <= 3) t`))[0].h,
  a: (await su(`select md5(string_agg(row_to_json(t)::text, '|' order by id)) h from (select id, project_id, role_id, applicant_id, message, status, source, source_rank, source_variant, created_at from applications where applicant_id = $1) t`, [U.bob]))[0].h,
});
check('V7 running 049 a second time succeeds', (await run(fs.readFileSync(MIG + '049_scoring_version_and_account_kind.sql', 'utf8'))) === '');
const o = await oldRows();
check('V8 and the original rows are still identical afterwards (the first three events and Bob\'s application)', o.e === before.events.h && o.a === before.apps.h);
done();
