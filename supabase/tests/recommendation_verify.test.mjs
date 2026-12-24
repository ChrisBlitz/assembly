// Independent verification of the recommendation experiment (041/042) and its evaluation query.
// REAL PostgreSQL (PGlite) with the real migrations; the Supabase API and the embedding model are not involved here.
import { readFileSync } from 'node:fs';
import { createHarness, reporter } from './harness.mjs';
const { as, su, U } = await createHarness({ seed: false, users: ['alice', 'bob', 'carol', 'dave', 'erin', 'frank', 'grace'] });
const { check, denied, done } = reporter('recommendation_verify.test');
const one = async (sql, p = []) => (await su(sql, p))[0];
const mkProject = async (who, name) => (await as(who, `insert into projects (owner_id, name, category, tagline, description, tech_stack, github_url, is_remote) values ($1,$2,'Education','Pitch here','A problem and a solution.','{React}','https://github.com/team/x',true) returning id`, [U[who], name])).rows[0].id;

// ═════════ 1. Assignment: server-side, stable, and 50/50 across many people ═════════
console.log('\n— experiment assignment');
const N = 40000;
const dist = await one(`select count(*) filter (where rec_variant_of(gen_random_uuid()) = 'embedding') as emb, count(*) as n from generate_series(1, ${N})`);
const p = Number(dist.emb) / N, sigma = Math.sqrt(0.25 / N);
check(`A1 ${N} random people split ${(p * 100).toFixed(2)}% / ${((1 - p) * 100).toFixed(2)}% (within 4 standard errors of 50/50)`, Math.abs(p - 0.5) < 4 * sigma, `p=${p}, 4σ=${4 * sigma}`);
// Different sample, to make sure it isn't one lucky draw: chi-square on 4 independent batches of 10,000.
let chi = 0;
for (let b = 0; b < 4; b++) { const r = await one(`select count(*) filter (where rec_variant_of(gen_random_uuid()) = 'embedding') as e from generate_series(1, 10000)`); chi += ((Number(r.e) - 5000) ** 2) / 2500; }
check(`A2 four independent batches are each consistent with 50/50 (chi-square ${chi.toFixed(2)} on 4 df, threshold 18.5 for p<0.001)`, chi < 18.5);
const mine = {}; for (const who of ['alice', 'bob', 'carol', 'dave', 'erin']) mine[who] = (await as(who, `select my_rec_variant() v`)).rows[0].v;
let stable = true; for (let i = 0; i < 5; i++) for (const who of Object.keys(mine)) if ((await as(who, `select my_rec_variant() v`)).rows[0].v !== mine[who]) stable = false;
check('A3 the same person gets the same variant on every request (5 repeats × 5 people)', stable);
check('A4 the variant is a pure function of the account id: it does not change when the profile changes', await (async () => { await as('bob', `update profiles set headline='New headline', skills='{Rust}' where id=$1`, [U.bob]); return (await as('bob', `select my_rec_variant() v`)).rows[0].v === mine.bob; })());
check('A5 nobody can choose their group: a client claiming the other variant is overwritten by the server', await (async () => {
  const wrong = mine.bob === 'control' ? 'embedding' : 'control';
  const mk = await mkProject('alice', 'Probe');
  await as('bob', `insert into discovery_events (user_id, project_id, kind, surface, variant) values ($1,$2,'impression','discover',$3)`, [U.bob, mk, wrong]);
  return (await one(`select variant from discovery_events where user_id=$1 and project_id=$2`, [U.bob, mk])).variant === mine.bob;
})());
check('A6 there is no writable column that stores a person\'s group (it cannot be edited)', (await su(`select 1 from information_schema.columns where table_schema='public' and table_name in ('profiles','applications') and column_name in ('variant','rec_variant','experiment_group')`)).length === 0);
check('A7 a brand-new account is assigned immediately (no waiting for activity)', ['control', 'embedding'].includes((await as('grace', `select my_rec_variant() v`)).rows[0]?.v));

