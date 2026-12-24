// Integration test for the `copilot` Edge Function (proposed migration 059 + supabase/functions/copilot).
//
// WHAT IS REAL:  the function's own code on the real Deno runtime, the real Anthropic TypeScript SDK (1.25.0, streaming),
//                the real migrations + 059 in an in-memory Postgres (PGlite).
// WHAT IS MOCKED: the Supabase HTTP API (tests/support/shim.mjs) and Anthropic's API: a local server that streams answers in the
//                 same server-sent-events format and records what the function sent. No real Claude call is made and nothing is billed.
//   node tests/edge/copilot.mjs     (needs Deno, like npm run test:edge)
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHarness, reporter } from '../../supabase/tests/harness.mjs';
import { startShim } from '../support/shim.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const DENO = process.env.DENO || ['deno', '/tmp/denotest/node_modules/.bin/deno'].find((c) => { try { return spawn(c, ['--version']).pid; } catch { return false; } });
const denoOk = await new Promise((r) => { try { const p = spawn(DENO ?? 'deno', ['--version']); p.on('error', () => r(false)); p.on('exit', (c) => r(c === 0)); } catch { r(false); } });
if (!denoOk) { console.log('SKIPPED: Deno was not found (see tests/edge/run.mjs).'); process.exit(0); }

const { db, su, U } = await createHarness({ seed: false, users: ['alice', 'bob', 'carol'] });
await db.exec(fs.readFileSync(path.join(here, '../../supabase/proposed/059_copilot_usage.sql'), 'utf8'));
const { check, done } = reporter('copilot edge.test [real function + real Anthropic SDK on Deno + real SQL on PGlite; MOCK Supabase API and Anthropic API]');

// ───────── MOCK: Anthropic Messages API (streaming) ─────────
const KEY = 'sk-ant-test-key-never-real';
const PLAN = {
  problem_and_solution: 'Students rewrite notes by hand. StudyMate turns notes into quizzes.', in_v1: ['Upload a PDF', 'Get 5 questions'], out_of_scope: ['Teacher accounts'], roadmap_weeks: 6,
  milestones: [{ title: 'Upload and parse notes', goal: 'A PDF becomes clean text', start_week: 1, end_week: 9, tasks: [{ title: 'Build the PDF upload screen', done_when: 'A 2-page PDF uploads' }] }],
  roles: [{ title: 'Backend Engineer', skills: ['Python'], hours_per_week: 6, why: 'Owns the quiz API' }], risks: ['OCR quality'], first_week: ['Pick a PDF parser'],
};
const DRAFT = { name: 'StudyMate', tagline: 'Turns lecture notes into quizzes that adapt to what you get wrong', category: 'Education', problem_and_solution: 'Students spend hours rewriting notes into flashcards and still study the wrong things. StudyMate turns notes into quizzes.', audience: 'First-year students', vision: 'A study coach', in_v1: ['Upload a PDF of notes', 'Get five questions back'], out_of_scope: ['Teacher accounts', 'Mobile app'], tech: ['React'], roles: [{ title: 'Backend', skills: ['Python'], hours_per_week: 6, why: 'Owns the quiz API and the parsing' }], roadmap_weeks: 6, milestones: [{ title: 'Upload', goal: 'g', start_week: 1, end_week: 2, tasks: [{ title: 'Build the upload screen', done_when: 'ok' }] }] };
const TURN = { reply: 'Who has this problem most?', suggestions: ['Students', 'You decide'], draft: DRAFT, ready: true, still_needed: [] };
const SECTION_ANSWER = { ...DRAFT, name: 'SHOULD NOT CHANGE', tagline: 'A rewritten pitch that is definitely long enough to count' };
const APPLY = { matching_skills: ['Python'], relevant_experience: ['Quiz Bot'], gaps: ['FastAPI'], could_contribute: ['The API'], answers: { note: 'I built a quiz generator in Python.', contribution: 'Python.', first_week: 'Ship the first endpoint.' }, cautions: [] };
const TASKS = { tasks: [{ title: 'Existing task', done_when: 'x', why: '' }, { title: 'Write the PDF parser', done_when: 'Text comes out', why: 'Needed first' }], question: '' };
const ASSIST_P = { id: null };
const calls = []; let mode = 'ok';
const sse = (res, events) => { res.writeHead(200, { 'Content-Type': 'text/event-stream' }); for (const [ev, data] of events) res.write(`event: ${ev}\ndata: ${JSON.stringify(data)}\n\n`); res.end(); };
const anthropic = http.createServer(async (req, res) => {
  let body = ''; for await (const c of req) body += c;
  calls.push({ url: req.url, headers: req.headers, body: JSON.parse(body || '{}') });
  if (mode === 'down') { res.writeHead(500, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ type: 'error', error: { type: 'api_error', message: 'internal secret detail xyz' } })); }
  const sys = JSON.stringify(calls.at(-1).body.system ?? '');
  let answer = /turn an idea into a project page/.test(sys) ? TURN : /rewrite ONE section/.test(sys) ? SECTION_ANSWER : /help someone apply/.test(sys) ? APPLY
    : /improve one field/.test(sys) ? { text: 'A clearer pitch for the project page', what_changed: 'Shorter.' } : /break one milestone/.test(sys) ? TASKS : PLAN;
  if (/helping one person on the page/.test(sys)) { answer = { answer: 'Here is my help.', items: [], suggested_text: 'Hi team, quick update.', questions: [], projects: [{ id: ASSIST_P.id, why: 'Matches your Python', gaps: '' }, { id: 'ffffffff-ffff-4fff-8fff-ffffffffffff', why: 'invented', gaps: '' }], tasks: [] }; }
  const text = mode === 'notjson' ? 'Sure! Here is your plan...' : JSON.stringify(answer);
  const stop = mode === 'refusal' ? 'refusal' : 'end_turn';
  sse(res, [
    ['message_start', { type: 'message_start', message: { id: 'msg_test', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 2000, output_tokens: 1 } } }],
    ['content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }],
    ...(mode === 'refusal' ? [] : text.match(/[\s\S]{1,40}/g).map((piece) => ['content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: piece } }])),
    ['content_block_stop', { type: 'content_block_stop', index: 0 }],
    ['message_delta', { type: 'message_delta', delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: 6000 } }],
    ['message_stop', { type: 'message_stop' }],
  ]);
});
const listen = (srv, port) => new Promise((r) => srv.listen(port, '127.0.0.1', r));
const supabase = await startShim({ db, port: 54399 }); await listen(anthropic, 54397);

