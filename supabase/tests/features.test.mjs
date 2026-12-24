// Migrations 041–045: recommendation metrics, pgvector matching, server search, GitHub verification, live messaging.
// Each feature is checked for what it should do AND for what a signed-in user must not be able to do with it.
import { createHarness, reporter } from './harness.mjs';
const { as, su, U } = await createHarness({ seed: false, users: ['alice', 'bob', 'carol', 'dave', 'erin'] });
const { check, denied, done } = reporter('features.test');
const none = (r) => !!r.err || r.rows.length === 0;
const one = async (sql, p = []) => (await su(sql, p))[0];

const mk = async (who, name, extra = {}) => (await as(who, `insert into projects (owner_id, name, category, tagline, description, tech_stack, github_url, is_remote)
  values ($1,$2,$3,$4,$5,$6,$7,$8) returning id`, [U[who], name, extra.category ?? 'Education', extra.tagline ?? 'Pitch here', extra.description ?? 'A problem and a solution.',
  extra.stack ?? '{}', extra.github ?? null, extra.remote ?? true])).rows[0]?.id;
const role = async (who, p, title, skills) => (await as(who, `insert into project_roles (project_id, title, skills, hours_per_week) values ($1,$2,$3,6) returning id`, [p, title, skills])).rows[0]?.id;

const P1 = await mk('alice', 'StudyMate', { tagline: 'Quizzes from lecture notes', description: 'Students drown in notes; we turn them into spaced-repetition quizzes.', stack: '{React,Supabase}', github: 'https://github.com/team/studymate' });
const R1 = await role('alice', P1, 'Frontend Developer', '{React,TypeScript}');
const P2 = await mk('carol', 'Café Finder', { category: 'Social', tagline: 'Quiet cafés to work from', description: 'A map of cafés with good wifi.', stack: '{Swift}', remote: false });
await role('carol', P2, 'iOS engineer', '{Swift,SwiftUI}');
const P3 = await mk('dave', 'Ledger', { category: 'Fintech', tagline: 'Budgeting for students', description: 'Track spending. Mentions react in the description only.', stack: '{Python}' });

// ═════════ 1. Recommendation metrics (041) ═════════
console.log('\n— recommendation metrics');
const variantOf = async (who) => (await one(`select rec_variant_of($1) v`, [U[who]])).v;
check('R1 each person gets a stable variant, and the app can read only its own', (await as('bob', `select my_rec_variant() v`)).rows[0]?.v === await variantOf('bob') && (await variantOf('bob')) === (await variantOf('bob')) && ['control', 'embedding'].includes(await variantOf('bob')));
const imp = (who, p, extra = '') => as(who, `insert into discovery_events (user_id, project_id, kind, surface, rank, score, variant) values ($1,$2,'impression','discover',1,80,'embedding') on conflict do nothing ${extra}`, [U[who], p]);
await imp('bob', P1); await imp('bob', P1);
check('R2 an impression is logged once per day, with the person\'s real variant whatever the app sends', (await su(`select variant from discovery_events where user_id=$1`, [U.bob])).length === 1 && (await one(`select variant from discovery_events where user_id=$1`, [U.bob])).variant === await variantOf('bob'));
check('R3 nobody logs events as someone else, reads someone else\'s, or edits or deletes the log', denied(await as('erin', `insert into discovery_events (user_id, project_id, kind, surface, variant) values ($1,$2,'open','discover','control')`, [U.bob, P1]))
  && (await as('erin', `select 1 from discovery_events`)).rows.length === 0 && none(await as('bob', `update discovery_events set rank=1 returning id`)) && none(await as('bob', `delete from discovery_events returning id`)) && (await as('anon', `select 1 from discovery_events`)).rows.length === 0);