// ═════════ 2. Events: the app's exact write, deduplication, attribution ═════════
console.log('\n— events and deduplication');
const P = await mkProject('alice', 'StudyMate');
const R = (await as('alice', `insert into project_roles (project_id, title, skills, hours_per_week) values ($1,'Frontend','{React}',6) returning id`, [P])).rows[0].id;
// This is the statement PostgREST sends for supabase.from('discovery_events').upsert(rows, { onConflict: 'user_id,project_id,kind,surface,day', ignoreDuplicates: true }).
const send = (who, rows) => as(who, `insert into discovery_events (project_id, kind, surface, rank, score, user_id, variant) select * from jsonb_to_recordset($1::jsonb) as t(project_id uuid, kind text, surface text, rank int, score int, user_id uuid, variant text) on conflict (user_id, project_id, kind, surface, day) do nothing`, [JSON.stringify(rows)]);
const row = (who, o = {}) => ({ project_id: P, kind: 'impression', surface: 'discover', rank: 2, score: 71, user_id: U[who], variant: 'control', ...o });
check('B1 the app\'s upsert works (conflict target includes the server-set day)', !(await send('carol', [row('carol')])).err);
await send('carol', [row('carol')]); await send('carol', [row('carol', { rank: 5, score: 40 })]);
const c = await su(`select rank, score, variant from discovery_events where user_id=$1 and kind='impression' and surface='discover'`, [U.carol]);
check('B2 the same project, placement and day logged three times is one row, keeping the first rank and score', c.length === 1 && c[0].rank === 2 && c[0].score === 71);
check('B3 a batch that contains the same event twice is accepted and stores one row', !(await send('dave', [row('dave'), row('dave')])).err && (await su(`select 1 from discovery_events where user_id=$1`, [U.dave])).length === 1);
await send('carol', [row('carol', { surface: 'home' }), row('carol', { kind: 'open' })]);
check('B4 a different placement, or an open instead of an impression, is its own event', (await su(`select 1 from discovery_events where user_id=$1`, [U.carol])).length === 3);
await su(`insert into discovery_events (user_id, project_id, kind, surface, rank, variant, day) values ($1,$2,'impression','discover',1,$3,(now() at time zone 'utc')::date + 1)`, [U.carol, P, mine.carol ?? 'control']);
check('B5 the same event on another day counts again', (await su(`select 1 from discovery_events where user_id=$1 and kind='impression' and surface='discover'`, [U.carol])).length === 2);
const carolVariant = (await one(`select rec_variant_of($1) v`, [U.carol])).v;
check('B6 the stored variant is the person\'s real one, whatever the app sent (the app sent "control")', (await su(`select distinct variant from discovery_events where user_id=$1`, [U.carol])).every((r) => r.variant === carolVariant));
check('B7 rank outside 1–1000 and score outside 0–100 are refused (bad data cannot enter)', denied(await send('erin', [row('erin', { rank: 5000 })])) && denied(await send('erin', [row('erin', { score: 150 })])));
check('B8 someone else\'s project id that does not exist is refused (no orphan events)', denied(await send('erin', [row('erin', { project_id: '00000000-0000-4000-8000-0000000000ff' })])));
check('B9 an unknown placement is refused', denied(await send('erin', [row('erin', { surface: 'popup' })])));
check('B10 a signed-out visitor cannot log events', denied(await as('anon', `insert into discovery_events (user_id, project_id, kind, surface, variant) values ($1,$2,'impression','discover','control')`, [U.erin, P])));
check('B11 nobody reads another person\'s events, and the log cannot be edited or deleted', (await as('frank', `select 1 from discovery_events`)).rows.length === 0
  && (await as('carol', `update discovery_events set rank=1 returning id`)).rows.length === 0 && (await as('carol', `delete from discovery_events returning id`)).rows.length === 0);