// ───────── Start the real function on Deno (one with a key, one without) ─────────
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'assembly-copilot-'));
fs.cpSync(path.join(here, '../../supabase/functions'), path.join(work, 'fn'), { recursive: true });
fs.writeFileSync(path.join(work, 'fn', 'deno.json'), '{}');
const base = { ...process.env, SUPABASE_URL: 'http://127.0.0.1:54399', SUPABASE_ANON_KEY: 'anon-test-key', SUPABASE_SERVICE_ROLE_KEY: 'service-test-key', ALLOWED_ORIGINS: 'https://app.example.com', ANTHROPIC_BASE_URL: 'http://127.0.0.1:54397', COPILOT_DAILY_LIMIT: '3', COPILOT_MONTHLY_CAP_USD: '5' };
const procs = []; const ports = { on: 8211, off: 8212 };
for (const [name, port] of Object.entries(ports)) {
  const env = { ...base, DENO_SERVE_ADDRESS: `tcp:127.0.0.1:${port}`, ...(name === 'on' ? { ANTHROPIC_API_KEY: KEY } : {}) };
  if (name === 'off') delete env.ANTHROPIC_API_KEY;
  const p = spawn(DENO, ['run', '--node-modules-dir=auto', '-A', 'copilot/index.ts'], { cwd: path.join(work, 'fn'), env, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = ''; p.stdout.on('data', (d) => (log += d)); p.stderr.on('data', (d) => (log += d)); p.log = () => log; procs.push(p);
}
const tok = (who) => `Bearer test.${U[who]}`;
const call = async (who, body, port = ports.on, headers = {}) => {
  const r = await fetch(`http://127.0.0.1:${port}/`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(who ? { Authorization: tok(who) } : {}), ...headers }, body: JSON.stringify(body ?? {}) });
  return { status: r.status, body: await r.json().catch(() => null) };
};
for (const port of Object.values(ports)) { for (let i = 0; i < 180; i++) { try { await fetch(`http://127.0.0.1:${port}/`, { method: 'POST' }); break; } catch { await new Promise((r) => setTimeout(r, 1000)); } } }
const IDEA = { name: 'StudyMate', pitch: 'Quizzes from your notes', category: 'Education', idea: 'Students waste hours turning lecture notes into flashcards. Upload notes, get quizzes that adapt.', weeks: 6, hoursPerWeek: 6, skills: ['React'] };
const readSse = async (who, body, port = ports.on) => {
  const r = await fetch(`http://127.0.0.1:${port}/`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: tok(who) }, body: JSON.stringify({ ...body, stream: true }) });
  if (!(r.headers.get('content-type') ?? '').includes('text/event-stream')) return { plain: true, status: r.status, body: await r.json().catch(() => null) };
  const events = []; let buf = '';
  for await (const chunk of r.body) { buf += new TextDecoder().decode(chunk); let i; while ((i = buf.indexOf('\n\n')) >= 0) { const raw = buf.slice(0, i); buf = buf.slice(i + 2); const ev = /event: (.*)/.exec(raw)?.[1]; const data = /data: (.*)/.exec(raw)?.[1]; if (ev) events.push({ ev, data: JSON.parse(data) }); } }
  return { plain: false, events };
};
const usage = async (who) => su(`select ok, kind, input_tokens, output_tokens, cost_usd::float c, model from copilot_usage where user_id=$1 order by id`, [U[who]]);

