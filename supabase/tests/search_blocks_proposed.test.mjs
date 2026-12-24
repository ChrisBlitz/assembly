// Proposed migration 054 (supabase/proposed/054_search_respects_blocks.sql), ONE-DIRECTION version: search leaves out the projects of
// people the CALLER has blocked, and changes nothing for anyone else. The blocked person keeps seeing the blocker's projects, exactly like
// Discover. Applied here on top of the real migrations and proposed 050, which is what the hosted databases run.
import fs from 'node:fs';
import { createHarness, reporter } from './harness.mjs';
const { db, as, su, U } = await createHarness({ seed: false, users: ['alice', 'bob', 'carol', 'dave'] });
const { check, denied, done } = reporter('search_blocks_proposed.test');
await db.exec(fs.readFileSync(new URL('../proposed/050_block_privacy.sql', import.meta.url), 'utf8'));
const OLD_DEF = (await su(`select pg_get_functiondef(oid) d from pg_proc where proname='search_projects'`))[0].d;   // the function as it is today (043)
if (process.env.WITHOUT_054 !== '1') await db.exec(fs.readFileSync(new URL('../proposed/054_search_respects_blocks.sql', import.meta.url), 'utf8'));   // WITHOUT_054=1: the old function (the blocker checks must fail)

const mk = async (who, name, category = 'Software') => (await as(who, `insert into projects (owner_id, name, category, tagline, description, recruiting) values ($1,$2,$3,'A tagline','Quartz lighthouse tide planner for kayakers.',true) returning id`, [U[who], name, category])).rows[0].id;
const PA = await mk('alice', 'Quartz Harbor'), PB = await mk('bob', 'Quartz Mill', 'Education'), PC = await mk('carol', 'Quartz Garden');
await as('alice', `insert into project_roles (project_id, title, skills, hours_per_week) values ($1,'Dev','{React}',5)`, [PA]);
const search = async (who, q = 'quartz', args = '') => (await as(who, `select project_id, rank from search_projects($1${args})`, [q])).rows;
const ids = async (who, q, args) => (await search(who, q, args)).map((r) => r.project_id).sort();
const block = (blocker, blocked) => as(blocker, `insert into user_blocks (blocker_id, blocked_id) values ($1,$2)`, [U[blocker], U[blocked]]);
const unblock = (blocker, blocked) => as(blocker, `delete from user_blocks where blocker_id=$1 and blocked_id=$2`, [U[blocker], U[blocked]]);
const all3 = [PA, PB, PC].sort(); const J = JSON.stringify;

console.log('\n— nobody blocked');
check('B1 with no blocks everyone finds all three projects (same as before)', J(await ids('bob')) === J(all3) && J(await ids('dave')) === J(all3));
const before = await search('dave'); const beforeBob = await search('bob');

console.log('\n— bob blocks alice: only bob (the blocker) stops seeing alice\'s project');
await block('bob', 'alice');
check('B2 bob (who blocked alice) no longer finds alice\'s project, and still finds the others', J(await ids('bob')) === J([PB, PC].sort()));
check('B3 alice (the blocked one) still finds EVERYTHING, including bob\'s project: a block is never revealed through search', J(await ids('alice')) === J(all3));
check('B4 unrelated people are unaffected: carol and dave still find all three, with identical ranking to before', J(await ids('carol')) === J(all3) && J(await search('dave')) === J(before));

console.log('\n— the other way round');
await unblock('bob', 'alice'); await block('alice', 'bob');
check('B5 now alice is the blocker: alice no longer finds bob\'s project, and bob (blocked) still finds all three', J(await ids('alice')) === J([PA, PC].sort()) && J(await ids('bob')) === J(all3));
check('B6 carol blocking dave changes nothing for bob or alice', await (async () => { await block('carol', 'dave'); const r = J(await ids('bob')) === J(all3) && J(await ids('alice')) === J([PA, PC].sort()); await unblock('carol', 'dave'); return r; })());

console.log('\n— unblocking');
await unblock('alice', 'bob');
check('B7 after unblocking everyone finds all three again, with the same ranking as before', J(await ids('bob')) === J(all3) && J(await ids('alice')) === J(all3) && J(await search('dave')) === J(before) && J(await search('bob')) === J(beforeBob));