// Application attribution
const apply = (who, src, rank) => as(who, `insert into applications (project_id, role_id, applicant_id, message, week1_proposal, stake_agreed_hours, source, source_rank) values ($1,$2,$3,'hi','Build the sign-up screen first.',5,$4,$5) returning id`, [P, R, U[who], src, rank]);
const a1 = await apply('carol', 'discover', 2);
check('C1 an application keeps the placement and rank it came from, and the person\'s real variant', (await one(`select source, source_rank, source_variant from applications where id=$1`, [a1.rows[0]?.id])).source_variant === carolVariant && (await one(`select source, source_rank from applications where id=$1`, [a1.rows[0].id])).source_rank === 2, a1.err);
const a2 = await as('dave', `insert into applications (project_id, role_id, applicant_id, message, week1_proposal, stake_agreed_hours) values ($1,$2,$3,'hi','Build the sign-up screen first.',5) returning id`, [P, R, U.dave]);
check('C2 an application that did not come from a list is recorded as "direct"', (await one(`select source from applications where id=$1`, [a2.rows[0]?.id])).source === 'direct', a2.err);
check('C3 a second application to the same role by the same person is refused (no duplicate attribution)', denied(await apply('carol', 'discover', 3)));
check('C4 a client cannot claim the other variant on an application', await (async () => { const r = await as('erin', `insert into applications (project_id, role_id, applicant_id, message, week1_proposal, stake_agreed_hours, source_variant) values ($1,$2,$3,'hi','Build the sign-up screen first.',5,$4) returning source_variant`, [P, R, U.erin, (await one(`select rec_variant_of($1) v`, [U.erin])).v === 'control' ? 'embedding' : 'control']); return r.rows[0]?.source_variant === (await one(`select rec_variant_of($1) v`, [U.erin])).v; })());

// ═════════ 3. The evaluation query ═════════
console.log('\n— evaluation (supabase/evaluate_recommendations.sql)');
// Everyone saw the project; carol and erin open it; carol, dave and erin applied; alice accepts carol and erin; carol becomes a contributor with acknowledged proof.
for (const who of ['bob', 'dave', 'erin', 'frank']) await send(who, [row(who)]);
await send('erin', [row('erin', { kind: 'open' })]);
await as('alice', `select decide_application($1,'accepted')`, [a1.rows[0].id]);
const eApp = (await su(`select id from applications where applicant_id=$1`, [U.erin]))[0]?.id;
if (eApp) await as('alice', `select decide_application($1,'accepted')`, [eApp]);
const ck = await su(`insert into pulse_checkins (project_id, user_id, cycle_start, status, proof_url, summary, evidence_type, my_part, review_status) values ($1,$2,now(),'completed','https://github.com/x/y/pull/1','Shipped sign-up','github_pr','The form','acknowledged') returning id`, [P, U.carol]).catch((e) => ({ err: e.message }));
check('D1 an acknowledged, completed check-in with proof can be recorded for the accepted contributor', Array.isArray(ck) && ck.length === 1, ck.err);
const sql = readFileSync(new URL('../evaluate_recommendations.sql', import.meta.url), 'utf8');
const res = await su(sql.replace(/;\s*$/, ''));
// Expected, computed independently from the raw tables. An application only counts if it was made after the person first saw something (erin applied BEFORE she was shown the project, so she must not be credited).
const people = await su(`select e.user_id, e.variant from discovery_events e where e.kind='impression' group by 1,2`);
const exp = {};
for (const { user_id, variant } of people) {
  const x = (exp[variant] ??= { people: 0, opened: 0, applied: 0, accepted: 0, contributors: 0, meaningful: 0 });
  x.people++;
  const apps = await su(`select a.status, a.project_id, (exists (select 1 from project_members m where m.project_id=a.project_id and m.user_id=a.applicant_id)) as member, (exists (select 1 from pulse_checkins k where k.project_id=a.project_id and k.user_id=a.applicant_id and k.status='completed' and k.review_status='acknowledged' and k.proof_url is not null)) as proof from applications a where a.applicant_id=$1 and a.created_at >= (select min(e2.created_at) from discovery_events e2 where e2.user_id=$1 and e2.kind='impression')`, [user_id]);
  if ((await su(`select 1 from discovery_events where user_id=$1 and kind='open'`, [user_id])).length) x.opened++;
  if (apps.length) x.applied++;
  if (apps.some((a) => a.status === 'accepted')) x.accepted++;
  if (apps.some((a) => a.status === 'accepted' && a.member)) x.contributors++;
  if (apps.some((a) => a.status === 'accepted' && a.proof)) x.meaningful++;
}
const same = res.length > 0 && res.every((r) => { const e = exp[r.variant]; return e && Number(r.people) === e.people && Number(r.opened) === e.opened && Number(r.applied) === e.applied && Number(r.accepted) === e.accepted && Number(r.contributors) === e.contributors && Number(r.meaningful) === e.meaningful; });
check('D2 per-person counts (exposed, opened, applied, accepted, contributor, meaningful) match an independent count from the raw tables', same, JSON.stringify({ res: res.map((r) => ({ v: r.variant, people: r.people, opened: r.opened, applied: r.applied, accepted: r.accepted, contributors: r.contributors, meaningful: r.meaningful })), exp }));
check('D2b an application made before the person was shown anything is not credited to the recommendations', (await su(`select 1 from applications a where a.applicant_id=$1 and a.created_at < (select min(created_at) from discovery_events where user_id=$1 and kind='impression')`, [U.erin])).length === 1 && Number(res.find((r) => r.variant === carolVariant)?.applied) >= 1);
check('D3 the report counts people once however many impressions they have', res.every((r) => Number(r.people) <= people.length));

