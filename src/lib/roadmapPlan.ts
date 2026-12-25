import { useQuery } from '@tanstack/react-query';
import { toError } from '@/lib/errors';
import { roleFamily } from '@/lib/roles';
import { supabase } from '@/lib/supabase';
import type { Milestone, Project, Task, TaskStatus } from '@/types';
import { colors } from '@/theme';

/**
 * The roadmap: milestones (the big steps, approved by the founder) and the tasks inside them.
 * Assembly suggests a starting roadmap from the project's own description; the founder edits and approves it. The suggestions are
 * smart templates that run on the phone, not an AI model, and they are labelled "Suggested" for that reason.
 * Every rule is also enforced by the database (migration 035).
 */

// ───────── What kind of software is it? ─────────
export type SoftwareKind = 'mobile' | 'web' | 'ai' | 'api' | 'game' | 'data' | 'general';
export const KIND_LABEL: Record<SoftwareKind, string> = {
  mobile: 'mobile app', web: 'web app', ai: 'AI product', api: 'developer tool or API', game: 'game', data: 'data or analytics tool', general: 'software project',
};
const has = (text: string, words: string[]) => words.some((w) => new RegExp(`(^|[^a-z0-9])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`, 'i').test(text));

export interface RoadmapInput { name?: string; tagline?: string; description?: string; category?: string; techStack?: string[]; roles?: { title: string; skills?: string[] }[]; weeks: number }

export function detectKind(i: Omit<RoadmapInput, 'weeks'>): SoftwareKind {
  const text = [i.name, i.tagline, i.description, ...(i.techStack ?? [])].filter(Boolean).join(' ').toLowerCase();
  if (i.category === 'Games' || has(text, ['game', 'unity', 'godot', 'unreal', 'multiplayer', 'gameplay'])) return 'game';
  if (i.category === 'AI / ML' || has(text, ['ai', 'ml', 'llm', 'gpt', 'machine learning', 'model', 'openai', 'pytorch', 'tensorflow', 'chatbot', 'nlp'])) return 'ai';
  if (has(text, ['mobile', 'ios', 'android', 'react native', 'expo', 'flutter', 'swift', 'kotlin', 'app store'])) return 'mobile';
  if (i.category === 'Developer Tools' || has(text, ['api', 'sdk', 'cli', 'library', 'plugin', 'extension', 'developer tool'])) return 'api';
  if (has(text, ['dashboard', 'analytics', 'data pipeline', 'etl', 'visualization', 'visualisation', 'metrics'])) return 'data';
  if (has(text, ['web', 'website', 'next.js', 'react', 'vue', 'svelte', 'saas', 'browser'])) return 'web';
  return 'general';
}

interface Step { title: string; details: string; weight: number; tasks: string[] }
const BACKENDS = ['Supabase', 'Firebase', 'Node.js', 'FastAPI', 'Django', 'Express', 'PostgreSQL', 'Rails'];

