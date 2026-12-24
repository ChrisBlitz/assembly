// Scale check: a few thousand rows of everything, then the app's hot queries run AS A SIGNED-IN USER (RLS applied),
// timed, and their plans inspected for index use. PGlite is WebAssembly Postgres on one thread, so it is slower than
// Supabase; the limits below are deliberately loose. A query that scans when it should seek fails here at any speed.
import { createHarness, reporter } from './harness.mjs';
const { db, as, su, U } = await createHarness({ seed: false, users: ['alice', 'bob'] });
const { check, done } = reporter('load.test');
const N = { users: 3000, projects: 5000, events: 40000, dms: 20000, team: 20000, apps: 3000 };

const t0 = Date.now();
await db.exec(`
  insert into auth.users (id, email, raw_user_meta_data)
  select gen_random_uuid(), 'u' || g || '@load.dev', jsonb_build_object('name', 'User ' || g) from generate_series(1, ${N.users}) g;
  update profiles set skills = string_to_array((array['React,TypeScript', 'Python,ML', 'Swift,iOS', 'Go,Postgres', 'Figma,UX'])[1 + (abs(hashtext(id::text)) % 5)], ','),
                      interests = array[(array['Education','Fintech','Health','Climate','Games'])[1 + (abs(hashtext(id::text || 'i')) % 5)]],
                      onboarded_at = now();
  create temp table people as select id, row_number() over () as n from profiles;
  insert into projects (owner_id, name, category, tagline, description, tech_stack, recruiting)
  select (select id from people where n = 1 + (g % ${N.users})), 'Project ' || g || ' ' || (array['Quiz','Ledger','Atlas','Pulse','Harbor','Nimbus'])[1 + g % 6],
         (array['Education','Fintech','Health','Climate','Games','Social','AI / ML','Developer Tools'])[1 + g % 8]::project_category,
         'Pitch number ' || g, 'A longer description for project ' || g || ' about ' || (array['students','budgets','sleep','carbon','puzzles','friends'])[1 + g % 6],
         string_to_array((array['React,Supabase', 'Python,FastAPI', 'Swift', 'Go,Postgres', 'Unity'])[1 + g % 5], ','), g % 3 <> 0
  from generate_series(1, ${N.projects}) g;
  insert into project_roles (project_id, title, skills, hours_per_week)
  select id, (array['Frontend Developer','Backend Developer','Designer','ML Engineer'])[1 + (abs(hashtext(id::text)) % 4)], '{React,TypeScript}', 6 from projects;
  create temp table proj as select id, row_number() over () as n from projects;
  insert into discovery_events (user_id, project_id, kind, surface, rank, variant, day)
  select (select id from people where n = 1 + (g % ${N.users})), (select id from proj where n = 1 + ((g * 7) % ${N.projects})),
         (array['impression','impression','impression','open'])[1 + g % 4], 'discover', 1 + g % 40, rec_variant_of((select id from people where n = 1 + (g % ${N.users}))),
         current_date - (g % 25)
  from generate_series(1, ${N.events}) g on conflict do nothing;
  insert into direct_messages (sender_id, recipient_id, body, created_at)
  select a.id, b.id, 'message ' || g, now() - (g || ' seconds')::interval
  from generate_series(1, ${N.dms}) g join people a on a.n = 1 + (g % 200) join people b on b.n = 1 + ((g * 13 + 1) % 200) where a.id <> b.id;
  insert into messages (project_id, sender_id, body, created_at)
  select pr.id, pr_owner.owner_id, 'team note ' || g, now() - (g || ' seconds')::interval
  from generate_series(1, ${N.team}) g join proj pr on pr.n = 1 + (g % 300) join projects pr_owner on pr_owner.id = pr.id;
  insert into notifications (user_id, type, project_id)
  select (select id from people where n = 1 + (g % ${N.users})), 'new_project', (select id from proj where n = 1 + (g % ${N.projects})) from generate_series(1, 20000) g;
  insert into project_embeddings (project_id, embedding, source_hash)
  select id, (select array_agg(random())::float4[] from generate_series(1, 384) where id is not null)::extensions.vector, 'h' from projects;
  insert into profile_embeddings (user_id, embedding, source_hash)
  select id, (select array_agg(random())::float4[] from generate_series(1, 384) where id is not null)::extensions.vector, 'h' from profiles;
  analyze;
`);
console.log(`seeded in ${((Date.now() - t0) / 1000).toFixed(1)}s:`, (await su(`select (select count(*) from profiles) profiles, (select count(*) from projects) projects, (select count(*) from project_roles) roles, (select count(*) from discovery_events) events, (select count(*) from direct_messages) dms, (select count(*) from messages) team, (select count(*) from notifications) notes`))[0]);