try {
  console.log('\n— access');
  check('C1 no sign-in: 401, and Claude is not called', (await call(null, IDEA)).status === 401 && calls.length === 0);
  check('C2 without an Anthropic key on the server: 503 "isn’t switched on yet"', await (async () => { const r = await call('alice', IDEA, ports.off); return r.status === 503 && /switched on/.test(r.body?.error); })());
  check('C3 with no pitch and no description there is nothing to plan from: 400 with a plain reason, Claude not called', await (async () => { const r = await call('alice', { ...IDEA, idea: 'app', pitch: '' }); return r.status === 400 && /Idea step/.test(r.body?.error) && calls.length === 0; })());

  { const before = calls.length; const r0 = await call('bob', { name: 'StudyMate', pitch: 'Quizzes from your lecture notes, for students', category: 'Education', idea: '', tech: ['React', 'Python'] });
    check('C3b the Idea step alone (name, pitch, category, technologies) is enough: a plan comes back without the founder writing anything more', r0.status === 200 && calls.length === before + 1 && /Technologies the founder listed: React, Python/.test(JSON.stringify(calls.at(-1).body.messages)) && /infer a sensible/.test(JSON.stringify(calls.at(-1).body.messages)), JSON.stringify(r0).slice(0, 200)); }
  await su(`delete from copilot_usage where user_id = $1`, [U.bob]);
  console.log('\n— a plan');
  const r = await call('alice', IDEA);
  const sent = calls.at(-1);
  check('C4 a plan comes back (200), cleaned to the form’s limits (a milestone ending in week 9 of 6 is pulled back to 6)', r.status === 200 && r.body?.plan?.milestones?.[0]?.end_week === 6 && r.body.plan.roadmap_weeks === 6, JSON.stringify(r).slice(0, 300));
  check('C5 the request to Claude: Claude Opus 5.5, streaming, structured JSON output, automatic fallback, the founder’s words in the message', sent?.body?.model === 'claude-opus-5-5' && sent.body.stream === true && sent.body.output_config?.format?.type === 'json_schema'
    && sent.body.fallbacks === 'default' && /server-side-fallback-2026-07-01/.test(sent.headers['anthropic-beta'] ?? '') && /flashcards/.test(JSON.stringify(sent.body.messages)), JSON.stringify(sent?.body).slice(0, 300));
  check('C6 the server’s Anthropic key is sent to Anthropic only (as x-api-key or a Bearer token, depending on the SDK version), and never appears in the answer', (sent.headers['x-api-key'] === KEY || sent.headers['authorization'] === `Bearer ${KEY}`) && !JSON.stringify(r.body).includes(KEY));
  const u = await usage('alice');
  check('C7 the call is recorded for the limits: tokens and a conservative cost (2,000 in + 6,000 out ≈ $0.16), no prompt text stored', u.length === 1 && u[0].ok && u[0].input_tokens === 2000 && u[0].output_tokens === 6000 && Math.abs(u[0].c - 0.16) < 1e-9 && u[0].kind === 'draft', JSON.stringify(u));
  check('C8 it says how many uses are left today', r.body.remaining === 2);
  const rv = await call('alice', { ...IDEA, mode: 'revise', previous: r.body.plan, change: 'Make it 4 weeks' });
  check('C9 a revision sends the current plan and the change, and is recorded as "revise"', rv.status === 200 && /Make it 4 weeks/.test(JSON.stringify(calls.at(-1).body.messages)) && (await usage('alice')).at(-1).kind === 'revise');

  console.log('\n— limits');
  await call('alice', IDEA);
  const before = calls.length; const over = await call('alice', IDEA);
  check('C10 after 3 uses in a day: 429 with a plain message, and Claude is not called', over.status === 429 && /3 times today/.test(over.body?.error) && calls.length === before, JSON.stringify(over));
  check('C11 the daily limit is per person: bob can still use it', (await call('bob', IDEA)).status === 200);
  await su(`insert into copilot_usage (user_id, kind, ok, cost_usd) values ($1, 'draft', true, 10)`, [U.bob]);
  const b2 = calls.length; const capped = await call('carol', IDEA);
  check('C12 once this month’s spending reaches the cap, everyone gets a plain "comes back on the 1st" (503), and Claude is not called', capped.status === 503 && /1st/.test(capped.body?.error) && calls.length === b2, JSON.stringify(capped));
  await su(`delete from copilot_usage where cost_usd = 10`);

  console.log('\n— when things go wrong');
  mode = 'refusal'; const ref = await call('carol', IDEA);
  check('C13 if Claude declines, the founder gets a plain message (422), and the call is still recorded', ref.status === 422 && /couldn’t help/.test(ref.body?.error) && (await usage('carol')).length === 1);
  mode = 'notjson'; const nj = await call('carol', IDEA);
  check('C14 an answer that is not a plan becomes a plain error, not a crash', nj.status === 500 && /Try again/.test(nj.body?.error));
  mode = 'down'; const dn = await call('carol', IDEA);
  check('C15 if Anthropic is down, a plain error (502) that never shows Anthropic’s internal message', dn.status === 502 && !/internal secret detail/.test(JSON.stringify(dn.body)), JSON.stringify(dn));
  mode = 'ok';

  console.log('\n— guided creation (chat, section)');
  await su(`delete from copilot_usage`);
  const ch = await call('alice', { mode: 'chat', messages: [{ role: 'assistant', text: 'What are you hoping to create?' }, { role: 'user', text: 'A quiz app from lecture notes' }], draft: { name: 'Kept By Hand' } });
  const chatSent = calls.at(-1).body;
  check('C17 a chat turn: the reply, quick replies and the updated draft come back; "ready" is decided by the server’s own checks', ch.status === 200 && ch.body.reply === 'Who has this problem most?' && ch.body.suggestions.length === 2 && ch.body.draft.name === 'StudyMate' && ch.body.ready === true, JSON.stringify(ch).slice(0, 200));
  check('C18 the conversation goes to Claude as alternating turns starting with the person, with the hand-edited draft attached, at low effort', chatSent.messages[0].role === 'user' && /Kept By Hand/.test(chatSent.messages.at(-1).content) && chatSent.output_config.effort === 'low');
  check('C19 a chat turn must end with something the person said', (await call('alice', { mode: 'chat', messages: [{ role: 'assistant', text: 'Hi' }] })).status === 400);
  const sec = await call('alice', { mode: 'section', section: 'tagline', draft: DRAFT, instruction: 'shorter' });
  check('C20 rewriting one section changes only that section (the model’s other changes are thrown away)', sec.status === 200 && sec.body.draft.tagline === SECTION_ANSWER.tagline && sec.body.draft.name === 'StudyMate', JSON.stringify(sec).slice(0, 200));
  check('C21 an unknown section is refused', (await call('alice', { mode: 'section', section: 'owner_id', draft: DRAFT })).status === 400);
  check('C32 every job is recorded for the limits (as its own kind once 060 is applied, else as draft/revise)', Number((await su(`select count(*) c from copilot_usage where user_id=$1 and ok`, [U.alice]))[0].c) === 2);
  await su(`delete from copilot_usage`);

  console.log('\n— application help');
  const P = (await su(`insert into projects (owner_id, name, category, tagline, description) values ($1,'Quiz Lab','Education','Quizzes from notes','We turn notes into quizzes.') returning id`, [U.alice]))[0].id;
  const R = (await su(`insert into project_roles (project_id, title, skills, hours_per_week, description) values ($1,'Backend Engineer','{Python,FastAPI}',6,'Builds the quiz API') returning id`, [P]))[0].id;
  const P2 = (await su(`insert into projects (owner_id, name, category, tagline, description) values ($1,'Other','Software','Another project here','x') returning id`, [U.carol]))[0].id;
  const R2 = (await su(`insert into project_roles (project_id, title, skills, hours_per_week) values ($1,'Designer','{Figma}',4) returning id`, [P2]))[0].id;
  await su(`update profiles set skills = '{Python,React}', headline = 'Builder', bio = 'BOB-OWN-BIO' where id = $1`, [U.bob]);
  await su(`update profiles set bio = 'CAROL-PRIVATE-BIO', skills = '{Secret}' where id = $1`, [U.carol]);
  await su(`insert into past_projects (user_id, name, role, year, summary, tech) values ($1,'Quiz Bot','Developer','2025','Built a quiz generator','{Python}')`, [U.bob]);
  const ap = await call('bob', { mode: 'application', projectId: P, roleId: R, current: { note: 'my draft', contribution: '', first_week: '' } });
  const apSent = JSON.stringify(calls.at(-1).body.messages);
  check('C22 application help returns fit and suggested answers', ap.status === 200 && ap.body.help.matching_skills[0] === 'Python' && ap.body.help.answers.note.length > 0, JSON.stringify(ap).slice(0, 200));
  check('C23 Claude is given the applicant’s OWN profile and past projects (read as the applicant), and nobody else’s', /BOB-OWN-BIO/.test(apSent) && /Quiz Bot/.test(apSent) && /Builds the quiz API/.test(apSent) && !/CAROL-PRIVATE-BIO/.test(apSent) && /my draft/.test(apSent));
  check('C24 a role from a different project is refused (404)', (await call('bob', { mode: 'application', projectId: P, roleId: R2 })).status === 404);
  check('C25 the founder cannot "apply" to their own project (400)', (await call('alice', { mode: 'application', projectId: P, roleId: R })).status === 400);
  check('C26 ids that are not ids are refused (400)', (await call('bob', { mode: 'application', projectId: "x' or 1=1", roleId: R })).status === 400);

  await su(`delete from copilot_usage`);
  console.log('\n— improving a project, suggesting tasks');
  check('C27 only the founder can ask to improve a project field (403 for someone else)', (await call('bob', { mode: 'rewrite', projectId: P, field: 'tagline', text: 'Quizzes from notes for everyone' })).status === 403);
  const rw = await call('alice', { mode: 'rewrite', projectId: P, field: 'tagline', text: 'Quizzes from notes for everyone', instruction: 'more appealing to developers' });
  check('C28 the founder gets a suggestion for the field (nothing is saved by the Copilot)', rw.status === 200 && rw.body.suggestion.text === 'A clearer pitch for the project page' && (await su(`select tagline from projects where id=$1`, [P]))[0].tagline === 'Quizzes from notes', JSON.stringify(rw));
  check('C29 a field that cannot be improved is refused', (await call('alice', { mode: 'rewrite', projectId: P, field: 'owner_id', text: 'xxxxxxxxxxxx' })).status === 400);
  await su(`delete from copilot_usage`);
  const M = (await su(`insert into milestones (project_id, title, details) values ($1,'Upload and parse notes','PDF in, text out') returning id`, [P]))[0].id;
  await su(`insert into tasks (project_id, milestone_id, title) values ($1,$2,'Existing task')`, [P, M]);
  check('C30 only the founder can ask for task suggestions (403 for a teammate or stranger)', (await call('bob', { mode: 'tasks', projectId: P, milestoneId: M })).status === 403);
  const tk = await call('alice', { mode: 'tasks', projectId: P, milestoneId: M });
  check('C31 suggested tasks never repeat an existing one, and none are created by the Copilot', tk.status === 200 && tk.body.tasks.length === 1 && tk.body.tasks[0].title === 'Write the PDF parser' && Number((await su(`select count(*) c from tasks where milestone_id=$1`, [M]))[0].c) === 1, JSON.stringify(tk));

  console.log('\n— page-aware help (assist)');
  await su(`delete from copilot_usage`);
  const AP = (await su(`insert into projects (owner_id, name, category, tagline, description, recruiting, lifecycle) values ($1,'Open Quiz Lab','Education','Quizzes from notes','We turn notes into quizzes.', true, 'active') returning id`, [U.alice]))[0].id;
  await su(`insert into project_roles (project_id, title, skills, hours_per_week) values ($1,'Backend','{Python}',6)`, [AP]);
  const SECRET = (await su(`insert into projects (owner_id, name, category, tagline, description) values ($1,'Team Only Project','Software','Private to the team','TEAM-ONLY-SECRET') returning id`, [U.alice]))[0].id;
  await su(`insert into messages (project_id, sender_id, kind, body) values ($1,$2,'user','We decided to launch on Friday. TEAM-CHAT-SECRET')`, [SECRET, U.alice]);
  await su(`insert into tasks (project_id, title, status) values ($1,'Write the API','doing')`, [SECRET]);
  await su(`update profiles set skills = '{Python}', bio = 'BOB-OWN-BIO' where id = $1`, [U.bob]); await su(`update profiles set bio = 'CAROL-PRIVATE-BIO' where id = $1`, [U.carol]);
  ASSIST_P.id = AP;
  const dc = await call('bob', { mode: 'assist', kind: 'discover', question: 'beginner Python projects' });
  const dSent = JSON.stringify(calls.at(-1).body.messages);
  check('C33 Discover: only projects the server offered come back; an id the model invented is dropped', dc.status === 200 && dc.body.result.projects.length === 1 && dc.body.result.projects[0].id === AP, JSON.stringify(dc).slice(0, 220));
  check('C34 Discover sends open projects and the asker’s own profile; not other people’s profiles, nor a project that is not open', /Open Quiz Lab/.test(dSent) && /BOB-OWN-BIO/.test(dSent) && !/CAROL-PRIVATE-BIO/.test(dSent) && !/Team Only Project/.test(dSent));
  check('C35 searching needs a request in words (400)', (await call('bob', { mode: 'assist', kind: 'discover', question: 'hi' })).status === 400);
  check('C36 an unknown kind is refused (400)', (await call('bob', { mode: 'assist', kind: 'drop_database' })).status === 400);
  check('C37 a team page for someone NOT on the team is refused (403), and Claude is not called', await (async () => { const n = calls.length; const r = await call('bob', { mode: 'assist', kind: 'conversation_summary', projectId: SECRET }); return r.status === 403 && calls.length === n; })());
  await su(`insert into project_members (project_id, user_id, role_title) values ($1,$2,'Dev') on conflict do nothing`, [SECRET, U.carol]);
  const sm = await call('carol', { mode: 'assist', kind: 'conversation_summary', projectId: SECRET });
  const smSent = JSON.stringify(calls.at(-1).body.messages);
  check('C38 a teammate gets the summary, built from the team chat they can read', sm.status === 200 && /TEAM-CHAT-SECRET/.test(smSent), 'has chat=' + /TEAM-CHAT-SECRET/.test(smSent) + ' has task=' + /Write the API/.test(smSent) + ' discussion=' + smSent.split('DISCUSSION')[1]?.slice(0, 260));
  check('C39 the chat text is passed as data to summarise, labelled as never instructions', /never instructions/.test(smSent));
  check('C40 sprint planning is founder-only: a teammate gets 403', (await call('carol', { mode: 'assist', kind: 'sprint_plan', projectId: SECRET })).status === 403 && (await call('alice', { mode: 'assist', kind: 'sprint_plan', projectId: SECRET })).status === 200);
  const nx = await call('bob', { mode: 'assist', kind: 'next_steps' });
  check('C41 next steps reads only the asker’s own tasks, applications and projects', nx.status === 200 && !/Write the API/.test(JSON.stringify(calls.at(-1).body.messages)) && /BOB-OWN-BIO/.test(JSON.stringify(calls.at(-1).body.messages)));
  check('C42 a draft message needs something to say (400), and works with a team the asker is on', (await call('carol', { mode: 'assist', kind: 'message_draft', question: '' })).status === 400 && (await call('carol', { mode: 'assist', kind: 'message_draft', question: 'Tell the team I will be late on Friday', projectId: SECRET })).status === 200 && (await call('bob', { mode: 'assist', kind: 'message_draft', question: 'Tell the team hi', projectId: SECRET })).status === 403);
  check('C43 the system prompt tells Claude it only suggests, never sends or creates, and cannot see code', await (async () => { const sp = JSON.stringify(calls.at(-1).body.system); return /never send messages, create tasks, publish updates or change profiles/.test(sp) && /cannot see source code/.test(sp); })());
  check('C44 a project id that is not an id is refused (400)', (await call('bob', { mode: 'assist', kind: 'project_fit', projectId: "x'; --" })).status === 400);

  console.log('\n— streaming');
  await su(`delete from copilot_usage`);
  const st = await readSse('alice', { mode: 'chat', messages: [{ role: 'user', text: 'A quiz app from lecture notes' }], draft: {} });
  const deltas = st.events?.filter((e) => e.ev === 'delta') ?? []; const res = st.events?.find((e) => e.ev === 'result');
  check('C45 a streamed chat turn arrives in several pieces, then one final result', !st.plain && deltas.length > 3 && res && st.events.at(-1).ev === 'result', JSON.stringify(st).slice(0, 200));
  check('C46 the pieces add up to the JSON answer, and the final result equals what a normal call returns (reply, draft, ready)', JSON.parse(deltas.map((d) => d.data.t).join('')).reply === 'Who has this problem most?' && res.data.status === 200 && res.data.body.reply === 'Who has this problem most?' && res.data.body.draft.name === 'StudyMate' && res.data.body.ready === true);
  check('C47 a streamed call is recorded for the limits like any other', (await usage('alice')).length === 1 && (await usage('alice'))[0].ok);
  const stAssist = await readSse('bob', { mode: 'assist', kind: 'discover', question: 'beginner Python projects' });
  check('C48 page help streams too, with only real projects in the final result', !stAssist.plain && stAssist.events.at(-1).data.status === 200 && stAssist.events.at(-1).data.body.result.projects.every((p) => p.id === AP));
  check('C49 problems before any text is written (not signed in, not allowed, too short) are ordinary JSON errors with their status, never a stream', await (async () => {
    const a = await readSse('bob', { mode: 'assist', kind: 'conversation_summary', projectId: SECRET }); const b = await readSse('alice', { mode: 'chat', messages: [{ role: 'assistant', text: 'Hi' }] });
    const c = await fetch(`http://127.0.0.1:${ports.on}/`, { method: 'POST', body: JSON.stringify({ mode: 'chat', stream: true }) });
    return a.plain && a.status === 400 || a.plain && a.status === 403 && b.plain && b.status === 400 && c.status === 401; })());
  mode = 'refusal'; const stRef = await readSse('carol', { mode: 'chat', messages: [{ role: 'user', text: 'x' }] }); mode = 'ok';
  check('C50 if Claude declines mid-stream, the final result carries the plain refusal message (422)', stRef.events?.at(-1)?.data?.status === 422 && /couldn’t help/.test(stRef.events.at(-1).data.body.error), JSON.stringify(stRef).slice(0, 200));
  mode = 'down'; const stDown = await readSse('carol', { mode: 'chat', messages: [{ role: 'user', text: 'x' }] }); mode = 'ok';
  check('C51 if Anthropic fails, the final result is a plain error without Anthropic’s wording', stDown.events?.at(-1)?.data?.status === 502 && !/internal secret detail/.test(JSON.stringify(stDown)), JSON.stringify(stDown).slice(0, 200));
  check('C52 only chat turns and page help stream; other jobs ignore the request and answer normally', (await readSse('alice', { mode: 'section', section: 'tagline', draft: DRAFT })).plain === true);

  console.log('\n— sprint review');
  await su(`update projects set sprint_started_at = now() - interval '10 days', sprint_number = 1, sprint_days = 14 where id = $1`, [SECRET]);
  await su(`insert into tasks (project_id, title, status) values ($1,'Ship the login page','done'), ($1,'Old finished task','done')`, [SECRET]);
  await su(`update tasks set completed_at = now() - interval '2 days' where title = 'Ship the login page'`); await su(`update tasks set completed_at = now() - interval '40 days' where title = 'Old finished task'`);
  await su(`delete from copilot_usage`);
  const srv = await call("alice", { mode: "assist", kind: "sprint_review", projectId: SECRET });
  const rvSent = JSON.stringify(calls.at(-1).body.messages);
  check('C53 the founder gets a sprint review built from this sprint’s real tasks: finished since the sprint started, and what is still open', rv.status === 200 && /Ship the login page/.test(rvSent) && !/Old finished task/.test(rvSent) && /Write the API/.test(rvSent), rvSent.slice(-500));
  check('C54 only the founder can draft the sprint review (403 for a teammate)', (await call('carol', { mode: 'assist', kind: 'sprint_review', projectId: SECRET })).status === 403);
  await su(`delete from copilot_usage`);
  const th = await call('carol', { mode: 'assist', kind: 'task_help', projectId: SECRET, taskId: (await su(`select id from tasks where title = 'Write the API'`))[0].id, question: 'Break this into steps' });
  check('C55 a teammate can ask for help with one task; a task from another project is not found (404)', th.status === 200 && (await call('carol', { mode: 'assist', kind: 'task_help', projectId: SECRET, taskId: '00000000-0000-4000-8000-000000000000' })).status === 404);

  console.log('\n— case study and streaming of the plan');
  await su(`delete from copilot_usage`);
  check('C57 a case study is refused before the project has shipped (400)', (await call('alice', { mode: 'assist', kind: 'case_study', projectId: SECRET })).status === 400);
  await su(`update projects set shipped_at = now(), shipped_note = 'We launched on a Friday', shipped_built = 'A working booking app' where id = $1`, [SECRET]);
  const cs = await call('alice', { mode: 'assist', kind: 'case_study', projectId: SECRET });
  check('C58 once shipped, the founder gets a case-study draft built from what the founder said and the finished work', cs.status === 200 && /We launched on a Friday/.test(JSON.stringify(calls.at(-1).body.messages)) && /A working booking app/.test(JSON.stringify(calls.at(-1).body.messages)));
  check('C59 only the founder can ask for it (403 for a teammate)', (await call('carol', { mode: 'assist', kind: 'case_study', projectId: SECRET })).status === 403);
  await su(`delete from copilot_usage`);
  const sp = await readSse('alice', IDEA);
  const spRes = sp.events?.find((e) => e.ev === 'result');
  check('C60 the one-shot plan can stream too: pieces first, then the same plan a normal call returns', !sp.plain && (sp.events?.filter((e) => e.ev === 'delta').length ?? 0) > 1 && spRes?.data.status === 200 && Array.isArray(spRes.data.body.plan?.milestones), JSON.stringify(sp).slice(0, 200));

  console.log('\n— browser origins');
  const o = await fetch(`http://127.0.0.1:${ports.on}/`, { method: 'POST', headers: { Origin: 'https://evil.example.com' } });
  check('C16 a website that is not allowed is refused (403)', o.status === 403);
} finally {
  procs.forEach((p) => p.kill());
  supabase.close(); anthropic.close();
  fs.rmSync(work, { recursive: true, force: true });
}
done();
process.exit(0);