function templates(kind: SoftwareKind, backend: string): Step[] {
  const be = backend ? ` with ${backend}` : '';
  const T: Record<SoftwareKind, Step[]> = {
    mobile: [
      { title: 'Planning & Design', details: 'Define the features, user flows, screens and architecture.', weight: 1, tasks: ['Agree the V1 feature list', 'Map the main user flows', 'Design the key screens'] },
      { title: 'Core Development', details: 'Build the app screens, the backend and the database.', weight: 2, tasks: [`Set up the backend and authentication${be}`, 'Design the database schema', 'Build the main screens'] },
      { title: 'Integration & Testing', details: 'Connect the app to the backend, fix bugs and test on real phones.', weight: 1, tasks: ['Connect the screens to the backend', 'Test on iOS and Android devices', 'Fix the top bugs'] },
      { title: 'Launch', details: 'Ship a build people can install and prepare the showcase.', weight: 1, tasks: ['Publish a TestFlight / internal build', 'Record the demo video', 'Write the launch post'] },
    ],
    web: [
      { title: 'Planning & Design', details: 'Define the features, pages, user flows and architecture.', weight: 1, tasks: ['Agree the V1 feature list', 'Wireframe the main pages', 'Choose the stack and hosting'] },
      { title: 'Core Development', details: 'Build the frontend, backend and database.', weight: 2, tasks: [`Set up authentication${be}`, 'Design the database schema', 'Build the main pages'] },
      { title: 'Integration & Testing', details: 'Connect everything, fix bugs and test the main flows end to end.', weight: 1, tasks: ['Connect the frontend to the API', 'Test the main flows end to end', 'Fix the top bugs'] },
      { title: 'Launch', details: 'Deploy it and prepare the final showcase.', weight: 1, tasks: ['Deploy to production', 'Set up the domain and analytics', 'Record the demo'] },
    ],
    ai: [
      { title: 'Problem & Data', details: 'Pin down the task the AI does, the data it needs and how to judge it.', weight: 1, tasks: ['Write the one-page problem statement', 'Collect or choose the starter data', 'Decide how to measure quality'] },
      { title: 'Model & Core Development', details: 'Get a working model or prompt pipeline and the backend around it.', weight: 2, tasks: ['Build a baseline model or prompt', `Set up the backend and storage${be}`, 'Evaluate the baseline on test cases'] },
      { title: 'Product & Integration', details: 'Put the AI behind a real interface and make it reliable.', weight: 1, tasks: ['Build the user interface', 'Connect the interface to the model', 'Handle failures and costs'] },
      { title: 'Testing & Launch', details: 'Test with real users, fix what breaks, and launch.', weight: 1, tasks: ['Test with five real users', 'Deploy to production', 'Prepare the demo'] },
    ],
    api: [
      { title: 'Design the Interface', details: 'Decide what developers call, what they get back, and the first use case.', weight: 1, tasks: ['Write the API / CLI design', 'Pick the first real use case', 'Set up the repository and CI'] },
      { title: 'Core Development', details: 'Build the core functionality and its tests.', weight: 2, tasks: ['Implement the core features', 'Write unit tests', `Set up storage and auth if needed${be}`] },
      { title: 'Docs & Examples', details: 'Make it easy to start: documentation, examples, error messages.', weight: 1, tasks: ['Write the getting-started guide', 'Add two working examples', 'Improve error messages'] },
      { title: 'Release', details: 'Publish a version people can install and announce it.', weight: 1, tasks: ['Publish version 0.1', 'Write the release notes', 'Share it with first users'] },
    ],
    game: [
      { title: 'Concept & Prototype', details: 'Find the core loop and prove it is fun in a rough prototype.', weight: 1, tasks: ['Write the one-page game concept', 'Prototype the core loop', 'Playtest the prototype'] },
      { title: 'Core Gameplay', details: 'Build the main mechanics, controls and first levels.', weight: 2, tasks: ['Build the main mechanics', 'Create the first level', 'Add placeholder art and sound'] },
      { title: 'Content & Polish', details: 'Add content, art and sound, and fix what feels wrong.', weight: 1, tasks: ['Add final art and sound', 'Balance difficulty', 'Fix the top bugs'] },
      { title: 'Launch', details: 'Publish a playable build and prepare the showcase.', weight: 1, tasks: ['Publish a playable build', 'Record a gameplay trailer', 'Write the launch post'] },
    ],
    data: [
      { title: 'Questions & Data Sources', details: 'Decide what questions it answers and where the data comes from.', weight: 1, tasks: ['List the questions it must answer', 'Find and access the data sources', 'Sketch the dashboard'] },
      { title: 'Pipeline & Core', details: 'Load, clean and store the data, and build the core views.', weight: 2, tasks: ['Build the data pipeline', `Set up the database${be}`, 'Build the main charts and views'] },
      { title: 'Accuracy & Testing', details: 'Check the numbers are right and the tool is fast enough.', weight: 1, tasks: ['Check the numbers against a source of truth', 'Test with real users', 'Fix the top bugs'] },
      { title: 'Launch', details: 'Deploy it and prepare the showcase.', weight: 1, tasks: ['Deploy it', 'Write how-to-use notes', 'Prepare the demo'] },
    ],
    general: [
      { title: 'Planning & Design', details: 'Define features, user flows, UI/UX and architecture.', weight: 1, tasks: ['Agree the V1 feature list', 'Sketch the main user flows', 'Choose the stack'] },
      { title: 'Core Development', details: 'Build the frontend, backend and database.', weight: 2, tasks: [`Set up the project and authentication${be}`, 'Design the data model', 'Build the main features'] },
      { title: 'Integration & Testing', details: 'Connect components, fix bugs and test functionality.', weight: 1, tasks: ['Connect the pieces end to end', 'Test the main flows', 'Fix the top bugs'] },
      { title: 'Launch', details: 'Deploy the application and prepare the final showcase.', weight: 1, tasks: ['Deploy to production', 'Prepare the demo', 'Write the launch post'] },
    ],
  };
  return T[kind];
}

