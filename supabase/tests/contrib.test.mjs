// Evidence-based contribution review (migrations 032–033, simplified in 037): a Completed check-in is a self-reported contribution that a
// founder or established teammate can Acknowledge, or Ask to clarify; the contributor answers; every step is kept; only Acknowledged counts.
import { createHarness, reporter } from './harness.mjs';
const { as, su, U } = await createHarness({ seed: false, users: ['alice', 'bob', 'carol', 'dave', 'erin', 'frank'] });
const { check, denied, done } = reporter('contrib.test');
const WEEK = 7 * 86400000;
const name = (id) => Object.keys(U).find((k) => U[k] === id);
const cycle = async (back = 0) => new Date(new Date((await su(`select pulse_cycle_start() c`))[0].c).getTime() - back * WEEK);

const mk = async (owner, title) => (await as(owner, `insert into projects (owner_id, name, category, tagline, description, github_url) values ($1,$2,'Software','Pitch here','A problem and a solution.','https://github.com/a/b') returning id`, [U[owner], title])).rows[0].id;
const member = async (P, who, daysAgo) => { await su(`insert into project_members (project_id, user_id, role_title, joined_at) values ($1,$2,'Engineer', now() - ($3 || ' days')::interval) on conflict do nothing`, [P, U[who], String(daysAgo)]); await su(`update contributions set joined_at = now() - ($3 || ' days')::interval where project_id=$1 and user_id=$2`, [P, U[who], String(daysAgo)]); };
const startedAgo = (P, days = 30) => su(`update projects set sprint_started_at = now() - ($2 || ' days')::interval, sprint_ends_on = least(current_date + 5, (now() at time zone 'utc')::date - $3::int + 30) where id=$1`, [P, String(days), days]);
const sub = (P, who, o = {}) => as(who, `select submit_pulse_checkin($1,$2,$3,$4,$5,$6,$7)`, [P, o.status ?? 'completed', 'url' in o ? o.url : `https://github.com/a/b/pull/${who}`, o.summary ?? 'Built the thing', o.help ?? null, 'et' in o ? o.et : 'github_pr', 'part' in o ? o.part : 'I wrote the API']);
const row = async (P, who, back = 0) => (await su(`select * from pulse_checkins where project_id=$1 and user_id=$2 and cycle_start=$3`, [P, U[who], (await cycle(back)).toISOString()]))[0];
const events = async (id) => (await su(`select action, note, actor_id from contribution_events where checkin_id=$1 order by seq`, [id])).map((e) => e.action);
const note = async (who, type, P) => (await su(`select 1 from notifications where user_id=$1 and type='${type}' and project_id=$2`, [U[who], P])).length;
const ack = (who, id) => as(who, `select acknowledge_contribution($1)`, [id]);
const dispute = (who, id, why = 'The linked PR does not contain this work') => as(who, `select dispute_contribution($1,$2)`, [id, why]);
const clarify = (who, id, n = 'It is in the second commit', url = null) => as(who, `select clarify_contribution($1,$2,$3)`, [id, n, url]);
const resolve = (who, id, outcome = 'acknowledged', n = 'Checked with the team') => as(who, `select resolve_dispute($1,$2,$3)`, [id, outcome, n]);
const ask = (who, id, q = 'Which commit has this work?') => as(who, `select request_clarification($1,$2)`, [id, q]);

// A reviewer who has been quiet (two missed check-ins) cannot review, so reviewers in the other projects get a recent check-in.
const fresh = async (P, who) => su(`insert into pulse_checkins (project_id, user_id, cycle_start, status, proof_url, summary, evidence_type, my_part) values ($1,$2,$3,'in_progress',null,'keeping up',null,null) on conflict do nothing`, [P, U[who], (await cycle(1)).toISOString()]);
// ═════════ A project with a running sprint ═════════
const P = await mk('alice', 'Contribution review');
await member(P, 'bob', 30); await member(P, 'carol', 30); await member(P, 'dave', 0); await member(P, 'frank', 30);
await su(`update project_members set joined_at = now() - interval '30 days' where project_id=$1 and user_id=$2`, [P, U.alice]);
await startedAgo(P, 30);
await su(`update project_members set joined_at = now() - interval '2 hours' where project_id=$1 and user_id=$2`, [P, U.dave]);   // dave joined just now