// ═════════ 4. Migration 049: privacy of the group, scoring version, internal and test accounts ═════════
console.log('\n— 049 privacy');
const realOf = async (who) => (await one(`select rec_variant_of($1) v`, [U[who]])).v;
check('P1 a signed-in person can read their own group (function and my_rec_variant agree)', (await as('bob', `select rec_variant_of($1) v`, [U.bob])).rows[0]?.v === await realOf('bob') && (await as('bob', `select my_rec_variant() v`)).rows[0]?.v === await realOf('bob'));
check('P2 a signed-in person asking about someone else gets nothing, not their group', (await as('bob', `select rec_variant_of($1) v`, [U.carol])).rows[0]?.v === null && (await as('bob', `select rec_variant_of($1) v`, [U.alice])).rows[0]?.v === null);
check('P3 every other signed-in person is refused the same way (4 people x 4 targets)', await (async () => { for (const a of ['alice', 'carol', 'dave', 'erin']) for (const b of ['bob', 'carol', 'dave', 'alice']) if (a !== b && (await as(a, `select rec_variant_of($1) v`, [U[b]])).rows[0]?.v !== null) return false; return true; })());
check('P4 signed out: neither function can be called', denied(await as('anon', `select rec_variant_of($1)`, [U.bob])) && denied(await as('anon', `select my_rec_variant()`)));
check('P5 the SQL editor and service role (no signed-in person) can still look anyone up, for reports', (await realOf('carol')) === carolVariant && ['control', 'embedding'].includes(await realOf('bob')) && ['control', 'embedding'].includes(await realOf('alice')));
check('P6 assignment is unchanged by the fix: still a stable 50/50 split, and the same answer the 041 formula gives', await (async () => { const r = await one(`select count(*) filter (where rec_variant_of(gen_random_uuid()) = 'embedding') as e, count(*) filter (where rec_variant_of(u) is distinct from (case when (('x' || substr(md5(u::text), 1, 8))::bit(32)::int & 1) = 0 then 'control' else 'embedding' end)) as different from (select gen_random_uuid() u from generate_series(1, 20000)) t, lateral (select 1) z`); return Math.abs(Number(r.e) / 20000 - 0.5) < 4 * Math.sqrt(0.25 / 20000) && Number(r.different) === 0; })());
check('P7 the events and applications triggers still work for signed-in people (the stored group is the real one)', (await su(`select distinct variant from discovery_events where user_id=$1`, [U.carol])).every((r) => r.variant === carolVariant)
  && (await one(`select source_variant from applications where id=$1`, [a1.rows[0].id])).source_variant === carolVariant);
check('P8 a person cannot write another person\'s event even to learn their group (refused, nothing stored)', denied(await as('bob', `insert into discovery_events (user_id, project_id, kind, surface, variant) values ($1,$2,'open','discover','control')`, [U.alice, P])));