export interface MilestoneDraft { key: string; title: string; details: string; startWeek: number; endWeek: number; tasks: string[] }

/** Lay the milestones end to end across `weeks`, in proportion to their weight. Each gets at least one week; short roadmaps share weeks. */
export function spreadWeeks(weights: number[], weeks: number): { startWeek: number; endWeek: number }[] {
  const W = Math.max(1, Math.round(weeks)), total = weights.reduce((a, b) => a + b, 0) || 1;
  let acc = 0;
  return weights.map((w) => {
    const s = Math.min(W, Math.floor((acc / total) * W) + 1); acc += w;
    const e = Math.min(W, Math.max(s, Math.round((acc / total) * W)));
    return { startWeek: s, endWeek: e };
  });
}

let keySeq = 0;
export const draftKey = () => `d${Date.now().toString(36)}${(keySeq++).toString(36)}`;

/** A suggested roadmap for this project: milestones that fit its kind of software, spread across its timeline, each with starter tasks. */
export function suggestRoadmap(i: RoadmapInput): { kind: SoftwareKind; milestones: MilestoneDraft[] } {
  const kind = detectKind(i);
  const backend = BACKENDS.find((b) => (i.techStack ?? []).some((t) => t.toLowerCase() === b.toLowerCase())) ?? '';
  const steps = templates(kind, backend).map((s) => ({ ...s, tasks: [...s.tasks] }));
  // Tailor to the team the founder is recruiting: a designer gets design work in the first step, a QA person gets a test plan.
  const fams = new Set((i.roles ?? []).map((r) => roleFamily(r.title, r.skills ?? [])));
  if (fams.has('Design') && !steps[0].tasks.some((t) => /design/i.test(t))) steps[0].tasks.push('Create the visual design in Figma');
  if (fams.has('QA')) steps[2].tasks.push('Write the test plan');
  if (i.weeks >= 10) steps.splice(3, 0, { title: 'Beta with real users', details: 'Put it in front of real users, listen, and fix what matters before launch.', weight: 1, tasks: ['Recruit ten beta users', 'Collect and sort feedback', 'Ship the top fixes'] });
  const spans = spreadWeeks(steps.map((s) => s.weight), i.weeks);
  return { kind, milestones: steps.map((s, n) => ({ key: draftKey(), title: s.title, details: s.details, tasks: s.tasks, ...spans[n] })) };
}

export const weeksLabel = (s?: number, e?: number) => (!s || !e ? '' : s === e ? `Week ${s}` : `Weeks ${s}–${e}`);
/** Move item `i` one place up (-1) or down (+1). */
export function move<T>(list: T[], i: number, dir: -1 | 1): T[] {
  const j = i + dir; if (j < 0 || j >= list.length) return list;
  const out = [...list]; [out[i], out[j]] = [out[j], out[i]]; return out;
}
/** What the founder's draft must look like before it can be posted. */
export function roadmapErrors(ms: MilestoneDraft[], weeks: number): string | null {
  if (ms.length === 0) return 'Add at least one phase.';
  if (ms.some((m) => !m.title.trim())) return 'Every phase needs a title.';
  if (ms.some((m) => m.title.trim().length > 120)) return 'Keep phase titles to 120 characters.';
  if (ms.some((m) => m.details.length > 300)) return 'Keep each description to 300 characters.';
  if (ms.some((m) => m.startWeek < 1 || m.endWeek < m.startWeek || m.endWeek > weeks)) return `Each phase must fit inside the ${weeks}-week roadmap.`;
  return null;
}

// ───────── Tasks ─────────
export const TASK_STATUS: Record<TaskStatus, { label: string; color: string }> = {
  todo: { label: 'To Do', color: colors.faint }, doing: { label: 'In Progress', color: colors.idea }, review: { label: 'In Review', color: colors.ink }, done: { label: 'Done', color: colors.live },
};
export const TASK_ORDER: TaskStatus[] = ['todo', 'doing', 'review', 'done'];