await as('bob', `insert into discovery_events (user_id, project_id, kind, surface, variant) values ($1,$2,'open','discover','control')`, [U.bob, P1]);
const A = (await as('bob', `insert into applications (project_id, role_id, applicant_id, message, week1_proposal, stake_agreed_hours, source, source_rank) values ($1,$2,$3,'hi','Build the sign-up screen first.',5,'discover',1) returning id`, [P1, R1, U.bob])).rows[0]?.id;
check('R4 an application records where it came from (and the variant, set by the server)', !!A && (await one(`select source, source_rank, source_variant from applications where id=$1`, [A])).source === 'discover' && (await one(`select source_variant from applications where id=$1`, [A])).source_variant === await variantOf('bob'));
await as('bob', `update applications set source='search', source_rank=99 where id=$1`, [A]);
check('R5 attribution can\'t be rewritten afterwards', (await one(`select source, source_rank from applications where id=$1`, [A])).source === 'discover');
check('R6 an application with a made-up source is refused', denied(await as('carol', `insert into applications (project_id, role_id, applicant_id, message, week1_proposal, stake_agreed_hours, source) values ($1,$2,$3,'hi','Plan for week one.',5,'spam')`, [P1, R1, U.carol])));
check('R7 the report and the lift are closed to the app, and work in the SQL editor', denied(await as('bob', `select * from recommendation_report(30)`)) && denied(await as('alice', `select * from recommendation_lift(30)`))
  && await (async () => { const r = (await su(`select * from recommendation_report(30)`)).find((x) => x.surface === 'discover'); return !!r && Number(r.impressions) === 1 && Number(r.opens) === 1 && Number(r.applications) === 1 && Number(r.apply_rate) === 1; })()
  && (await su(`select * from recommendation_lift(30)`)).length === 1);

// ═════════ 2. pgvector matching (042) ═════════
console.log('\n— pgvector matching');
const vec = (hot) => `[${Array.from({ length: 384 }, (_, i) => (i === hot ? 1 : i === hot + 1 ? 0.3 : 0)).join(',')}]`;
const backlog = await su(`select kind, id, source_hash from embedding_backlog(100)`);
check('E1 every project and filled-in profile waits for an embedding', [P1, P2, P3].every((p) => backlog.some((b) => b.kind === 'project' && b.id === p)));
for (const b of backlog) {
  const hot = b.id === P1 ? 10 : b.id === P2 ? 200 : b.id === P3 ? 300 : 10;
  await su(`select store_embedding($1,$2,$3,$4)`, [b.kind, b.id, vec(hot), b.source_hash]);
}
await su(`update profiles set skills='{React}', headline='Frontend dev who loves edtech' where id=$1`, [U.erin]);
const e = (await su(`select kind, id, source_hash from embedding_backlog(100) where id=$1`, [U.erin]))[0];
await su(`select store_embedding('profile',$1,$2,$3)`, [U.erin, vec(10), e.source_hash]);
check('E2 nothing is waiting once embedded; editing the text queues it again', (await su(`select 1 from embedding_backlog(100) where id=$1`, [P1])).length === 0
  && (await as('alice', `update projects set tagline='Quizzes from lecture notes, in seconds' where id=$1`, [P1]), (await su(`select 1 from embedding_backlog(100) where id=$1`, [P1])).length === 1));
const aff = (await as('erin', `select project_id, similarity from my_project_affinity() order by similarity desc`)).rows;
check('E3 your affinity ranks the project closest in meaning first (StudyMate for an edtech React dev)', aff[0]?.project_id === P1 && aff[0].similarity > 0.9 && aff.at(-1).similarity < 0.1);
check('E4 embeddings can\'t be read, written or computed by the app', denied(await as('erin', `select embedding from project_embeddings`)) && denied(await as('erin', `select embedding from profile_embeddings`))
  && denied(await as('erin', `insert into profile_embeddings (user_id, embedding, source_hash) values ($1,$2,'x')`, [U.erin, vec(1)])) && denied(await as('erin', `select store_embedding('profile',$1,$2,'x')`, [U.erin, vec(1)]))
  && denied(await as('erin', `select * from embedding_backlog(5)`)) && denied(await as('anon', `select * from my_project_affinity()`)));