// A busy person to query as: owner of a project with team chat, sender of many DMs.
const busy = (await su(`select owner_id from projects p where exists (select 1 from messages m where m.project_id = p.id) limit 1`))[0].owner_id;
const other = (await su(`select recipient_id from direct_messages where sender_id = $1 limit 1`, [busy]))[0]?.recipient_id;
const project = (await su(`select id from projects where owner_id = $1 limit 1`, [busy]))[0].id;
await su(`insert into project_members (project_id, user_id, role_title) values ($1, $2, 'Dev') on conflict do nothing`, [project, U.bob]);

async function timed(label, sql, params = [], limitMs = 400) {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${busy}', false)`);
  try {
    await db.query(sql, params); // warm
    const runs = [];
    for (let i = 0; i < 3; i++) { const s = performance.now(); await db.query(sql, params); runs.push(performance.now() - s); }
    const plan = (await db.query(`explain ${sql}`, params)).rows.map((r) => r['QUERY PLAN']).join('\n');
    const ms = Math.min(...runs);
    console.log(`  ${label.padEnd(46)} ${ms.toFixed(1).padStart(7)} ms`);
    return { ms, plan, ok: ms < limitMs };
  } finally { await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false)`); }
}

console.log('\n— hot queries as a signed-in user (best of 3)');
const q = {
  search: await timed('search_projects("quiz") top 30', `select * from search_projects('quiz')`),
  searchTypo: await timed('search_projects("harbr") (typo) top 30', `select * from search_projects('harbr')`, [], 1500),
  page: await timed('Discover page: 50 projects with roles', `select p.*, (select json_agg(r) from project_roles r where r.project_id = p.id) roles from projects p order by created_at desc limit 50`),
  thread: await timed('DM thread: last 50 between two people', `select * from direct_messages where (sender_id = $1 and recipient_id = $2) or (sender_id = $2 and recipient_id = $1) order by created_at desc limit 50`, [busy, other]),
  convos: await timed('my_conversations()', `select * from my_conversations()`, [], 800),
  team: await timed('team discussion: last 50 for a project', `select * from messages where project_id = $1 order by created_at desc limit 50`, [project]),
  notes: await timed('inbox: newest 50 notifications', `select * from notifications where user_id = $1 order by created_at desc limit 50`, [busy]),
  affinity: await timed('my_project_affinity() over 5,000 embeddings', `select * from my_project_affinity()`, [], 1500),
  ownEvents: await timed('my discovery events today', `select * from discovery_events where user_id = $1 and day = current_date`, [busy]),
};
// The search function is plpgsql, so EXPLAIN on it shows only a function call: explain its inner query instead.
await su(`select set_config('pg_trgm.word_similarity_threshold', '0.45', false)`);
// At 5,000 rows a scan can be the cheaper choice; forbid it to prove both indexes are usable for when it isn't.
await su(`set enable_seqscan = off`);
const inner = (await su(`explain select project_id from project_search s where s.doc @@ to_tsquery('simple', 'harbr:*') or 'harbr' operator(extensions.<%) s.words`)).map((r) => r['QUERY PLAN']).join('\n');
await su(`set enable_seqscan = on`);
console.log('  search plan:', inner.includes('Bitmap Index Scan') ? 'index (' + [...new Set(inner.match(/on project_search_\w+/g) ?? [])].join(', ') + ')' : 'SCAN');
const rep = await (async () => { const s = performance.now(); await su(`select * from recommendation_report(30)`); return performance.now() - s; })();
console.log(`  ${'recommendation_report(30) over 40k events (admin)'.padEnd(46)} ${rep.toFixed(1).padStart(7)} ms`);

const seeks = (p) => /Index Scan|Index Only Scan|Bitmap Index Scan/.test(p);
check('L1 search uses the full-text and trigram indexes (no scan) and stays fast', q.search.ok && q.searchTypo.ok && /project_search_doc/.test(inner) && /project_search_words/.test(inner));
check('L2 a Discover page of 50 projects with roles is fast', q.page.ok);
check('L3 a DM thread and the conversation list use indexes and stay fast', q.thread.ok && seeks(q.thread.plan) && q.convos.ok);
check('L4 team discussion and the inbox seek by index, not scan', q.team.ok && seeks(q.team.plan) && q.notes.ok && seeks(q.notes.plan));
check('L5 embedding similarity over every project fits a request', q.affinity.ok);
check('L6 discovery events are read by index; the admin report runs in seconds', q.ownEvents.ok && seeks(q.ownEvents.plan) && rep < 5000);
done();
process.exit(0);
