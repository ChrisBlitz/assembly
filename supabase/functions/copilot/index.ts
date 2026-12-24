// The Assembly Copilot. One function, several jobs (body.mode):
//   draft | revise   one-shot plan for the manual Create form (copilotPlan.ts)
//   chat             guided project creation: one conversation turn, returns the reply and the updated live draft
//   section          rewrite ONE section of the creation draft; every other section is kept exactly
//   application      help applying: profile-to-role fit and suggested answers, from the caller's REAL profile only
//   rewrite          improve one field of a project the caller owns (the owner approves before anything is saved)
//   tasks            suggest tasks for one milestone of a project the caller owns (the owner picks which to add)
//   assist           page-aware help (body.kind): discover, project_fit, project_explain, profile, workspace, sprint_plan, task_help,
//                    update_draft, message_draft, conversation_summary, next_steps, github_work. Suggestions only; team pages need membership.
// Signed-in callers only. Project and profile context is read AS the caller (Row Level Security applies), never with admin rights.
// Limits: COPILOT_DAILY_LIMIT calls per person per day (default 60) and COPILOT_MONTHLY_CAP_USD (default 15), from public.copilot_usage.
// The Anthropic key (ANTHROPIC_API_KEY) is a Supabase secret and never reaches the browser. Nothing here writes a project, task or application.
import Anthropic from 'npm:@anthropic-ai/sdk@1.25.0';
import { PLAN_SCHEMA, SYSTEM_PROMPT, cleanInput, costUsd, normalizePlan, userMessage } from '../_shared/copilotPlan.ts';
import {
  APPLICATION_SCHEMA, APPLICATION_SYSTEM, ASSIST_KIND_HELP, ASSIST_SCHEMA, ASSIST_SYSTEM, CHAT_SYSTEM, DRAFT_SCHEMA, REWRITE_FIELDS, REWRITE_SCHEMA, REWRITE_SYSTEM, SECTION_SYSTEM, TASKS_SCHEMA, TASKS_SYSTEM, TURN_SCHEMA,
  applicationMessage, chatMessages, cleanAssist, cleanChat, cleanSection, draftReady, mergeSection, normalizeApplication, normalizeAssist, normalizeDraft, normalizeRewrite, normalizeTasks, sectionMessage,
  type RewriteField,
} from '../_shared/copilotTasks.ts';
import { admin, asCaller, caller, fail, isUuid, json, serve } from '../_shared/http.ts';
import { assistContext } from '../_shared/copilotContext.ts';

const MODEL = 'claude-opus-5-5';
const DAILY = Math.max(1, Number(Deno.env.get('COPILOT_DAILY_LIMIT') ?? '60') || 60);
const MONTHLY_CAP = Math.max(0, Number(Deno.env.get('COPILOT_MONTHLY_CAP_USD') ?? '15') || 15);
const MODES = ['draft', 'revise', 'chat', 'section', 'application', 'rewrite', 'tasks', 'assist'] as const;
type Mode = (typeof MODES)[number];
type Usage = { input_tokens?: number; output_tokens?: number; cache_creation_input_tokens?: number | null; cache_read_input_tokens?: number | null };