console.log('\n— 049 scoring version');
const ev = (who, surface, ver, with_) => as(who, `insert into discovery_events (project_id, kind, surface, rank, score, user_id, variant, scoring_version, ranked_with) values ($1,'impression',$2,1,50,$3,'control',$4,$5) on conflict do nothing returning id`, [P2, surface, U[who], ver, with_]);
const P2 = await mkProject('alice', 'SecondProj');
const R2 = (await as('alice', `insert into project_roles (project_id, title, skills, hours_per_week) values ($1,'Backend','{Node.js}',6) returning id`, [P2])).rows[0].id;
const bobV = await realOf('bob'), carolV = carolVariant;
const who = {}; for (const n of ['bob', 'dave', 'erin', 'frank', 'grace']) who[n] = await realOf(n);
const ctl = Object.keys(who).find((n) => who[n] === 'control'), emb = Object.keys(who).find((n) => who[n] === 'embedding');
check('S1 both groups are present among the test people (so the next checks cover both)', !!ctl && !!emb, JSON.stringify(who));
check('S2 an impression stores the scoring version and what ranked it', !(await ev(emb, 'discover', 'w1:3fa9c2d1', 'embedding')).err && (await one(`select scoring_version, ranked_with from discovery_events where user_id=$1 and project_id=$2`, [U[emb], P2])).scoring_version === 'w1:3fa9c2d1');
check('S3 someone in the control group is never recorded as ranked with embeddings, whatever the app sends', !(await ev(ctl, 'discover', 'w1:3fa9c2d1', 'embedding')).err && (await one(`select ranked_with from discovery_events where user_id=$1 and project_id=$2`, [U[ctl], P2])).ranked_with === 'weighted');
check('S4 a malformed version or an unknown "ranked with" is refused', denied(await ev(emb, 'home', 'bad version!', 'weighted')) && denied(await ev(emb, 'top_picks', 'w1:ok', 'magic')) && denied(await ev(emb, 'similar', 'x'.repeat(41), 'weighted')));
check('S5 an event without a version (older app, or search) is accepted and stored empty', !(await as('frank', `insert into discovery_events (project_id, kind, surface, user_id, variant) values ($1,'impression','search',$2,'control')`, [P2, U.frank])).err && (await one(`select scoring_version, ranked_with from discovery_events where user_id=$1 and surface='search'`, [U.frank])).scoring_version === null);
const ap = await as(emb, `insert into applications (project_id, role_id, applicant_id, message, week1_proposal, stake_agreed_hours, source, source_scoring_version, source_ranked_with) values ($1,$2,$3,'hi','Build the API first.',5,'discover','FORGED','weighted') returning id`, [P2, R2, U[emb]]);
const ar = ap.rows[0] && (await one(`select source_scoring_version v, source_ranked_with w from applications where id=$1`, [ap.rows[0].id]));
check('S6 an application takes its scoring from the person\'s own latest impression of that project, ignoring what the client claims', !!ar && ar.v === 'w1:3fa9c2d1' && ar.w === 'embedding', JSON.stringify(ar) + (ap.err ?? ''));
await as(emb, `update applications set source_scoring_version='FORGED', source_ranked_with='weighted' where id=$1`, [ap.rows[0]?.id]);
check('S7 it cannot be rewritten afterwards', (await one(`select source_scoring_version v from applications where id=$1`, [ap.rows[0]?.id])).v === 'w1:3fa9c2d1');
const ap2 = await as('grace', `insert into applications (project_id, role_id, applicant_id, message, week1_proposal, stake_agreed_hours) values ($1,$2,$3,'hi','Build the API first.',5) returning id`, [P2, R2, U.grace]);
check('S8 an application with no earlier impression has no scoring version (it was not recommended)', !!ap2.rows[0] && (await one(`select source_scoring_version v from applications where id=$1`, [ap2.rows[0].id])).v === null, ap2.err);
check('S9 historical rows are untouched: events written before 049 read as "unknown" in the report by scoring', await (async () => { await su(`insert into discovery_events (user_id, project_id, kind, surface, variant, scoring_version, ranked_with, day) values ($1,$2,'impression','other','control',null,null,(now() at time zone 'utc')::date - 1)`, [U.dave, P2]); const r = await su(`select * from recommendation_report_by_scoring(30)`); return r.some((x) => x.scoring_version === 'unknown') && r.some((x) => x.scoring_version === 'w1:3fa9c2d1'); })());