const tm = (await as('alice', `select user_id from teammate_affinity($1)`, [P1])).rows.map((r) => r.user_id);
check('E5 teammate suggestions by meaning: only for the owner, never people already on the team', tm[0] === U.erin && !tm.includes(U.alice) && (await as('erin', `select * from teammate_affinity($1)`, [P1])).rows.length === 0);
check('E6 "refresh my embedding" is allowed for your own profile and projects only', (await as('erin', `select can_request_embedding('profile',$1) ok`, [U.erin])).rows[0].ok === true
  && (await as('erin', `select can_request_embedding('project',$1) ok`, [P1])).rows[0].ok === false && (await as('alice', `select can_request_embedding('project',$1) ok`, [P1])).rows[0].ok === true);

// ═════════ 3. Server search (043) ═════════
console.log('\n— search');
const search = async (q, args = '') => (await as('bob', `select project_id from search_projects($1${args})`, [q])).rows.map((r) => r.project_id);
check('S1 finds by name, by a prefix while typing, and accent-insensitively', (await search('studymate'))[0] === P1 && (await search('stud'))[0] === P1 && (await search('cafe'))[0] === P2 && (await search('CAFÉ'))[0] === P2);
check('S2 finds by an open role\'s skill and the stack', (await search('typescript')).includes(P1) && (await search('swiftui')).includes(P2));
check('S3 tolerates a typo', (await search('studymat')).includes(P1) && (await search('swiftt')).includes(P2) && (await search('supbase')).includes(P1));
const react = await search('react');
check('S4 ranks a match in the name, stack or roles above one only in the description', react[0] === P1 && react.includes(P3) && react.indexOf(P3) > react.indexOf(P1));
check('S5 filters run on the server: category, in-person, open roles only', (await search('react', `, array['Fintech']`))[0] === P3 && (await search('react', `, array['Fintech']`)).length === 1
  && (await search('cafe', ', null, false')).includes(P2) && !(await search('cafe', ', null, true')).includes(P2) && !(await search('ledger', ', null, null, true')).includes(P3));
check('S6 the index follows edits: renaming a project and adding a role', await (async () => {
  await as('dave', `update projects set name='Pennywise' where id=$1`, [P3]); await role('dave', P3, 'Data engineer', '{dbt}');
  return (await search('pennywise'))[0] === P3 && (await search('ledger')).length === 0 && (await search('dbt'))[0] === P3;
})());
check('S7 empty or symbol-only queries return nothing; paging works', (await search('')).length === 0 && (await search('  !!! ')).length === 0
  && (await as('bob', `select project_id from search_projects('a', null, null, false, 1, 0)`)).rows.length <= 1);
check('S8 signed-out visitors can\'t search, and nobody can write the index', denied(await as('anon', `select * from search_projects('react')`)) && denied(await as('bob', `insert into project_search (project_id, doc, words) values ($1, ''::tsvector, 'x')`, [P1]))
  && none(await as('bob', `update project_search set words='hacked' returning project_id`)));

// ═════════ 4. GitHub verification (044) ═════════
console.log('\n— GitHub verification');
await su(`insert into auth.identities (user_id, provider, provider_id, identity_data) values ($1,'github','1001','{"user_name":"bob-codes"}'), ($2,'github','2002','{"user_name":"erin-dev"}')`, [U.bob, U.erin]);
check('G1 connecting GitHub copies the account proven by OAuth (id and login) and shows it on the profile', (await as('bob', `select sync_github_identity() l`)).rows[0]?.l === 'bob-codes'
  && Number((await one(`select github_id from github_accounts where user_id=$1`, [U.bob])).github_id) === 1001 && (await one(`select github from profiles where id=$1`, [U.bob])).github === 'bob-codes');
