// Shared helpers for the database tests: simulated signed-in users, "run as" with Row Level Security applied, and a tiny reporter.
import { boot } from './boot.mjs';

export const USERS = {
  alice: 'a0000000-0000-4000-8000-000000000001', bob: 'b0000000-0000-4000-8000-000000000002', carol: 'c0000000-0000-4000-8000-000000000003',
  dave: 'd0000000-0000-4000-8000-000000000004', erin: 'e0000000-0000-4000-8000-000000000005', frank: 'f0000000-0000-4000-8000-000000000006', grace: '90000000-0000-4000-8000-000000000007',
};

export async function createHarness({ users = Object.keys(USERS), seed = false } = {}) {
  if (!seed) process.env.SKIP_SEED = '1'; else delete process.env.SKIP_SEED;
  const { db, failed } = await boot({ verbose: false });
  if (failed.length) { console.log('MIGRATIONS FAILED:', failed.join(', ')); process.exit(1); }
  for (const n of users) await db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1,$2,$3)`, [USERS[n], `${n}@test.dev`, JSON.stringify({ name: n[0].toUpperCase() + n.slice(1) })]);

  /** Run SQL as a signed-in user ("anon" = signed out). RLS applies exactly as it does through the API. */
  async function as(who, sql, params = []) {
    if (who === 'anon') await db.exec(`set role anon; select set_config('request.jwt.claim.sub', '', false)`);
    else await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${USERS[who]}', false)`);
    try { const r = await db.query(sql, params); return { rows: r.rows, n: r.affectedRows ?? r.rows.length }; }
    catch (e) { return { err: String(e.message), rows: [] }; }
    finally { await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false)`); }
  }
  /** Run as the database owner (setup and inspection only — never to make a security test pass). */
  const su = async (sql, params = []) => (await db.query(sql, params)).rows;
  return { db, as, su, U: USERS };
}

export function reporter(title) {
  let pass = 0, fail = 0; const failures = [];
  const check = (name, cond, detail = '') => {
    if (cond) pass++; else { fail++; failures.push(`${name}${detail ? ' — ' + detail : ''}`); }
    console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${!cond && detail ? '  [' + String(detail).slice(0, 200) + ']' : ''}`);
  };
  const denied = (r) => !!r.err;
  const done = () => {
    console.log(`\n${title}: ${pass} passed, ${fail} failed`);
    if (fail) { console.log('FAILURES:\n - ' + failures.join('\n - ')); process.exit(1); }
  };
  return { check, denied, done, counts: () => ({ pass, fail }) };
}