serve(async (req) => {
  const me = await caller(req);
  if (!me) return json({ error: 'Sign in first' }, 401);
  const key = Deno.env.get('ANTHROPIC_API_KEY');
  if (!key) return json({ error: 'The Copilot isn’t switched on yet.' }, 503);
  const body = await req.json().catch(() => ({}));
  const mode: Mode = (MODES as readonly string[]).includes(body?.mode) ? body.mode : 'draft';

  // ── Limits ──
  const db = admin();
  const dayAgo = new Date(Date.now() - 86_400_000).toISOString();
  const monthStart = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1)).toISOString();
  const [{ data: recent, error: e1 }, { data: month, error: e2 }] = await Promise.all([
    db.from('copilot_usage').select('id').eq('user_id', me.id).gte('created_at', dayAgo).limit(DAILY),
    db.from('copilot_usage').select('cost_usd').gte('created_at', monthStart).limit(100000),
  ]);
  if (e1 || e2) return fail('copilot quota', e1 ?? e2);
  const today = (recent ?? []).length;
  if (today >= DAILY) return json({ error: `You have used the Copilot ${DAILY} times today. It resets 24 hours after your first use.`, remaining: 0 }, 429);
  const spent = (month ?? []).reduce((n: number, r: { cost_usd: number | string }) => n + Number(r.cost_usd), 0);
  if (spent >= MONTHLY_CAP) return json({ error: 'The Copilot has reached this month’s limit. It comes back on the 1st.', remaining: 0 }, 503);
  const remaining = Math.max(0, DAILY - today - 1);

  // ── Build the request for this job (context is read as the caller) ──
  const user = asCaller(req);
  let system = SYSTEM_PROMPT; let schema: unknown = PLAN_SCHEMA; let content = ''; let messages: { role: 'user' | 'assistant'; content: string }[] | null = null;
  let effort: 'low' | 'medium' = mode === 'assist' ? 'low' : 'medium'; let finish: (raw: any) => Response;

  if (mode === 'draft' || mode === 'revise') {
    const p = cleanInput(body); if (!p.ok) return json({ error: p.error }, 400);
    content = userMessage(p.input);
    finish = (raw) => { const plan = normalizePlan(raw); return plan.milestones.length ? json({ plan, remaining }) : json({ error: 'The Copilot didn’t produce a usable plan. Try adding more detail to your idea.' }, 422); };
  } else if (mode === 'chat') {
    const c = cleanChat(body); if (!c.ok) return json({ error: c.error }, 400);
    system = CHAT_SYSTEM; schema = TURN_SCHEMA; effort = 'low'; messages = chatMessages(c.messages, c.draft);
    finish = (raw) => {
      const draft = normalizeDraft(raw?.draft);
      const reply = String(raw?.reply ?? '').trim().slice(0, 1200) || 'Got it. What else should the project page say?';
      const suggestions = (Array.isArray(raw?.suggestions) ? raw.suggestions : []).map((x: unknown) => String(x ?? '').trim().slice(0, 80)).filter(Boolean).slice(0, 4);
      const stillNeeded = (Array.isArray(raw?.still_needed) ? raw.still_needed : []).map((x: unknown) => String(x ?? '').trim().slice(0, 80)).filter(Boolean).slice(0, 8);
      return json({ reply, suggestions, draft, ready: draftReady(draft), still_needed: stillNeeded, remaining });
    };
  } else if (mode === 'section') {
    const c = cleanSection(body); if (!c.ok) return json({ error: c.error }, 400);
    system = SECTION_SYSTEM; schema = DRAFT_SCHEMA; effort = 'low'; content = sectionMessage(c.draft, c.section, c.instruction);
    finish = (raw) => json({ draft: mergeSection(c.draft, normalizeDraft(raw), c.section), section: c.section, remaining });
  } else if (mode === 'application') {
    if (!isUuid(body?.projectId) || !isUuid(body?.roleId)) return json({ error: 'Choose the role you are applying for.' }, 400);
    const [{ data: project }, { data: role }, { data: profile }, { data: past }, { data: work }] = await Promise.all([
      user.from('projects').select('id, name, tagline, description, mvp_in, tech_stack, category, owner_id').eq('id', body.projectId).maybeSingle(),
      user.from('project_roles').select('title, description, skills, hours_per_week, project_id, filled').eq('id', body.roleId).maybeSingle(),
      user.from('profiles').select('headline, bio, skills, experience, weekly_hours, interests').eq('id', me.id).maybeSingle(),
      user.from('past_projects').select('name, role, year, summary, tech').eq('user_id', me.id).limit(8),
      user.from('pulse_checkins').select('summary, my_part, project_id').eq('user_id', me.id).eq('review_status', 'acknowledged').limit(12),
    ]);
    if (!project || !role || role.project_id !== project.id) return json({ error: 'That project or role was not found.' }, 404);
    if (project.owner_id === me.id) return json({ error: 'This is your own project.' }, 400);
    const workIds = [...new Set((work ?? []).map((x: any) => x.project_id))];
    const { data: workProjects } = workIds.length ? await user.from('projects').select('id, name').in('id', workIds) : { data: [] };
    const nameOf = new Map((workProjects ?? []).map((x: any) => [x.id, x.name]));
    system = APPLICATION_SYSTEM; schema = APPLICATION_SCHEMA;
    content = applicationMessage({
      project: { name: project.name, tagline: project.tagline ?? '', description: String(project.description ?? '').slice(0, 2400), mvp_in: String(project.mvp_in ?? '').slice(0, 600), tech_stack: project.tech_stack ?? [], category: project.category },
      role: { title: role.title, description: String(role.description ?? '').slice(0, 600), skills: role.skills ?? [], hours_per_week: role.hours_per_week ?? 5 },
      profile: { headline: profile?.headline ?? '', bio: String(profile?.bio ?? '').slice(0, 800), skills: profile?.skills ?? [], experience: profile?.experience ?? '', weekly_hours: profile?.weekly_hours ?? 0, interests: profile?.interests ?? [] },
      past_projects: (past ?? []).map((x: any) => ({ title: x.name, description: String(x.summary ?? '').slice(0, 300), role: x.role || undefined, year: x.year || undefined, tech: x.tech ?? [] })),
      acknowledged_work: (work ?? []).map((x: any) => ({ project: nameOf.get(x.project_id) ?? 'a project', summary: String(x.my_part || x.summary || '').slice(0, 200) })),
      current: { note: String(body?.current?.note ?? '').slice(0, 800), contribution: String(body?.current?.contribution ?? '').slice(0, 800), first_week: String(body?.current?.first_week ?? '').slice(0, 1200) },
    });
    finish = (raw) => json({ help: normalizeApplication(raw), remaining });
  } else if (mode === 'rewrite') {
    const field = body?.field as RewriteField;
    if (!isUuid(body?.projectId) || !(field in REWRITE_FIELDS)) return json({ error: 'Choose what to improve.' }, 400);
    const text = String(body?.text ?? '').trim();
    if (text.length < 10) return json({ error: 'Write a little first, then ask the Copilot to improve it.' }, 400);
    const { data: project } = await user.from('projects').select('id, name, tagline, category, tech_stack, owner_id').eq('id', body.projectId).maybeSingle();
    if (!project || project.owner_id !== me.id) return json({ error: 'Only the founder can do this.' }, 403);
    system = REWRITE_SYSTEM; schema = REWRITE_SCHEMA; effort = 'low';
    content = `Project: ${JSON.stringify({ name: project.name, tagline: project.tagline, category: project.category, tech: project.tech_stack })}\n\nField: ${field} (at most ${REWRITE_FIELDS[field]} characters${field === 'description' ? ', at most 300 words' : ''})\n\nCurrent text:\n${text.slice(0, 2400)}\n\nThe owner asks: ${String(body?.instruction ?? '').trim().slice(0, 300) || 'Make it clearer and more specific for people deciding whether to join.'}`;
    finish = (raw) => json({ suggestion: normalizeRewrite(field, raw), remaining });
  } else if (mode === 'assist') {
    const a = cleanAssist(body); if (!a.ok) return json({ error: a.error }, 400);
    const ctx = await assistContext(user, me.id, a.kind, body);
    if ('error' in ctx) return json({ error: ctx.error }, ctx.status);
    system = `${ASSIST_SYSTEM}\n\nThis page: ${a.kind}. ${ASSIST_KIND_HELP[a.kind]}`; schema = ASSIST_SCHEMA;
    content = `${ctx.text}\n\nWhat the person asked: ${a.question || '(they pressed the suggestion button without typing anything)'}`;
    finish = (raw) => json({ result: normalizeAssist(raw, ctx.projectIds), remaining });
  } else {
    if (!isUuid(body?.projectId) || !isUuid(body?.milestoneId)) return json({ error: 'Choose a milestone.' }, 400);
    const [{ data: project }, { data: ms }, { data: tasks }] = await Promise.all([
      user.from('projects').select('id, name, tagline, description, mvp_in, tech_stack, owner_id').eq('id', body.projectId).maybeSingle(),
      user.from('milestones').select('id, title, details, project_id').eq('id', body.milestoneId).maybeSingle(),
      user.from('tasks').select('title').eq('milestone_id', body.milestoneId).limit(100),
    ]);
    if (!project || project.owner_id !== me.id) return json({ error: 'Only the founder can add tasks.' }, 403);
    if (!ms || ms.project_id !== project.id) return json({ error: 'That milestone was not found.' }, 404);
    const existing = (tasks ?? []).map((t: any) => String(t.title));
    system = TASKS_SYSTEM; schema = TASKS_SCHEMA;
    content = `Project: ${JSON.stringify({ name: project.name, tagline: project.tagline, description: String(project.description ?? '').slice(0, 1500), v1: String(project.mvp_in ?? '').slice(0, 600), tech: project.tech_stack })}\n\nMilestone: ${JSON.stringify({ title: ms.title, details: ms.details })}\n\nTasks that already exist: ${JSON.stringify(existing)}`;
    finish = (raw) => json({ ...normalizeTasks(raw, existing), remaining });
  }

  // ── Call Claude ──
  const client = new Anthropic({ apiKey: key, maxRetries: 1, timeout: 140_000 });
  const record = async (ok: boolean, u: Usage = {}, model = MODEL) => {
    const row = { user_id: me.id, kind: mode, ok, input_tokens: u.input_tokens ?? 0, output_tokens: u.output_tokens ?? 0, cost_usd: costUsd(u), model };
    const { error } = await db.from('copilot_usage').insert(row);
    // Before migration 060 the table only knows 'draft' and 'revise': still record the cost so the monthly cap keeps working.
    if (error) await db.from('copilot_usage').insert({ ...row, kind: mode === 'draft' ? 'draft' : 'revise' });
  };
  const params = {
    model: MODEL,
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01' as const],
    fallbacks: 'default' as const,
    output_config: { effort, format: { type: 'json_schema' as const, schema: schema as Record<string, unknown> } },
    system: [{ type: 'text' as const, text: system, cache_control: { type: 'ephemeral' as const } }],
    messages: messages ?? [{ role: 'user' as const, content }],
  };
  type Out = { status: number; body: unknown };
  /** What the person gets when the call itself failed. Anthropic's own wording is never shown. */
  const failure = (e: unknown): Out => {
    if (e instanceof Anthropic.RateLimitError) return { status: 429, body: { error: 'The Copilot is busy right now. Try again in a minute.' } };
    console.error('[copilot]', e instanceof Error ? e.message : e);
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return { status: 503, body: { error: 'Something went wrong on our side. Try again in a moment.' } };
    return { status: 502, body: { error: 'Something went wrong on our side. Try again in a moment.' } };
  };
  /** A finished Claude message becomes the job's answer (or a plain error). */
  const settle = async (msg: { stop_reason: string | null; content: { type: string; text?: string }[] }): Promise<Out> => {
    if (msg.stop_reason === 'refusal') return { status: 422, body: { error: 'The Copilot couldn’t help with this. Try saying it differently.' } };
    if (msg.stop_reason === 'max_tokens') return { status: 422, body: { error: 'The answer came out too long. Try asking for something smaller.' } };
    const text = msg.content.map((b) => (b.type === 'text' ? b.text ?? '' : '')).join('');
    let raw: unknown;
    try { raw = JSON.parse(text); } catch { console.error('[copilot parse] answer was not JSON'); return { status: 500, body: { error: 'Something went wrong on our side. Try again in a moment.' } }; }
    const res = finish(raw);
    return { status: res.status, body: await res.json() };
  };
  const out = (o: Out) => json(o.body, o.status);

  // ── Streaming: the page asks for text as it is written (conversation turns and page help). The final event carries the same body the
  //    normal call would have returned, so the page can always fall back to it. ──
  if (body?.stream === true && (mode === 'chat' || mode === 'assist' || mode === 'draft' || mode === 'revise')) {
    const enc = new TextEncoder();
    const sse = new ReadableStream({
      async start(ctrl) {
        const send = (event: string, data: unknown) => ctrl.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        try {
          const stream = client.beta.messages.stream(params);
          stream.on('text', (delta: string) => send('delta', { t: delta }));
          const msg = await stream.finalMessage();
          await record(true, msg.usage, msg.model);
          send('result', await settle(msg));
        } catch (e) {
          await record(false);
          send('result', failure(e));
        } finally { ctrl.close(); }
      },
    });
    return new Response(sse, { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'X-Accel-Buffering': 'no' } });
  }

  let msg;
  try { msg = await client.beta.messages.stream(params).finalMessage(); }
  catch (e) { await record(false); return out(failure(e)); }
  await record(true, msg.usage, msg.model);
  return out(await settle(msg));
});
