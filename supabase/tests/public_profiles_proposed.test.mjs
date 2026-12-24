// Proposed migration 058: opt-in, work-only public builder profiles and public project showcases.
// The key question for every check: what can a SIGNED-OUT visitor see, and does anything private leak?
import fs from 'node:fs';
import { createHarness, reporter } from './harness.mjs';
const { db, as, su, U } = await createHarness({ seed: false, users: ['alice', 'bob', 'carol', 'erin'] });
const { check, done } = reporter('public_profiles_proposed.test');
const rd = (f) => fs.readFileSync(new URL(`../proposed/${f}`, import.meta.url), 'utf8');
await db.exec(rd('056_drafts_and_archive.sql'));
if (process.env.WITHOUT_058 !== '1') await db.exec(rd('058_public_profiles.sql'));

await su(`update profiles set handle='alice', headline='Founder of things', bio='SECRET-BIO', university='SECRET-UNI', degree='SECRET-DEGREE', country='Canada', skills='{React,Go}' where id=$1`, [U.alice]);
await su(`update profiles set handle='bob', headline='Backend', bio='BOB-BIO' where id=$1`, [U.bob]);
await su(`update profiles set handle='carol' where id=$1`, [U.carol]);
const P = (await as('alice', `insert into projects (owner_id, name, category, tagline, description, demo_url) values ($1,'Shipped Thing','Software','It shipped','desc','https://demo.example') returning id`, [U.alice])).rows[0].id;
const Q = (await as('alice', `insert into projects (owner_id, name, category, tagline, description) values ($1,'Still Building','Software','not shipped','desc') returning id`, [U.alice])).rows[0].id;
await su(`insert into project_members (project_id, user_id, role_title) values ($1,$2,'Backend'),($1,$3,'Design') on conflict do nothing`, [P, U.bob, U.carol]);
await su(`update projects set shipped_at = now(), shipped_note = 'We launched', shipped_built = 'A working app' where id = $1`, [P]);
const ci = (who, summary, url) => su(`insert into pulse_checkins (project_id, user_id, cycle_start, status, proof_url, summary, review_status, reviewed_by, reviewed_at) values ($1,$2,now() - (random()*100||' days')::interval,'completed',$3,$4,'acknowledged',$5,now())`, [P, U[who], url, summary, U.alice === U[who] ? U.bob : U.alice]);
await ci('alice', 'Led the launch', 'https://github.com/a/pr/1'); await ci('bob', 'Built the API', 'https://github.com/b/pr/2'); await ci('carol', 'CAROL-PRIVATE-WORK', 'https://figma.com/c');
const pub = async (who, handle) => (await as(who, `select public_builder_profile($1) j`, [handle])).rows?.[0]?.j ?? null;
const show = async (who, id) => (await as(who, `select public_project_showcase($1) j`, [id])).rows?.[0]?.j ?? null;

console.log('\n— off by default');
check('X1 nobody is public until they choose: a signed-out visitor gets nothing for alice', (await pub('anon', 'alice')) === null);
check('X2 a project showcase is not public by default', (await show('anon', P)) === null);
check('X3 the tables themselves stay closed to signed-out visitors', !!(await as('anon', `select * from profiles limit 1`)).err || (await as('anon', `select * from profiles limit 1`)).rows.length === 0);

console.log('\n— alice switches her profile on');
check('X4 she can switch it on (only her own row)', !(await as('alice', `update profiles set public_profile = true where id = $1`, [U.alice])).err
  && (await as('bob', `update profiles set public_profile = true where id = $1 returning id`, [U.alice])).rows.length === 0);