console.log('\n— submitting');
check('C1 a Completed update needs a description, a link, the kind of evidence and your own part; each is refused if missing', await (async () => {
  const r = [await sub(P, 'bob', { summary: '' }), await sub(P, 'bob', { url: null }), await sub(P, 'bob', { url: 'http://x.com/a' }), await sub(P, 'bob', { et: null }), await sub(P, 'bob', { et: 'telepathy' }), await sub(P, 'bob', { part: '' }), await sub(P, 'bob', { part: '   \n ' }), await sub(P, 'bob', { part: 'x'.repeat(201) })];
  return r.every((x) => !!x.err) && (await su(`select 1 from pulse_checkins where project_id=$1 and user_id=$2`, [P, U.bob])).length === 0;
})());
check('C2 evidence is not just GitHub: a Figma design, a document, a live app, a commit and a pull request are all accepted', await (async () => {
  const done = [await sub(P, 'bob', { et: 'github_pr' }), await sub(P, 'carol', { et: 'figma', url: 'https://figma.com/file/abc', part: 'I designed the onboarding flow' }), await sub(P, 'alice', { et: 'document', url: 'https://docs.example.com/spec', part: 'I wrote the product spec' }), await sub(P, 'dave', { et: 'live_app', url: 'https://app.example.com', part: 'I deployed it' }), await sub(P, 'frank', { et: 'commit', url: 'https://github.com/a/b/commit/abc123', part: 'I fixed the build' })];
  const types = (await su(`select evidence_type from pulse_checkins where project_id=$1 order by evidence_type`, [P])).map((r) => r.evidence_type).join(',');
  return done.every((x) => !x.err) && types === 'commit,document,figma,github_pr,live_app';
})());
const bobRow = await row(P, 'bob'), carolRow = await row(P, 'carol'), aliceRow = await row(P, 'alice'), daveRow = await row(P, 'dave');
check('C3 a new contribution is Pending Review and self-reported: it records the description, link, kind of evidence, their own part, when, and a first history entry', bobRow.review_status === 'pending' && bobRow.my_part === 'I wrote the API' && bobRow.evidence_type === 'github_pr' && !!bobRow.created_at && bobRow.reviewed_by === null && (await events(bobRow.id)).join() === 'submitted');
check('C4 In progress and Blocked updates are not contributions: they have no review status and no evidence rules', await (async () => {
  await su(`insert into project_members (project_id, user_id, role_title, joined_at) values ($1,$2,'QA', now() - interval '20 days')`, [P, U.erin]);
  const a = await sub(P, 'erin', { status: 'in_progress', url: null, et: null, part: null });
  const e = await row(P, 'erin'); await su(`delete from project_members where project_id=$1 and user_id=$2`, [P, U.erin]);
  return !a.err && e.status === 'in_progress' && e.review_status === null && e.evidence_type === null;
})());
check('C5 sending the same week again edits it (still one record, still Pending, edit logged); the same link cannot be claimed in two weeks', await (async () => {
  const r = await sub(P, 'bob', { summary: 'Built the thing, with tests' });
  const n = (await su(`select count(*)::int c from pulse_checkins where project_id=$1 and user_id=$2`, [P, U.bob]))[0].c;
  await su(`insert into pulse_checkins (project_id, user_id, cycle_start, status, proof_url, summary) values ($1,$2,$3,'completed','https://github.com/a/b/pull/old','earlier work')`, [P, U.carol, (await cycle(2)).toISOString()]);
  const dup = await sub(P, 'carol', { url: 'https://github.com/a/b/pull/old', et: 'github_pr' });
  return !r.err && n === 1 && (await row(P, 'bob')).review_status === 'pending' && (await events(bobRow.id)).join() === 'submitted,edited' && !!dup.err && /another week/.test(dup.err);
})());

console.log('\n— who can review');
check('C6 nobody can review their own contribution, the founder included', denied(await ack('bob', bobRow.id)) && denied(await ask('bob', bobRow.id)) && denied(await ack('alice', aliceRow.id)) && denied(await dispute('alice', aliceRow.id)));
check('C7 outsiders, signed-out visitors, a teammate who joined under a day ago and a flagged teammate cannot review', await (async () => {
  const r = [await ack('erin', bobRow.id), await ack('dave', bobRow.id), await ask('dave', bobRow.id), await ack('anon', bobRow.id)];
  await su(`update project_members set joined_at = now() - interval '30 days' where project_id=$1 and user_id=$2`, [P, U.frank]);
  const flagged = (await as('alice', `select * from pulse_status($1)`, [P])).rows.find((x) => x.user_id === U.frank);
  const f = await ack('frank', bobRow.id);
  return r.every((x) => !!x.err) && flagged.health === 'flagged' && !!f.err && (await row(P, 'bob')).review_status === 'pending';
})());

