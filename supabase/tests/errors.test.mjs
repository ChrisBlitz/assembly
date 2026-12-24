// Migration 048: the web app's error log. Write-only for signed-in people (as themselves, rate limited), readable only by administrators.
import { createHarness, reporter } from './harness.mjs';
const { as, su, U } = await createHarness({ seed: false, users: ['alice', 'bob', 'carol'] });
const { check, denied, done } = reporter('errors.test');
const log = (who, over = {}) => as(who, `insert into client_errors (user_id, message, stack, route, agent, release) values ($1,$2,$3,$4,$5,$6)`, [U[who], over.message ?? 'TypeError: x is undefined', over.stack ?? 'at a (b.js:1:1)', over.route ?? '/discover', 'Chrome', '1.0.0']);

check('E1 a signed-in browser reports an error as itself', !(await log('bob')).err);
check('E2 nobody reports as someone else', denied(await as('bob', `insert into client_errors (user_id, message) values ($1,'spoof')`, [U.alice])));
check('E3 signed-out visitors cannot report', denied(await as('anon', `insert into client_errors (message) values ('x')`)));
check('E4 through the API you can read only your own entries, never anyone else\'s', (await as('bob', `select 1 from client_errors`)).rows.length === 1 && (await as('carol', `select 1 from client_errors`)).rows.length === 0 && (await as('anon', `select 1 from client_errors`)).rows.length === 0);
check('E5 nobody can change or delete entries', denied(await as('bob', `update client_errors set message='x' returning id`)) && denied(await as('bob', `delete from client_errors returning id`)));
check('E6 a message or stack that is too long is refused', denied(await log('bob', { message: 'x'.repeat(501) })) && denied(await log('bob', { stack: 'x'.repeat(2001) })) && denied(await log('bob', { message: '' })));
let ok = 0; for (let i = 0; i < 35; i++) if (!(await log('carol', { message: `err ${i}` })).err) ok++;
check('E7 at most 30 an hour per person (a runaway loop cannot fill the table)', ok === 30, `accepted ${ok}`);
check('E8 only administrators can list errors', denied(await as('bob', `select * from admin_list_client_errors(3)`)));
await su(`insert into admins (user_id) values ($1)`, [U.alice]);
const r = await as('alice', `select * from admin_list_client_errors(3)`);
check('E9 an administrator sees the errors grouped by message, with how many people hit them', !r.err && r.rows.some((x) => x.message === 'TypeError: x is undefined' && Number(x.occurrences) >= 1 && Number(x.people) === 1), r.err);
check('E10 deleting an account keeps the error entry but removes the link to the person', await (async () => { await su(`delete from auth.users where id=$1`, [U.carol]); return Number((await su(`select count(*) c from client_errors where message like 'err %' and user_id is null`))[0].c) === 30; })());
check('E11 the pruning function removes entries older than 30 days and can\'t be called by users', await (async () => { await su(`update client_errors set created_at = now() - interval '40 days' where message='TypeError: x is undefined'`); await su(`select prune_client_errors()`); return Number((await su(`select count(*) c from client_errors where message='TypeError: x is undefined'`))[0].c) === 0 && denied(await as('bob', `select prune_client_errors()`)); })());
done();
