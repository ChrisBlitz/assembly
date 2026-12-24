// Stage 5: the launch funnel report gives the right numbers for a cohort whose answer is known, and returns counts only.
import fs from 'node:fs';
import { createHarness, reporter } from './harness.mjs';
const { as, su, db, U } = await createHarness({ seed: false, users: ['alice', 'bob', 'carol', 'dave', 'erin', 'frank'] });
const { check, done } = reporter('funnel.test');

// Six people, each stopping at a different step. alice: registered only. bob: onboarded. carol: profile ready. dave: viewed a project.
// erin: applied. frank: founder whose team is working and who shipped.
const ready = (who) => su(`update profiles set onboarded_at = now(), headline = 'Builder', bio = 'I build small web tools and like teams.', skills = array['React'], interests = array['Education'] where id = $1`, [U[who]]);
await su(`update profiles set onboarded_at = now() where id = $1`, [U.bob]);
for (const w of ['carol', 'dave', 'erin', 'frank']) await ready(w);

const P = (await as('frank', `insert into projects (owner_id, name, category, tagline, description) values ($1,'Funnel Project','Software','A tagline here','A problem and a solution.') returning id`, [U.frank])).rows[0].id;
await as('frank', `insert into project_roles (project_id, title, skills) values ($1,'Dev','{React}')`, [P]);
const role = (await su(`select id from project_roles where project_id=$1`, [P]))[0].id;

// How the app records a first project view and an open (the same calls the web app makes)
check('E1 recording "first project viewed" works for a signed-in person', !(await as('dave', `select record_activation('first_project_viewed')`)).err);
check('E2 recording it twice stores it once', (await as('dave', `select record_activation('first_project_viewed')`), (await su(`select count(*)::int c from activation_events where user_id=$1`, [U.dave]))[0].c === 1));
check('E3 a discovery "open" is recorded for the person themself', !(await as('erin', `insert into discovery_events (user_id, project_id, kind, surface) values ($1,$2,'open','discover')`, [U.erin, P])).err);
check('E4 one person cannot record events for someone else', !!(await as('erin', `insert into discovery_events (user_id, project_id, kind, surface) values ($1,$2,'open','discover')`, [U.alice, P])).err);
check('E5 signed-out visitors record nothing', !!(await as('anon', `insert into discovery_events (user_id, project_id, kind, surface) values ($1,$2,'open','discover')`, [U.alice, P])).err);

await as('erin', `insert into applications (week1_proposal, stake_agreed_hours, project_id, role_id, applicant_id) values ('Ship the first screen of the app', 5, $1, $2, $3)`, [P, role, U.erin]);
await su(`update projects set sprint_started_at = now() - interval '3 days', sprint_number = 1, sprint_ends_on = current_date + 20 where id = $1`, [P]);
await su(`insert into pulse_checkins (project_id, user_id, cycle_start, status, summary, proof_url) values ($1,$2,current_date,'completed','Finished the first screen','https://github.com/acme/app/pull/1')`, [P, U.frank]);
let shipErr = null; try { await su(`update projects set shipped_at = now() where id = $1`, [P]); } catch (e) { shipErr = e.message; }
if (shipErr) await su(`alter table projects disable trigger user`).then(() => su(`update projects set shipped_at = now() where id = $1`, [P])).finally(() => su(`alter table projects enable trigger user`));

// run the report
const sql = fs.readFileSync(new URL('../launch_funnel.sql', import.meta.url), 'utf8').split('\n').map((l) => l.replace(/--.*$/, '')).join('\n');
const parts = sql.split(/;\s*$/m).map((s) => s.trim()).filter(Boolean);
check('F0 the file holds the two reports', parts.length === 2, String(parts.length));
const funnel = (await db.query(parts[0])).rows, activity = (await db.query(parts[1])).rows;
const f = Object.fromEntries(funnel.map((r) => [r.funnel_step, Number(r.people)]));
check('F1 registered = 6', f['1 Registered'] === 6, JSON.stringify(f));
check('F2 onboarded = 5 (everyone but alice)', f['2 Completed onboarding'] === 5);
check('F3 profile ready = 4', f['3 Profile ready'] === 4);
check('F4 project interaction = 2 (dave viewed, erin opened); frank never opened one so the strict funnel drops him here', f['4 Project interaction'] === 2);
check('F5 applied or created = 1 (erin)', f['5 Applied or created'] === 1);
check('F6/7 nobody is counted as active or shipped yet because the strict funnel requires every earlier step', f['6 Active collaborator'] === 0 && f['7 Shipped contribution'] === 0);
check('F8 conversion percentages are computed from the previous step (5 of 6 = 83.3)', Number(funnel[1].pct_of_previous_step) === 83.3 && Number(funnel[0].pct_of_registered) === 100);

// Give frank the missing steps and the report must move him through to the end.
await as('frank', `insert into discovery_events (user_id, project_id, kind, surface) values ($1,$2,'open','discover')`, [U.frank, P]);
const f2 = Object.fromEntries((await db.query(parts[0])).rows.map((r) => [r.funnel_step, Number(r.people)]));
check('F9 once the founder has also opened a project, he flows through steps 4 to 7', f2['4 Project interaction'] === 3 && f2['5 Applied or created'] === 2 && f2['6 Active collaborator'] === 1 && f2['7 Shipped contribution'] === 1, JSON.stringify(f2));

const a = Object.fromEntries(activity.map((r) => [r.metric, Number(r.n)]));
check('A1 applications submitted = 1, accepted = 0', a['Applications submitted'] === 1 && a['Applications accepted'] === 0);
check('A2 projects created = 1, started a sprint = 1, shipped = 1', a['Projects created'] === 1 && a['Projects that started a sprint'] === 1 && a['Projects shipped'] === 1);
check('A3 contributions submitted = 1', a['Contributions submitted (completed check-ins)'] === 1);
check('A4 returning people = 0 (everything happened on one day)', a['Returning people (active on 2 or more different days, at least a day apart)'] === 0);
await as('erin', `insert into discovery_events (user_id, project_id, kind, surface) values ($1,$2,'impression','discover')`, [U.erin, P]);
await su(`update discovery_events set created_at = now() - interval '3 days', day = current_date - 3 where user_id = $1 and kind = 'impression'`, [U.erin]);
const a2 = Object.fromEntries((await db.query(parts[1])).rows.map((r) => [r.metric, Number(r.n)]));
check('A5 someone active on two different days is counted as returning', a2['Returning people (active on 2 or more different days, at least a day apart)'] >= 1, JSON.stringify(a2));

// privacy: the output columns are counts and labels only
const cols = [...Object.keys(funnel[0]), ...Object.keys(activity[0])];
check('P1 the report returns only labels, counts and percentages (no ids, names, emails or text)', cols.every((c) => ['funnel_step', 'people', 'pct_of_previous_step', 'pct_of_registered', 'ord', 'metric', 'n'].includes(c)), cols.join());
check('P2 the file only selects: no insert, update, delete, drop or create', !/\b(insert|update|delete|drop|create|alter|truncate)\b/i.test(sql));
done();