console.log('\n— acknowledging');
check('C8 a founder or an established teammate can acknowledge: the status, reviewer and time are recorded, the contributor is told, history grows', await (async () => {
  const a = await ack('carol', bobRow.id), b = await ack('alice', carolRow.id);
  const r = await row(P, 'bob');
  return !a.err && !b.err && r.review_status === 'acknowledged' && r.reviewed_by === U.carol && !!r.reviewed_at && (await row(P, 'carol')).reviewed_by === U.alice
    && (await events(bobRow.id)).join() === 'submitted,edited,acknowledged' && await note('bob', 'contribution_acknowledged', P) === 1;
})());
check('C9 a reviewed contribution is only reviewed once: acknowledging it again, or asking about it afterwards, is refused', denied(await ack('alice', bobRow.id)) && denied(await ask('alice', bobRow.id)));
check('C10 an acknowledged or disputed update is a record: it cannot be rewritten, replaced or downgraded by the contributor', await (async () => {
  const r = [await sub(P, 'bob', { summary: 'Now it says something else' }), await sub(P, 'bob', { status: 'in_progress', url: null, et: null, part: null }), await sub(P, 'bob', { status: 'blocked', url: null, help: 'x', et: null, part: null })];
  const after = await row(P, 'bob');
  return r.every((x) => !!x.err) && after.status === 'completed' && after.summary === 'Built the thing, with tests' && after.review_status === 'acknowledged';
})());

console.log('\n— asking to clarify');
check('C11 disputes are retired: disputing or resolving now explains what to do instead', /clarify/i.test((await dispute('carol', daveRow.id)).err ?? '') && /Acknowledge/i.test((await resolve('alice', daveRow.id)).err ?? '') && (await row(P, 'dave')).review_status === 'pending');
check('C12 asking needs a question; with one the contribution stays Pending (it does not count yet), the question is kept, the contributor is told and the history records it', await (async () => {
  const blank = await ask('carol', daveRow.id, '   '), tooLong = await ask('carol', daveRow.id, 'x'.repeat(501));
  const ok = await ask('carol', daveRow.id, 'The live URL shows a different app');
  const r = await row(P, 'dave');
  return !!blank.err && !!tooLong.err && !ok.err && r.review_status === 'pending' && r.dispute_reason === 'The live URL shows a different app' && r.reviewed_by === U.carol
    && await note('dave', 'contribution_disputed', P) === 1 && (await events(daveRow.id)).join() === 'submitted,clarification_requested' && (await su(`select 1 from project_members where project_id=$1 and user_id=$2`, [P, U.dave])).length === 1;
})());
check('C13 only the contributor answers, only when asked, once: they add an explanation and more evidence; the reviewer and founder are told; history keeps it', await (async () => {
  const wrong = [await clarify('bob', daveRow.id), await clarify('erin', daveRow.id), await clarify('dave', bobRow.id), await clarify('dave', daveRow.id, ''), await clarify('dave', daveRow.id, 'See the second link', 'http://insecure.example.com')];
  const ok = await clarify('dave', daveRow.id, 'The staging URL changed; the new one is attached', 'https://staging.example.com');
  const twice = await clarify('dave', daveRow.id, 'again');
  const r = await row(P, 'dave');
  return wrong.every((x) => !!x.err) && !ok.err && !!twice.err && r.clarification.startsWith('The staging URL') && r.clarification_url === 'https://staging.example.com' && !!r.clarified_at && r.review_status === 'pending'
    && await note('alice', 'contribution_clarified', P) === 1 && await note('carol', 'contribution_clarified', P) === 1 && (await events(daveRow.id)).join() === 'submitted,clarification_requested,clarified';
})());
check('C14 once answered, a reviewer acknowledges it: the question, the answer and every step are kept, and the contributor is told', await (async () => {
  const r = await ack('alice', daveRow.id); const x = await row(P, 'dave');
  return !r.err && x.review_status === 'acknowledged' && x.dispute_reason === 'The live URL shows a different app' && x.clarification !== null
    && (await events(daveRow.id)).join() === 'submitted,clarification_requested,clarified,acknowledged' && await note('dave', 'contribution_acknowledged', P) === 1;
})());
check('C15 an acknowledged contribution is settled: it cannot be asked about or clarified again', denied(await ask('carol', daveRow.id)) && denied(await clarify('dave', daveRow.id)));
const R = await mk('alice', 'Founder review');
await member(R, 'bob', 30); await member(R, 'carol', 30); await startedAgo(R, 30); await fresh(R, 'carol'); await su(`update project_members set joined_at = now() - interval '30 days' where project_id=$1 and user_id=$2`, [R, U.alice]);
await sub(R, 'bob'); const upRow = await row(R, 'bob');
check('C16 an unanswered question keeps the contribution Pending, and the contributor can still see everything about it', await (async () => {
  const ok = await ask('carol', upRow.id, 'No sign of this work in the repo'); const x = await row(R, 'bob');
  return !ok.err && x.review_status === 'pending' && (await as('bob', `select 1 from contribution_events where checkin_id=$1`, [upRow.id])).rows.length === 2;
})());
check('C17 a founder\'s own contribution is reviewed by a teammate: the founder cannot ask about or acknowledge their own', await (async () => {
  await member(R, 'dave', 20); await fresh(R, 'dave'); await sub(R, 'alice', { et: 'document', url: 'https://docs.example.com/x', part: 'I wrote the spec' }); const f = await row(R, 'alice');
  const self = [await ask('alice', f.id), await ack('alice', f.id)];
  const q = await ask('carol', f.id, 'The document is empty'); const a = await clarify('alice', f.id, 'It has content now'); const other = await ack('dave', f.id);
  return self.every((x) => !!x.err) && !q.err && !a.err && !other.err && (await row(R, 'alice')).review_status === 'acknowledged';
})());