console.log('\n— 049 internal and test accounts');
const kind = async (n) => (await one(`select account_kind($1) k`, [U[n]])).k;
check('K1 an ordinary account is a member', (await kind('dave')) === 'member');
await su(`select set_account_kind($1,'test')`, [U.dave]);
check('K2 an account flagged in app metadata from the editor is a test account', (await kind('dave')) === 'test' && (await one(`select raw_app_meta_data->>'account_kind' k from auth.users where id=$1`, [U.dave])).k === 'test');
await su(`insert into admins (user_id) values ($1) on conflict do nothing`, [U.alice]);
check('K3 an administrator is internal without anyone listing them', (await kind('alice')) === 'internal');
await su(`insert into internal_email_rules (pattern, note) values ('%@test.dev', 'the whole test domain')`);
check('K4 an email rule catches a whole domain (no list of ids)', (await kind('erin')) === 'test' && (await kind('frank')) === 'test');
check('K5 clearing the flag and the rule returns an account to member', await (async () => { await su(`delete from internal_email_rules`); await su(`select set_account_kind($1,'member')`, [U.dave]); return (await kind('dave')) === 'member' && (await kind('erin')) === 'member'; })());
check('K6 a bad kind is refused, and an unknown account is refused', await (async () => { const a = await su(`select set_account_kind($1,'wizard')`, [U.bob]).then(() => false, () => true); const b = await su(`select set_account_kind('00000000-0000-4000-8000-0000000000aa','test')`).then(() => false, () => true); return a && b; })());
check('K7 nobody signed in can read or change account kinds, the rules or the flag', denied(await as('bob', `select account_kind($1)`, [U.bob])) && denied(await as('bob', `select set_account_kind($1,'member')`, [U.bob])) && denied(await as('anon', `select account_kind($1)`, [U.bob]))
  && denied(await as('bob', `select * from internal_email_rules`)) && denied(await as('bob', `insert into internal_email_rules (pattern) values ('%@x.dev')`)) && denied(await as('bob', `update auth.users set raw_app_meta_data = '{"account_kind":"test"}' where id=$1`, [U.bob])));
// The reports leave out test and internal accounts.
const before = Number((await su(`select coalesce(sum(impressions),0) n from recommendation_report(30)`))[0].n);
await su(`select set_account_kind($1,'test')`, [U.carol]);
const after = Number((await su(`select coalesce(sum(impressions),0) n from recommendation_report(30)`))[0].n);
const carolImps = Number((await one(`select count(*) n from discovery_events where user_id=$1 and kind='impression'`, [U.carol])).n);
check('K8 recommendation_report stops counting an account the moment it is marked test', carolImps > 0 && before - after >= 1 && after < before, `${before} -> ${after}`);
check('K9 the by-scoring report leaves them out too', await (async () => { await su(`select set_account_kind($1,'member')`, [U.carol]); const a = Number((await su(`select coalesce(sum(impressions),0) n from recommendation_report_by_scoring(30)`))[0].n); await su(`select set_account_kind($1,'test')`, [U.carol]); const b = Number((await su(`select coalesce(sum(impressions),0) n from recommendation_report_by_scoring(30)`))[0].n); await su(`select set_account_kind($1,'member')`, [U.carol]); return b < a; })());
await su(`select set_account_kind($1,'member')`, [U.carol]);
check('K10 recommendation_lift also excludes them (application share counts members only)', await (async () => { const a = (await su(`select * from recommendation_lift(30)`))[0]; await su(`select set_account_kind($1,'test')`, [U.carol]); const b = (await su(`select * from recommendation_lift(30)`))[0]; await su(`select set_account_kind($1,'member')`, [U.carol]); return a && b && Number(b.control_impressions) + Number(b.embedding_impressions) < Number(a.control_impressions) + Number(a.embedding_impressions); })());
check('K11 the evaluation query leaves them out (see supabase/evaluate_recommendations.sql)', await (async () => { const sql = readFileSync(new URL('../evaluate_recommendations.sql', import.meta.url), 'utf8').replace(/;\s*$/, ''); const a = (await su(sql)).reduce((n, r) => n + Number(r.people), 0); for (const n of ['carol', 'bob', 'dave', 'frank', 'erin']) await su(`select set_account_kind($1,'test')`, [U[n]]); const b = (await su(sql)).reduce((n, r) => n + Number(r.people), 0); return a > 0 && b < a; })());
done();