export const tasksKey = (projectId: string) => ['tasks', projectId] as const;
export const toTask = (r: any): Task => ({
  id: r.id, projectId: r.project_id, title: r.title, description: r.description ?? '', status: r.status, assigneeId: r.assignee_id ?? undefined, dueOn: r.due_on ?? undefined,
  createdBy: r.created_by ?? undefined, createdAt: r.created_at, priority: r.priority ?? 'normal', blocked: !!r.blocked, blockedReason: r.blocked_reason ?? '', milestoneId: r.milestone_id ?? undefined,
  statusChangedAt: r.status_changed_at ?? undefined, completedAt: r.completed_at ?? undefined,
  sprintNo: r.sprint_no ?? undefined, acceptance: r.acceptance ?? '', startNote: r.start_note ?? undefined, startedAt: r.started_at ?? undefined,
  submittedSummary: r.submitted_summary ?? undefined, submittedAt: r.submitted_at ?? undefined, approvedAt: r.approved_at ?? undefined,
});
export function useTasks(projectId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: tasksKey(projectId ?? ''), enabled: !!projectId && enabled, staleTime: 15_000, retry: 0,
    queryFn: async (): Promise<Task[]> => {
      const { data, error } = await supabase.from('tasks').select('*').eq('project_id', projectId).order('created_at', { ascending: true });
      if (error) throw toError(error);
      return ((data ?? []) as any[]).map(toTask);
    },
  });
}

const rpc = async (name: string, args: Record<string, unknown>) => { const { error } = await supabase.rpc(name, args); if (error) throw toError(error); };
const ok = (r: { error: unknown }) => { if (r.error) throw toError(r.error as never); };
/** Moves a task. A note (what was done) goes into the founder's "ready for review" notification; if the database does not have that yet, the move is made without it. */
export async function setTaskStatus(taskId: string, status: TaskStatus, note?: string) {
  if (note?.trim()) {
    const { error } = await supabase.rpc('set_task_status', { p_task: taskId, p_status: status, p_note: note.trim().slice(0, 300) });
    if (!error) return;
    if (error.code !== 'PGRST202' && error.code !== '42883') throw toError(error);   // anything but "that version of the function is not there yet"
  }
  return rpc('set_task_status', { p_task: taskId, p_status: status });
}
export const setTaskBlocked = (taskId: string, blocked: boolean, reason: string | null) => rpc('set_task_blocked', { p_task: taskId, p_blocked: blocked, p_reason: reason });
export const startNextSprint = (projectId: string, review: string, days: number, focus: string | null) => rpc('start_next_sprint', { p_project: projectId, p_review: review, p_days: days, p_focus: focus });

// ───────── The sprint board (migration 063): every move asks for a note, and only the founder approves ─────────
export const startTask = (taskId: string, note: string) => rpc('start_task', { p_task: taskId, p_note: note });
// The screenshot is only sent when there is one. A database without migration 064 does not know that argument yet: then the screenshot link
// travels in the notes instead, so nothing is lost.
export async function submitTask(taskId: string, summary: string, link: string | null, notes: string | null, screenshot?: string | null): Promise<void> {
  const base = { p_task: taskId, p_summary: summary, p_link: link, p_notes: notes };
  if (!screenshot) return rpc('submit_task', base);
  const { error } = await supabase.rpc('submit_task', { ...base, p_screenshot: screenshot });
  if (!error) return;
  if (/could not find the function|schema cache/i.test(error.message ?? '')) return rpc('submit_task', { ...base, p_notes: [notes, `Screenshot: ${screenshot}`].filter(Boolean).join('\n') });
  throw toError(error);
}
export const reviewTask = (taskId: string, decision: 'approve' | 'changes', feedback: string | null) => rpc('review_task', { p_task: taskId, p_decision: decision, p_feedback: feedback });
export const completeProjectSprint = (projectId: string, review: string | null) => rpc('complete_project_sprint', { p_project: projectId, p_review: review });
export const releaseNextSprint = (projectId: string, days: number, focus: string | null) => rpc('release_next_sprint', { p_project: projectId, p_days: days, p_focus: focus });

