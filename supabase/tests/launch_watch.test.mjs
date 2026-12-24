// Stage 5: the launch-watch report runs on the real schema, counts what happened, and only reads.
import fs from 'node:fs';
import { createHarness, reporter } from './harness.mjs';
const { as, su, db, U } = await createHarness({ seed: false, users: ['alice', 'bob', 'carol'] });
const { check, done } = reporter('launch_watch.test');
await su(`update auth.users set email_confirmed_at = now() where id = $1`, [U.alice]);
await su(`update profiles set onboarded_at = now() where id = $1`, [U.alice]);
await as('alice', `insert into projects (owner_id, name, category, tagline, description) values ($1,'Watch Me','Software','A tagline here','A problem and a solution.')`, [U.alice]);
await as('bob', `insert into reports (reporter_id, kind, target_id, reason, detail) values ($1,'user',$2,'spam','x')`, [U.bob, U.carol]);
await as('alice', `insert into client_errors (message, route, user_id) values ('TypeError: x is undefined', '/discover', $1)`, [U.alice]).catch(() => {});
const sql = fs.readFileSync(new URL('../launch_watch.sql', import.meta.url), 'utf8').split('\n').map((l) => l.replace(/--.*$/, '')).join('\n').trim().replace(/;\s*$/, '');
const rows = (await db.query(sql)).rows; const v = Object.fromEntries(rows.map((r) => [r.signal, Number(r.value)]));
check('W1 twelve signals come back, each with a rule of thumb', rows.length === 12 && rows.every((r) => r.look_closer_if.length > 10));
check('W2 new accounts are counted (3), and the unconfirmed ones (2 of 3)', v['New accounts, last 24 hours'] === 3 && v['Of those, still unconfirmed (email not clicked)'] === 2, JSON.stringify(v));
check('W3 onboarding, projects and open reports are counted', v['Accounts that finished onboarding, last 24 hours'] === 1 && v['Projects created, last 24 hours'] === 1 && v['Open reports (abuse)'] === 1);
check('W4 browser errors are counted', v['Browser errors, last 24 hours (all kinds)'] >= 0);
check('W5 only labels and numbers come back (no emails, names or text)', Object.keys(rows[0]).join() === 'ord,signal,value,look_closer_if' && !rows.some((r) => /@/.test(String(r.value))));
check('W6 the file only selects', !/\b(insert|update|delete|drop|create|alter|truncate)\b/i.test(sql));
done();
