// Proposed migration 056 (supabase/proposed/056_drafts_and_archive.sql) on top of the real migrations: draft projects, archived projects,
// and changing a member's role title (already allowed; checked here so it stays allowed).
import fs from 'node:fs';
import { createHarness, reporter } from './harness.mjs';
const { db, as, su, U } = await createHarness({ seed: false, users: ['alice', 'bob', 'carol', 'dave'] });
const { check, done } = reporter('drafts_archive_proposed.test');
const SQL = fs.readFileSync(new URL('../proposed/056_drafts_and_archive.sql', import.meta.url), 'utf8');

// A project that exists before the migration (like every project on Production today).
const OLD = (await as('alice', `insert into projects (owner_id, name, category, tagline, description) values ($1,'Old One','Software','Made before 056','Existed already.') returning id`, [U.alice])).rows[0].id;
if (process.env.WITHOUT_056 !== '1') await db.exec(SQL);
await su(`update profiles set interests = '{Software}' where id = $1`, [U.carol]);
const seen = async (who, id) => (await as(who, `select id from projects where id = $1`, [id])).rows.length === 1;
const alerts = async (id) => (await su(`select 1 from notifications where user_id = $1 and type = 'new_project' and project_id = $2`, [U.carol, id])).length;
const role = async (p) => (await as('alice', `insert into project_roles (project_id, title, skills, hours_per_week) values ($1,'Frontend','{React}',6) returning id`, [p])).rows[0].id;
const apply = (who, p, r) => as(who, `insert into applications (project_id, role_id, applicant_id, message, week1_proposal, stake_agreed_hours) values ($1,$2,$3,'hi','Ship the first screen and share it with the team',6) returning id`, [p, r, U[who]]);

console.log('\n— existing projects');
const old = (await su(`select published_at, created_at, archived_at from projects where id = $1`, [OLD]))[0];
check('D1 a project that existed before is published (at its creation time) and not archived', old.published_at?.getTime() === old.created_at?.getTime() && old.archived_at === null);
check('D2 everyone still sees it', await seen('bob', OLD));

console.log('\n— drafts');
const DRAFT = (await as('alice', `insert into projects (owner_id, name, category, tagline, description, published_at) values ($1,'Secret Draft','Software','Not yet','Half written.', null) returning id`, [U.alice])).rows[0].id;
const R = await role(DRAFT);
check('D3 the owner sees her draft', await seen('alice', DRAFT));
check('D4 nobody else sees it', !(await seen('bob', DRAFT)) && !(await seen('carol', DRAFT)));
check('D5 nobody can apply to a draft', /isn.t taking applications|row-level security/.test((await apply('bob', DRAFT, R)).err ?? ''), (await apply('bob', DRAFT, R)).err);
check('D6 no "new project" alert goes out for a draft', (await alerts(DRAFT)) === 0);
check('D7 a draft cannot be archived', /A draft can.t be archived/.test((await as('alice', `update projects set archived_at = now() where id = $1`, [DRAFT])).err ?? ''));
await db.exec(SQL);
check('D8 running the migration again does not publish drafts', !(await seen('bob', DRAFT)));

console.log('\n— publishing');
check('D9 someone else cannot publish it (no row changes)', (await as('bob', `update projects set published_at = now() where id = $1 returning id`, [DRAFT])).rows.length === 0 && !(await seen('bob', DRAFT)));
const pub = await as('alice', `update projects set published_at = '2001-01-01' where id = $1 returning published_at`, [DRAFT]);
check('D10 the owner publishes it; the database sets the time (an old date sent by the page is ignored)', !pub.err && new Date(pub.rows[0].published_at).getFullYear() >= 2026, pub.err);
check('D11 now everyone sees it', await seen('bob', DRAFT) && await seen('carol', DRAFT));
check('D12 people who follow the category are alerted once, at publishing', (await alerts(DRAFT)) === 1);
await as('alice', `update projects set tagline = 'Edited' where id = $1`, [DRAFT]);
check('D13 editing it later sends no second alert', (await alerts(DRAFT)) === 1);
check('D14 a published project cannot go back to draft', /can.t go back to draft/.test((await as('alice', `update projects set published_at = null where id = $1`, [DRAFT])).err ?? ''));
const a1 = await apply('bob', DRAFT, R);
check('D15 applying works once it is published', !a1.err, a1.err);
const LIVE = (await as('alice', `insert into projects (owner_id, name, category, tagline, description) values ($1,'Straight Live','Software','Published at once','The usual way.') returning id, published_at`, [U.alice])).rows[0];
check('D16 creating a project the usual way still publishes it at once and alerts followers', LIVE.published_at !== null && (await alerts(LIVE.id)) === 1 && await seen('bob', LIVE.id));

console.log('\n— archiving');
const R2 = await role(LIVE.id);
check('D17 someone else cannot archive it', (await as('bob', `update projects set archived_at = now() where id = $1 returning id`, [LIVE.id])).rows.length === 0);
const arch = await as('alice', `update projects set archived_at = now() where id = $1 returning archived_at`, [LIVE.id]);
check('D18 the owner archives it', !arch.err && arch.rows[0].archived_at !== null, arch.err);
check('D19 an archived project stays readable for the record', await seen('bob', LIVE.id));
check('D20 nobody can apply to an archived project', /isn.t taking applications|row-level security/.test((await apply('dave', LIVE.id, R2)).err ?? ''));
await su(`update projects set lifecycle = 'dormant' where id = $1`, [LIVE.id]);
check('D21 an archived project never turns dormant (so nobody can request to take it over)', (await su(`select lifecycle::text l from projects where id = $1`, [LIVE.id]))[0].l === 'active');
const un = await as('alice', `update projects set archived_at = null where id = $1 returning archived_at`, [LIVE.id]);
check('D22 the owner can un-archive it, and applying works again', !un.err && un.rows[0].archived_at === null && !(await apply('dave', LIVE.id, R2)).err, un.err);

console.log('\n— role titles');
await su(`insert into project_members (project_id, user_id, role_title) values ($1,$2,'Frontend') on conflict do nothing`, [OLD, U.bob]);
const rt = await as('alice', `update project_members set role_title = 'Frontend Lead' where project_id = $1 and user_id = $2 returning role_title`, [OLD, U.bob]);
check('D23 the founder can change a member’s role title', !rt.err && rt.rows[0]?.role_title === 'Frontend Lead', rt.err);
check('D24 a member cannot change their own title', (await as('bob', `update project_members set role_title = 'CEO' where project_id = $1 and user_id = $2 returning role_title`, [OLD, U.bob])).rows.length === 0);
await done();