export interface TaskEvent { id: string; kind: 'assigned' | 'started' | 'submitted' | 'approved' | 'changes_requested'; body: string; link?: string; screenshot?: string; notes?: string; actorId?: string; createdAt: string }
export function useTaskEvents(taskId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ['task-events', taskId ?? ''], enabled: !!taskId && enabled, staleTime: 10_000, retry: 0,
    queryFn: async (): Promise<TaskEvent[]> => {
      const { data, error } = await (supabase as unknown as { from: (t: string) => any }).from('task_events').select('*').eq('task_id', taskId).order('created_at', { ascending: true });
      if (error) throw toError(error);
      return ((data ?? []) as any[]).map((r) => ({ id: r.id, kind: r.kind, body: r.body ?? '', link: r.meta?.link, screenshot: r.meta?.screenshot, notes: r.meta?.notes, actorId: r.actor_id ?? undefined, createdAt: r.created_at }));
    },
  });
}

export interface SprintPlan { sprintNo: number; name: string; objective: string; startsOn?: string; endsOn?: string }
export function useSprintPlans(projectId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ['sprint-plans', projectId ?? ''], enabled: !!projectId && enabled, staleTime: 10_000, retry: 0,
    queryFn: async (): Promise<SprintPlan[]> => {
      const { data, error } = await (supabase as unknown as { from: (t: string) => any }).from('sprint_plans').select('*').eq('project_id', projectId).order('sprint_no');
      if (error) throw toError(error);
      return ((data ?? []) as any[]).map((r) => ({ sprintNo: r.sprint_no, name: r.name ?? '', objective: r.objective ?? '', startsOn: r.starts_on ?? undefined, endsOn: r.ends_on ?? undefined }));
    },
  });
}
export async function saveSprintPlan(projectId: string, p: SprintPlan) {
  ok(await (supabase as unknown as { from: (t: string) => any }).from('sprint_plans').upsert({ project_id: projectId, sprint_no: p.sprintNo, name: p.name.trim(), objective: p.objective.trim(), starts_on: p.startsOn || null, ends_on: p.endsOn || null }, { onConflict: 'project_id,sprint_no' }));
}

/** Founder-only edits (the database refuses anyone else). */
export async function createTask(projectId: string, t: { title: string; milestoneId?: string | null; assigneeId?: string | null; dueOn?: string | null; description?: string; acceptance?: string; priority?: 'low' | 'normal' | 'high'; sprintNo?: number | null }) {
  const row: Record<string, unknown> = { project_id: projectId, title: t.title.trim(), milestone_id: t.milestoneId ?? null, assignee_id: t.assigneeId ?? null, due_on: t.dueOn ?? null, description: t.description ?? '' };
  // These columns exist from migration 063; they are only sent when used, so an older database keeps working.
  if (t.acceptance) row.acceptance = t.acceptance; if (t.priority && t.priority !== 'normal') row.priority = t.priority; if (t.sprintNo) row.sprint_no = t.sprintNo;
  ok(await supabase.from('tasks').insert(row));
}
export async function updateTask(id: string, patch: { title?: string; assigneeId?: string | null; dueOn?: string | null; milestoneId?: string | null; description?: string; acceptance?: string; priority?: 'low' | 'normal' | 'high'; sprintNo?: number }) {
  const row: Record<string, unknown> = {};
  if (patch.description !== undefined) row.description = patch.description.trim();
  if (patch.acceptance !== undefined) row.acceptance = patch.acceptance.trim();
  if (patch.priority !== undefined) row.priority = patch.priority;
  if (patch.sprintNo !== undefined) row.sprint_no = patch.sprintNo;
  if (patch.title !== undefined) row.title = patch.title.trim();
  if (patch.assigneeId !== undefined) row.assignee_id = patch.assigneeId;
  if (patch.dueOn !== undefined) row.due_on = patch.dueOn;
  if (patch.milestoneId !== undefined) row.milestone_id = patch.milestoneId;
  ok(await supabase.from('tasks').update(row).eq('id', id));
}
export async function deleteTask(id: string) { ok(await supabase.from('tasks').delete().eq('id', id)); }