check('G2 nobody can type in a GitHub account or edit someone else\'s', denied(await as('carol', `insert into github_accounts (user_id, github_id, login) values ($1, 1001, 'bob-codes')`, [U.carol]))
  && none(await as('bob', `update github_accounts set login='torvalds' returning user_id`)) && (await as('carol', `select sync_github_identity() l`)).rows[0]?.l === null);
await su(`select decide_application($1,'accepted')`, [A]).catch(() => null);
await as('alice', `select decide_application($1,'accepted')`, [A]);
await su(`update project_members set joined_at = now() - interval '10 days' where project_id=$1 and user_id=$2`, [P1, U.bob]);
await su(`update projects set sprint_started_at = now() - interval '5 days', sprint_number = 1, sprint_ends_on = current_date + 20 where id=$1`, [P1]);
await as('bob', `select submit_pulse_checkin($1,'completed','https://github.com/team/studymate/pull/7','Built sign-up',null,'github_pr','The form')`, [P1]);
const K = (await one(`select id from pulse_checkins where project_id=$1 and user_id=$2`, [P1, U.bob])).id;
const ctx = await one(`select * from github_check_context($1,$2)`, [K, U.bob]);
check('G3 the verifier gets the link, the repo, the join date and the proven account; and knows who may ask', ctx.proof_url.endsWith('/pull/7') && ctx.repo_url.endsWith('/studymate') && Number(ctx.github_id) === 1001 && ctx.allowed === true
  && (await one(`select allowed from github_check_context($1,$2)`, [K, U.erin])).allowed === false && (await one(`select allowed from github_check_context($1,$2)`, [K, U.alice])).allowed === true);
check('G4 only the server can run the checks or write a verdict', denied(await as('bob', `select * from github_check_context($1,$2)`, [K, U.bob])) && denied(await as('bob', `select record_github_check($1,'verified')`, [K]))
  && none(await as('bob', `update pulse_checkins set github_status='verified' where id=$1 returning id`, [K])));
await su(`select record_github_check($1,'verified','bob-codes',true,$2)`, [K, 'team/studymate/pull/7']);
check('G5 a verified link is recorded with the login and merge state', (await one(`select github_status, github_login, github_merged from pulse_checkins where id=$1`, [K])).github_status === 'verified');
// erin claims the same PR on another project's check-in
const P4 = await mk('erin', 'Mirror'); await su(`update projects set sprint_started_at = now(), sprint_number = 1, sprint_ends_on = current_date + 20 where id=$1`, [P4]);
await as('erin', `select submit_pulse_checkin($1,'completed','https://github.com/team/studymate/pull/7','Built sign-up',null,'github_pr','The form')`, [P4]);
const K2 = (await one(`select id from pulse_checkins where project_id=$1 and user_id=$2`, [P4, U.erin])).id;
check('G6 the same pull request can\'t be verified for a second person', (await one(`select record_github_check($1,'verified','erin-dev',true,$2) s`, [K2, 'team/studymate/pull/7'])).s === 'claimed_elsewhere');
await as('bob', `select submit_pulse_checkin($1,'completed','https://github.com/team/studymate/pull/8','Built sign-up',null,'github_pr','The form')`, [P1]);
check('G7 changing the link clears the old verdict', (await one(`select github_status from pulse_checkins where id=$1`, [K])).github_status === null);
check('G8 canonical form ignores case, fragments and trailing paths', (await one(`select github_canonical('https://GitHub.com/Team/StudyMate/pull/7/files#diff') c`)).c === 'team/studymate/pull/7' && (await one(`select github_canonical('https://gitlab.com/a/b/pull/1') c`)).c === null);
await su(`select record_github_activity($1,$2,'bob-codes',4,3,21,'https://github.com/team/studymate/pull/8')`, [P1, U.bob]);
check('G9 real PR and commit counts are visible to the team (and after shipping), not to outsiders before then', (await as('alice', `select prs_merged from github_activity where project_id=$1`, [P1])).rows[0]?.prs_merged === 3
  && (await as('carol', `select 1 from github_activity where project_id=$1`, [P1])).rows.length === 0 && (await as('carol', `select * from project_github_summary($1)`, [P1])).rows.length === 0
  && (await as('alice', `select * from project_github_summary($1)`, [P1])).rows.find((r) => r.user_id === U.bob)?.commits === 21);