console.log('\n— history and access');
check('C18 nobody can write the review records directly: not the contribution, not the history, not even the founder', await (async () => {
  const w = [await as('alice', `update pulse_checkins set review_status='acknowledged' where id=$1 returning id`, [upRow.id]), await as('bob', `update pulse_checkins set review_status='acknowledged', reviewed_by=$2 where id=$1 returning id`, [upRow.id, U.bob]),
    await as('alice', `delete from pulse_checkins where id=$1 returning id`, [upRow.id]), await as('bob', `insert into contribution_events (checkin_id, project_id, contributor_id, action) values ($1,$2,$3,'acknowledged')`, [upRow.id, R, U.bob]),
    await as('alice', `update contribution_events set note='rewritten' returning id`), await as('alice', `delete from contribution_events returning id`)];
  return w.every((x) => !!x.err || (x.rows?.length ?? 0) === 0) && (await row(R, 'bob')).review_status === 'pending' && (await events(upRow.id)).length === 2;
})());
check('C19 the team reads the history and so does the contributor; outsiders and signed-out visitors read nothing, and a former member sees only their own', (await as('carol', `select 1 from contribution_events where project_id=$1`, [P])).rows.length >= 4 && (await as('erin', `select 1 from contribution_events`)).rows.length === 0 && (await as('anon', `select 1 from contribution_events`)).err !== undefined && (await as('erin', `select user_id from pulse_checkins where project_id=$1`, [P])).rows.every((r) => r.user_id === U.erin));   // a former member sees only their own
check('C20 the Pulse Check table carries the latest contribution, its review state, the counts, and whether the viewer may review', await (async () => {
  const s = Object.fromEntries((await as('carol', `select * from pulse_status($1)`, [P])).rows.map((r) => [name(r.user_id), r]));
  const d = Object.fromEntries((await as('dave', `select * from pulse_status($1)`, [P])).rows.map((r) => [name(r.user_id), r]));
  return s.bob.last_review_status === 'acknowledged' && s.bob.last_evidence_type === 'github_pr' && s.bob.last_my_part === 'I wrote the API' && s.bob.can_review === true && s.carol.can_review === false && s.bob.acknowledged_count === 1 && d.bob.can_review === false;
})());