export async function addMilestone(projectId: string, m: { title: string; details?: string; startWeek?: number; endWeek?: number; targetOn?: string | null; position: number }) {
  ok(await supabase.from('milestones').insert({ project_id: projectId, title: m.title.trim(), details: m.details?.trim() || null, target: weeksLabel(m.startWeek, m.endWeek) || 'Milestone', done: false, position: m.position,
    start_week: m.startWeek ?? null, end_week: m.endWeek ?? null, target_on: m.targetOn ?? null }));
}
export async function updateMilestone(id: string, patch: { title?: string; details?: string; startWeek?: number; endWeek?: number; targetOn?: string | null; assigneeId?: string | null }) {
  const row: Record<string, unknown> = {};
  if (patch.title !== undefined) row.title = patch.title.trim();
  if (patch.details !== undefined) row.details = patch.details.trim() || null;
  if (patch.startWeek !== undefined) row.start_week = patch.startWeek;
  if (patch.endWeek !== undefined) row.end_week = patch.endWeek;
  if (patch.startWeek !== undefined || patch.endWeek !== undefined) row.target = weeksLabel(patch.startWeek, patch.endWeek) || 'Milestone';
  if (patch.targetOn !== undefined) row.target_on = patch.targetOn;
  if (patch.assigneeId !== undefined) row.assignee_id = patch.assigneeId;
  ok(await supabase.from('milestones').update(row).eq('id', id));
}
export async function removeMilestone(id: string) { ok(await supabase.from('milestones').delete().eq('id', id)); }
/** Save a new order: position = index. */
export async function reorderMilestones(ids: string[]) {
  for (const [i, id] of ids.entries()) ok(await supabase.from('milestones').update({ position: i }).eq('id', id));
}

// ───────── Progress and health ─────────
const todayIso = (now: Date) => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
export const isOverdue = (dueOn: string | undefined, done: boolean, now: Date = new Date()) => !!dueOn && !done && dueOn.slice(0, 10) < todayIso(now);

export interface MilestoneProgress { total: number; done: number; review: number; blocked: number; overdue: number; pct: number; late: boolean }
export function milestoneProgress(m: Milestone, tasks: Task[], now: Date = new Date()): MilestoneProgress {
  const mine = tasks.filter((t) => t.milestoneId === m.id);
  const done = mine.filter((t) => t.status === 'done').length;
  return {
    total: mine.length, done, review: mine.filter((t) => t.status === 'review').length, blocked: mine.filter((t) => t.blocked && t.status !== 'done').length,
    overdue: mine.filter((t) => isOverdue(t.dueOn, t.status === 'done', now)).length,
    pct: mine.length ? done / mine.length : m.done ? 1 : 0, late: isOverdue(m.targetOn, m.done, now),
  };
}

export interface RoadmapHealth { milestones: number; milestonesDone: number; current?: Milestone; tasks: number; tasksDone: number; overdueTasks: number; blockedTasks: number; lateMilestones: number; status: 'on_track' | 'at_risk' | 'behind' }
/** On track, at risk (blockers or overdue tasks) or behind (a milestone passed its deadline unfinished). */
export function roadmapHealth(p: Pick<Project, 'milestones'>, tasks: Task[], now: Date = new Date()): RoadmapHealth {
  const ms = [...p.milestones].sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
  const open = tasks.filter((t) => t.status !== 'done');
  const overdueTasks = open.filter((t) => isOverdue(t.dueOn, false, now)).length, blockedTasks = open.filter((t) => t.blocked).length;
  const lateMilestones = ms.filter((m) => isOverdue(m.targetOn, m.done, now)).length;
  return {
    milestones: ms.length, milestonesDone: ms.filter((m) => m.done).length, current: ms.find((m) => !m.done),
    tasks: tasks.length, tasksDone: tasks.length - open.length, overdueTasks, blockedTasks, lateMilestones,
    status: lateMilestones > 0 ? 'behind' : overdueTasks + blockedTasks > 0 ? 'at_risk' : 'on_track',
  };
}
export const HEALTH_LABEL: Record<RoadmapHealth['status'], { label: string; color: string }> = {
  on_track: { label: 'On track', color: colors.live }, at_risk: { label: 'At risk', color: colors.idea }, behind: { label: 'Behind', color: colors.danger },
};

/** "Week 5 of 8": where the roadmap is, counted from Sprint 1. */
export function roadmapWeek(p: Pick<Project, 'roadmapStartedAt' | 'sprintStartedAt' | 'roadmapWeeks'>, now: Date = new Date()): { week: number; total?: number } | null {
  const start = p.roadmapStartedAt ?? p.sprintStartedAt; if (!start) return null;
  const week = Math.max(1, Math.floor((now.getTime() - new Date(start).getTime()) / (7 * 86_400_000)) + 1);
  return { week, total: p.roadmapWeeks };
}

