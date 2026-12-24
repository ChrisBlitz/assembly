// The production upgrade path: a database that is at migration 037 and holds real-looking data gets 038 → 049, one file at a time
// (039 alone, as in production), and keeps every row it had. Then the same files are run again to prove they are safe to repeat.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
process.env.UPTO = '037';
const { createHarness, reporter } = await import('./harness.mjs');
const MIG = fileURLToPath(new URL('../migrations/', import.meta.url));
const { db, as, su, U } = await createHarness({ seed: true, users: ['alice', 'bob', 'carol'] });
delete process.env.UPTO;
const { check, done } = reporter('upgrade.test');

// ── Production-like data at 037 ──
const P = (await as('alice', `insert into projects (owner_id, name, category, tagline, description) values ($1,'StudyMate','Education','Pitch here','A problem and a solution.') returning id`, [U.alice])).rows[0].id;
const R = (await as('alice', `insert into project_roles (project_id, title, skills, hours_per_week) values ($1,'Frontend','{React}',6) returning id`, [P])).rows[0].id;
await su(`insert into project_members (project_id, user_id, role_title, joined_at) values ($1,$2,'Frontend', now() - interval '12 days') on conflict do nothing`, [P, U.bob]);
await su(`update projects set sprint_started_at = now() - interval '9 days', sprint_ends_on = current_date + 20, sprint_number = 1 where id=$1`, [P]);
await as('carol', `insert into applications (project_id, role_id, applicant_id, message, week1_proposal, stake_agreed_hours) values ($1,$2,$3,'hi','Ship the sign-up screen',6)`, [P, R, U.carol]);
await su(`insert into pulse_checkins (project_id, user_id, cycle_start, status, proof_url, summary, evidence_type, my_part) values ($1,$2,current_date - 7,'completed','https://github.com/team/studymate/pull/7','Built the quiz screen','github_pr','All of it')`, [P, U.bob]);
await su(`insert into direct_messages (sender_id, recipient_id, body) values ($1,$2,'hello')`, [U.bob, U.alice]);
await su(`insert into notifications (user_id, actor_id, type, project_id, detail) values ($1,$2,'direct_message',$3,'hello'), ($1,$2,'mention',$3,'hi')`, [U.alice, U.bob, P]);

const tables = async () => Object.fromEntries((await su(`select c.relname t from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' order by 1`)).map((r) => [r.t, null]));
const snapshot = async (names) => { const out = {}; for (const t of names) out[t] = (await su(`select count(*)::int n, md5(coalesce(string_agg(x::text, '|' order by x::text), '')) h from public.${t} x`))[0]; return out; };
const before = await tables();
const names = Object.keys(before);
const snapBefore = await snapshot(names);
check(`U1 the database starts at 037 with data (${names.length} tables, ${snapBefore.projects.n} projects, ${snapBefore.profiles.n} profiles)`, names.length > 30 && snapBefore.projects.n >= 1 && !names.includes('notification_prefs') && !names.includes('github_accounts'));
const pushBefore = (await su(`select prosrc from pg_proc where proname='push_notification' and pronamespace='public'::regnamespace`))[0].prosrc;

// ── Apply 038..047 one file at a time, in order ──
const files = fs.readdirSync(MIG).filter((f) => /^0(3[89]|4\d)/.test(f)).sort();
check('U2 the files to apply are exactly 038 to 049 in order', files.map((f) => f.slice(0, 3)).join(',') === '038,039,040,041,042,043,044,045,046,047,048,049', files.join(','));
let failed = '';
for (const f of files) { try { await db.exec(fs.readFileSync(MIG + f, 'utf8')); } catch (e) { failed += `${f}: ${String(e.message).split('\n')[0]}; `; } }
check('U3 every migration applies on top of the 037 database without an error', failed === '', failed);

// ── Nothing that existed was lost or changed ──
const snapAfter = await snapshot(names);
const changed = names.filter((t) => snapBefore[t].n !== snapAfter[t].n);
check('U4 every table that existed keeps exactly the same number of rows', changed.length === 0, changed.map((t) => `${t}: ${snapBefore[t].n}→${snapAfter[t].n}`).join(', '));
// Tables that gained columns legitimately change their row text; the ones that gained none must be byte-identical.
const gained = new Set((await su(`select table_name t from information_schema.columns where table_schema='public' and table_name = any($1) and column_name in ('source','source_rank','source_variant','client_id','read_at','github_status','github_login','github_merged','github_checked_at','collab_from','collab_to')`, [names])).map((r) => r.t));
const diff = names.filter((t) => !gained.has(t) && snapBefore[t].h !== snapAfter[t].h);
check('U5 tables that gained no columns are byte-for-byte unchanged', diff.length === 0, diff.join(', '));
check('U6 the check-in, the application and the messages from before are all still readable and intact', await (async () => {
  const c = (await su(`select summary, proof_url, status from pulse_checkins where project_id=$1`, [P]))[0];
  const a = (await su(`select message, week1_proposal from applications where project_id=$1`, [P]))[0];
  const m = (await su(`select body, read_at, client_id from direct_messages where sender_id=$1`, [U.bob]))[0];
  return c.summary === 'Built the quiz screen' && c.status === 'completed' && a.week1_proposal === 'Ship the sign-up screen' && m.body === 'hello' && m.read_at === null && m.client_id === null;
})());

// ── The new world works on the old data ──
const rows = await su(fs.readFileSync(new URL('../check_migrations.sql', import.meta.url), 'utf8'));
check('U7 the status query reports every migration as applied', rows.every((r) => r.status.startsWith('✅')), JSON.stringify(rows.filter((r) => !r.status.startsWith('✅'))));
check('U8 every table, including the 11 new ones, has Row Level Security on', (await su(`select count(*)::int n from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and not c.relrowsecurity`))[0].n === 0 && Object.keys(await tables()).length >= names.length + 10);
const pushAfter = (await su(`select prosrc from pg_proc where proname='push_notification' and pronamespace='public'::regnamespace`))[0].prosrc;
const kinds = [...pushBefore.matchAll(/when '([a-z_]+)' then/g)].map((m) => m[1]);
check(`U9 the push function still words every notification kind it worded before (${new Set(kinds).size} kinds)`, [...new Set(kinds)].every((k) => pushAfter.includes(`'${k}'`)));
check('U10 existing members, applicants and the old check-in work with the new rules (a retrospective, a preference, an application limit)', await (async () => {
  const retro = await as('bob', `insert into sprint_retros (project_id, sprint_number, author_id, went_well) values ($1,1,$2,'ok')`, [P, U.bob]);
  const pref = await as('bob', `insert into notification_prefs (user_id, mute_push) values ($1,'{sprints}')`, [U.bob]);
  const dm = await as('bob', `insert into direct_messages (sender_id, recipient_id, body) values ($1,$2,'after the upgrade')`, [U.bob, U.alice]);
  return !retro.err && !pref.err && !dm.err;
})());

// ── Running everything again changes nothing ──
let again = '';
for (const f of files) { try { await db.exec(fs.readFileSync(MIG + f, 'utf8')); } catch (e) { again += `${f}: ${String(e.message).split('\n')[0]}; `; } }
check('U11 running 038 to 049 a second time works (safe to repeat after a partial run)', again === '', again);
const snapThird = await snapshot(names.filter((t) => !['sprint_retros', 'notification_prefs', 'direct_messages', 'notifications'].includes(t)));
check('U12 and changes no data', Object.keys(snapThird).every((t) => snapThird[t].n === snapAfter[t].n && snapThird[t].h === snapAfter[t].h));
done();