console.log('\n— leaving a project');
check('C21 someone removed from the team keeps their contributions and review history, and can still answer a question; the founder and team still see it', await (async () => {
  const S = await mk('alice', 'Leavers'); await member(S, 'bob', 30); await member(S, 'carol', 30); await startedAgo(S, 30); await fresh(S, 'carol'); await su(`update project_members set joined_at = now() - interval '30 days' where project_id=$1 and user_id=$2`, [S, U.alice]);
  await sub(S, 'bob'); const b = await row(S, 'bob'); await ask('carol', b.id, 'Please add the evidence');
  const rm = await as('alice', `select remove_member($1,$2)`, [S, U.bob]);
  const own = (await as('bob', `select review_status, dispute_reason from pulse_checkins where id=$1`, [b.id])).rows[0];
  const ownEvents = (await as('bob', `select 1 from contribution_events where checkin_id=$1`, [b.id])).rows.length;
  const answer = await clarify('bob', b.id, 'Here is the pull request', 'https://github.com/a/b/pull/77');
  const founder = (await as('alice', `select clarification_url from pulse_checkins where id=$1`, [b.id])).rows[0];
  const settled = await ack('alice', b.id);
  return !rm.err && own?.review_status === 'pending' && own?.dispute_reason === 'Please add the evidence' && ownEvents === 2 && !answer.err && founder.clarification_url === 'https://github.com/a/b/pull/77' && !settled.err && (await events(b.id)).length === 4
    && (await su(`select left_at is not null l from contributions where project_id=$1 and user_id=$2`, [S, U.bob]))[0].l === true;
})());

// ═════════ The badge ═════════
console.log('\n— the badge');
const B = await mk('alice', 'Badge review'); for (const w of ['bob', 'carol', 'dave', 'erin', 'frank']) await member(B, w, 30);
await su(`update project_members set joined_at = now() - interval '30 days' where project_id=$1 and user_id=$2`, [B, U.alice]); await startedAgo(B, 30);
const pastRow = async (who, back) => (await su(`insert into pulse_checkins (project_id, user_id, cycle_start, status, proof_url, summary, evidence_type, my_part) values ($1,$2,$3,'completed',$4,'did a thing','other','my part') returning id`, [B, U[who], (await cycle(back)).toISOString(), `https://x.example.com/${who}${back}`]))[0].id;
const ids = {}; for (const w of ['alice', 'bob', 'carol', 'dave', 'erin']) { ids[w] = [await pastRow(w, 1), await pastRow(w, 2)]; }
const elig = async (w) => (await as('alice', `select badge_eligible from ship_preview($1) where user_id=$2`, [B, U[w]])).rows[0].badge_eligible;
check('C22 contributions that are still Pending do not count: two Completed check-ins with links are not enough on their own', (await elig('bob')) === false && (await elig('alice')) === false);
await ack('carol', ids.bob[0]);                                                              // bob: acknowledged
await ask('carol', ids.dave[0]); await ask('carol', ids.dave[1]);                            // dave: both still have open questions
await ask('bob', ids.erin[0]); await ack('carol', ids.erin[1]);                              // erin: one questioned, one acknowledged
await ask('bob', ids.carol[0], 'Unclear'); await clarify('carol', ids.carol[0], 'Here it is'); await ack('alice', ids.carol[0]);   // carol: asked, answered, acknowledged
await ack('bob', ids.alice[0]);                                                              // alice (founder): acknowledged by a teammate
check('C23 an Acknowledged contribution counts, one that was questioned, answered and then acknowledged counts, and a founder needs a teammate to acknowledge theirs', (await elig('bob')) === true && (await elig('carol')) === true && (await elig('alice')) === true && (await elig('erin')) === true);
check('C24 contributions with open questions never count until someone acknowledges them', (await elig('dave')) === false && (await as('alice', `select pending, acknowledged from ship_preview($1) where user_id=$2`, [B, U.dave])).rows[0].pending === 2);
check('C25 one acknowledged contribution with proof is enough: the badge is about verified work, not how many check-ins', await (async () => {
  const one = await pastRow('frank', 1); await ack('carol', one); return (await elig('frank')) === true;
})());
check('C27 the badge is never granted by acknowledging: reviewing someone changes a status, not badges', (await su(`select count(*)::int c from badges where project_id=$1`, [B]))[0].c === 0);
check('C26 shipping awards the badge only to those with acknowledged work (dave, whose only ones are still questioned, gets none), and nothing in a review request can award one', await (async () => {
  const self = await as('dave', `insert into badges (user_id, project_id, project_name, kind) values ($1,$2,'x','builder_30')`, [U.dave, B]);
  const r = await as('alice', `select ship_project($1,'done')`, [B]);
  const got = (await su(`select user_id from badges where project_id=$1`, [B])).map((b) => name(b.user_id)).sort().join();
  const dup = await as('alice', `select ship_project($1,'again')`, [B]);
  return !!self.err && !r.err && got === 'alice,bob,carol,erin,frank' && !!dup.err && (await su(`select count(*)::int c from badges where project_id=$1`, [B]))[0].c === 5;
})());

done();