/**
 * What the team should be working on this week: the earliest unfinished milestone (an overdue one comes first, then the one whose
 * weeks include this week, then the next one). Answers "what do I do now?" without tying sprints to milestones.
 */
export function focusMilestone(p: Pick<Project, 'milestones' | 'roadmapStartedAt' | 'sprintStartedAt' | 'roadmapWeeks'>, now: Date = new Date()): { milestone: Milestone; overdue: boolean; week?: number } | null {
  const open = [...p.milestones].filter((m) => !m.done).sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
  if (!open.length) return null;
  const rw = roadmapWeek(p, now);
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const late = (m: Milestone) => (m.targetOn ? m.targetOn < today : !!rw && m.endWeek !== undefined && m.endWeek < rw.week);
  const overdue = open.find(late);
  if (overdue) return { milestone: overdue, overdue: true, week: rw?.week };
  const now_ = rw ? open.find((m) => (m.startWeek ?? 1) <= rw.week && rw.week <= (m.endWeek ?? m.startWeek ?? rw.week)) : undefined;
  return { milestone: now_ ?? open[0], overdue: false, week: rw?.week };
}

// ───────── The weekly check-in pulls in task activity ─────────
export interface WeekActivity { done: Task[]; review: Task[]; doing: Task[] }
/** The tasks this person moved since `since` (the start of the check-in week), so they don't have to type it again. */
export function weekActivity(tasks: Task[], userId: string, since: number): WeekActivity {
  const mine = tasks.filter((t) => t.assigneeId === userId && t.statusChangedAt && new Date(t.statusChangedAt).getTime() >= since);
  return { done: mine.filter((t) => t.status === 'done'), review: mine.filter((t) => t.status === 'review'), doing: mine.filter((t) => t.status === 'doing') };
}
export const activityCount = (a: WeekActivity) => a.done.length + a.review.length + a.doing.length;
/** A first draft of the check-in, written from the task activity. */
export function activityDraft(a: WeekActivity): string {
  const parts: string[] = [];
  if (a.done.length) parts.push(`Finished ${a.done.map((t) => t.title).join(', ')}`);
  if (a.review.length) parts.push(`${a.done.length ? 'sent' : 'Sent'} ${a.review.map((t) => t.title).join(', ')} for review`);
  if (!parts.length && a.doing.length) parts.push(`Working on ${a.doing.map((t) => t.title).join(', ')}`);
  return parts.join('; ').slice(0, 200);
}

// ───────── Sprint reviews ─────────
export interface SprintReview { id: string; number: number; startedAt: string; endedAt: string; review: string; nextFocus?: string; nextDays?: number }
export function useSprintReviews(projectId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ['sprint-reviews', projectId ?? ''], enabled: !!projectId && enabled, staleTime: 30_000, retry: 0,
    queryFn: async (): Promise<SprintReview[]> => {
      const { data, error } = await supabase.from('sprint_reviews').select('*').eq('project_id', projectId).order('number', { ascending: false });
      if (error) throw toError(error);
      return ((data ?? []) as any[]).map((r) => ({ id: r.id, number: r.number, startedAt: r.started_at, endedAt: r.ended_at, review: r.review, nextFocus: r.next_focus ?? undefined, nextDays: r.next_days ?? undefined }));
    },
  });
}

// ───────── Who may move a task where ─────────
export interface TaskCtx { meId: string; ownerId: string; canReview: boolean }
/** The statuses this person may move the task to (mirrors set_task_status in the database). */
export function taskMoves(t: Pick<Task, 'status' | 'assigneeId'>, c: TaskCtx): TaskStatus[] {
  if (c.meId === c.ownerId) return TASK_ORDER.filter((s) => s !== t.status);
  if (t.assigneeId === c.meId) return (['todo', 'doing', 'review'] as TaskStatus[]).filter((s) => s !== t.status);
  if (t.status === 'review' && c.canReview) return ['done', 'doing'];
  return [];
}
export const canFlagBlocked = (t: Pick<Task, 'status' | 'assigneeId'>, c: TaskCtx) => t.status !== 'done' && (c.meId === c.ownerId || t.assigneeId === c.meId);
export const MOVE_LABEL: Record<TaskStatus, string> = { todo: 'Move to To Do', doing: 'Start (In Progress)', review: 'Send for review', done: 'Mark Done' };
/** YYYY-MM-DD, a real date. */
export const isIsoDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(new Date(`${s}T12:00:00`).getTime());