const a = await pub('anon', 'ALICE ');
check('X5 a signed-out visitor sees her name, handle, headline and skills (handle in any case, spaces ignored)', a?.name === 'Alice' && a.handle === 'alice' && a.headline === 'Founder of things' && a.skills.join() === 'React,Go', JSON.stringify(a)?.slice(0, 200));
const raw = JSON.stringify(a);
check('X6 nothing private is in it: no email, bio, university, degree, country', !/SECRET|test\.dev|Canada|@/.test(raw.replace(/"handle":"[a-z0-9_]+"/g, '')), raw.slice(0, 300));
check('X7 only SHIPPED projects are listed (not the one still building)', a.projects.length === 1 && a.projects[0].name === 'Shipped Thing');
check('X8 her role, her own acknowledged work and its link are shown', a.projects[0].is_founder === true && a.projects[0].my_work.length === 1 && a.projects[0].my_work[0].summary === 'Led the launch' && a.projects[0].my_work[0].url === 'https://github.com/a/pr/1');
const team = a.projects[0].team;
check('X9 team credit: teammates who are not public appear only as their role, with no name, handle or work', team.length === 3 && team.filter((m) => !m.is_founder).every((m) => m.name === null && m.handle === null && m.work.length === 0) && !raw.includes('CAROL-PRIVATE-WORK') && !raw.includes('Built the API'));

console.log('\n— bob also goes public');
await as('bob', `update profiles set public_profile = true where id = $1`, [U.bob]);
const a2 = await pub('anon', 'alice');
const bobInAlice = a2.projects[0].team.find((m) => m.role === 'Backend');
check('X10 now bob appears by name on alice’s page, with his own acknowledged work; carol (private) still only as "Design"', bobInAlice.name === 'Bob' && bobInAlice.handle === 'bob' && bobInAlice.work[0].summary === 'Built the API'
  && a2.projects[0].team.find((m) => m.role === 'Design').name === null);
check('X11 bob’s own page does not show his bio', !JSON.stringify(await pub('anon', 'bob')).includes('BOB-BIO'));

console.log('\n— project showcase');
check('X12 only the founder can make the showcase public', (await as('bob', `update projects set public_showcase = true where id = $1 returning id`, [P])).rows.length === 0);
check('X13 a project that has not shipped cannot be made public', /Only a shipped project/.test((await as('alice', `update projects set public_showcase = true where id = $1`, [Q])).err ?? ''));
await as('alice', `update projects set public_showcase = true where id = $1`, [P]);
const s = await show('anon', P);
check('X14 a signed-out visitor sees the showcase: what was built, links, the team by role', s?.name === 'Shipped Thing' && s.built === 'A working app' && s.demo_url === 'https://demo.example' && s.team.length === 3, JSON.stringify(s)?.slice(0, 200));
check('X15 on the showcase, carol (private) is only "Design", and her work stays private', s.team.find((m) => m.role === 'Design').name === null && !JSON.stringify(s).includes('CAROL-PRIVATE-WORK'));
check('X16 alice’s page tells the viewer the showcase is public', (await pub('anon', 'alice')).projects[0].showcase_public === true);

console.log('\n— switching off, drafts, odd input');
await as('alice', `update profiles set public_profile = false where id = $1`, [U.alice]);
check('X17 switching it off hides the page at once', (await pub('anon', 'alice')) === null);
check('X18 an unknown handle, an empty one, or SQL-looking text returns nothing (no error)', (await pub('anon', 'nobody')) === null && (await pub('anon', '')) === null && (await pub('anon', "x' or 1=1 --")) === null);
const D = (await as('erin', `insert into projects (owner_id, name, category, tagline, description, published_at) values ($1,'Erin Draft','Software','x','x', null) returning id`, [U.erin])).rows[0].id;
check('X19 a draft can never be shown publicly', (await show('anon', D)) === null);
const priv = await db.query(`select has_table_privilege('anon','public.profiles','select') a, has_function_privilege('anon','public._public_work(uuid,uuid)','execute') b, has_function_privilege('anon','public.public_builder_profile(text)','execute') c`);
check('X20 signed-out visitors can call only the two public functions, not the helpers', priv.rows[0].b === false && priv.rows[0].c === true);
await done();