console.log('\n— filters, paging and the rest still work next to the block rule');
await block('bob', 'carol');
check('B8 category filter, open-seat filter and paging still apply together with a block', J(await ids('bob', 'quartz', `, '{Software}'`)) === J([PA]) && J(await ids('bob', 'quartz', `, null, null, true`)) === J([PA]) && (await search('bob', 'quartz', `, null, null, false, 1, 0`)).length === 1 && (await search('bob', 'quartz', `, null, null, false, 5, 5`)).length === 0);
check('B9 a typo ("quartzz") and a prefix ("quar") still find projects that are not hidden', J(await ids('bob', 'quar')) === J([PA, PB].sort()) && (await ids('bob', 'quartzz')).includes(PA));
await unblock('bob', 'carol');

console.log('\n— privacy and permissions');
check('B10 signed-out visitors still cannot run the search', denied(await as('anon', `select * from search_projects('quartz')`)));
check('B11 a block between two other people changes nothing for a bystander, and a stranger cannot learn it', await (async () => { await block('alice', 'bob'); const t = (await as('carol', `select is_blocked_between($1,$2) b`, [U.alice, U.bob])).rows[0].b === false && J(await ids('carol')) === J(all3); await unblock('alice', 'bob'); return t; })());
check('B12 row-level security is unchanged: the blocked person can still read the blocker\'s project row directly and cannot read the blocker\'s block list; the blocker can read only their own blocks', await (async () => { await block('alice', 'bob'); const r1 = (await as('bob', `select count(*)::int n from projects where id=$1`, [PA])).rows[0].n === 1; const r2 = (await as('bob', `select count(*)::int n from user_blocks where blocker_id=$1`, [U.alice])).rows[0].n === 0; const r3 = (await as('alice', `select count(*)::int n from user_blocks`)).rows[0].n === 1; await unblock('alice', 'bob'); return r1 && r2 && r3; })());
check('B13 the function keeps its name, arguments, return type, security-invoker setting and permissions (signed-in only)', await (async () => { const r = await su(`select prosecdef, pg_get_function_identity_arguments(oid) a, pg_get_function_result(oid) res, has_function_privilege('anon', oid, 'execute') anon_x, has_function_privilege('authenticated', oid, 'execute') auth_x, proconfig from pg_proc where proname='search_projects'`); return r.length === 1 && r[0].prosecdef === false && !r[0].anon_x && r[0].auth_x && /q text, p_categories text\[\], p_remote boolean, p_open_only boolean, p_limit integer, p_offset integer/.test(r[0].a) && /project_id uuid, rank real/.test(r[0].res) && /search_path=public, extensions/.test(String(r[0].proconfig)); })());
check('B14 a project whose owner you blocked is hidden even when you search its exact name', await (async () => { await block('bob', 'alice'); const r = (await ids('bob', 'Quartz Harbor')).includes(PA); await unblock('bob', 'alice'); return !r; })());

console.log('\n— nothing else changed (same data, old function against new function)');
if (process.env.WITHOUT_054 !== '1') {
  await db.exec(OLD_DEF.replace('public.search_projects(', 'public.search_projects_old(').replace('FUNCTION public.search_projects_old', 'FUNCTION public.search_projects_old'));
  await db.exec(`grant execute on function public.search_projects_old(text, text[], boolean, boolean, integer, integer) to authenticated`);
  const same = []; for (const who of ['alice', 'bob', 'carol', 'dave']) for (const [q, a] of [['quartz', ''], ['quar', ''], ['quartzz', ''], ['tide kayakers', ''], ['quartz', `, '{Software}'`], ['quartz', `, null, true`], ['quartz', `, null, null, true`], ['quartz', `, null, null, false, 1, 1`]]) {
    const n = (await as(who, `select project_id::text p, rank::text r from search_projects($1${a})`, [q])).rows, o = (await as(who, `select project_id::text p, rank::text r from search_projects_old($1${a})`, [q])).rows; same.push(J(n) === J(o)); }
  check(`B15 with no blocks in the database, the new function returns exactly what the old one returned (same projects, same ranking numbers, same order) for 4 people x 8 different searches (${same.length} comparisons)`, same.every(Boolean));
  await block('bob', 'alice'); const ex = []; for (const [q, a] of [['quartz', ''], ['quar', ''], ['quartz', `, '{Software}'`], ['quartz', `, null, null, true`]]) { const n = (await as('bob', `select project_id::text p, rank::text r from search_projects($1${a})`, [q])).rows, o = (await as('bob', `select project_id::text p, rank::text r from search_projects_old($1${a})`, [q])).rows.filter((r) => r.p !== PA); ex.push(J(n) === J(o)); } await unblock('bob', 'alice');
  check('B16 with a block, the new function equals the old one minus exactly the blocked owner\'s projects (same order and ranking for everything else)', ex.every(Boolean));
}
done();