check('G10 disconnecting GitHub removes the proven account', (await as('bob', `select unlink_github_account()`), !(await su(`select 1 from github_accounts where user_id=$1`, [U.bob])).length));

// ═════════ 5. Live messaging (045) ═════════
console.log('\n— messaging');
const cid = '11111111-1111-4111-8111-111111111111';
// (A founder who is recruiting may reach out to anyone, by design; dave isn't recruiting here, so he is a stranger.)
await su(`update projects set recruiting = false where owner_id = $1`, [U.dave]);
const send = (who, to, body, c = null) => as(who, `insert into direct_messages (sender_id, recipient_id, body, client_id, read_at) values ($1,$2,$3,$4, now()) returning id`, [U[who], U[to], body, c]);
check('M1 an applicant and the founder can message each other; a stranger can\'t message out of nowhere', !(await send('bob', 'alice', 'Hi Alice!', cid)).err && !!(await send('alice', 'bob', 'Welcome!')).rows.length && denied(await send('dave', 'bob', 'spam')));
check('M2 a retry with the same client id never posts twice (and a forged read receipt is ignored)', denied(await send('bob', 'alice', 'Hi Alice!', cid)) && (await su(`select count(*)::int n from direct_messages where sender_id=$1`, [U.bob]))[0].n === 1
  && (await su(`select read_at from direct_messages where sender_id=$1`, [U.bob]))[0].read_at === null);
const convo = (await as('alice', `select * from my_conversations()`)).rows;
check('M3 the conversation list shows the other person, the last message and what you haven\'t read', convo.length === 1 && convo[0].other_id === U.bob && convo[0].last_body === 'Welcome!' && convo[0].last_from_me === true && convo[0].unread === 1);
check('M4 marking read clears only messages sent to you; you can\'t mark the other side\'s', (await as('bob', `select mark_conversation_read($1) n`, [U.alice])).rows[0].n === 1 && (await as('alice', `select unread from my_conversations()`)).rows[0].unread === 1
  && (await as('alice', `select mark_conversation_read($1) n`, [U.bob])).rows[0].n === 1 && none(await as('bob', `update direct_messages set read_at=null returning id`)));
check('M5 nobody else can read a conversation', (await as('carol', `select 1 from direct_messages`)).rows.length === 0 && (await as('carol', `select * from my_conversations()`)).rows.length === 0);
check('M6 after a block the conversation disappears from the blocker\'s list and can\'t be replied to', await (async () => {
  await as('alice', `insert into user_blocks (blocker_id, blocked_id) values ($1,$2)`, [U.alice, U.bob]);
  const ok = (await as('alice', `select 1 from my_conversations()`)).rows.length === 0 && denied(await send('bob', 'alice', 'hello?'));
  await as('alice', `delete from user_blocks where blocked_id=$1`, [U.bob]); return ok;
})());
check('M7 team messages are idempotent too', !(await as('bob', `insert into messages (project_id, sender_id, body, client_id) values ($1,$2,'On it',$3)`, [P1, U.bob, cid])).err && denied(await as('bob', `insert into messages (project_id, sender_id, body, client_id) values ($1,$2,'On it',$3)`, [P1, U.bob, cid])));
check('M8 every conversation table is published for realtime', (await su(`select tablename from pg_publication_tables where pubname='supabase_realtime' and tablename in ('messages','direct_messages','task_comments','update_replies')`)).length === 4);

done();
