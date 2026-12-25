import type { Project, Task, TaskStatus } from '@/types';

/** The rules of the sprint board, in one pure place. The database enforces every one of them; the screens use this to explain and to allow or refuse a drag. */
export const COLUMNS: { key: TaskStatus; label: string; empty: string }[] = [
  { key: 'todo', label: 'To Do', empty: 'No tasks waiting to start.' },
  { key: 'doing', label: 'In Progress', empty: 'Nothing is being worked on right now.' },
  { key: 'review', label: 'In Review', empty: 'No submissions waiting for review.' },
  { key: 'done', label: 'Completed', empty: 'Completed tasks will appear here.' },
];

export type SprintState = 'not_started' | 'active' | 'completed';
export const sprintState = (p: Pick<Project, 'sprintStartedAt' | 'sprintCompletedAt'>): SprintState => (!p.sprintStartedAt ? 'not_started' : p.sprintCompletedAt ? 'completed' : 'active');
/** The sprint being worked on now (1 before anything has started: that is the sprint being prepared). */
export const currentSprint = (p: Pick<Project, 'sprintNumber' | 'sprintStartedAt'>) => (p.sprintStartedAt ? Math.max(1, p.sprintNumber ?? 1) : 1);
/** A task without a sprint tag (older database) counts as part of the current sprint. */
const sprintOf = (t: Pick<Task, 'sprintNo'>, p: Pick<Project, 'sprintNumber' | 'sprintStartedAt'>) => t.sprintNo ?? currentSprint(p);

/** The board shows only the sprint that has been released and is current. Before the first release it is empty. */
export function boardTasks(tasks: Task[], p: Pick<Project, 'sprintNumber' | 'sprintStartedAt'>): Task[] {
  if (!p.sprintStartedAt) return [];
  const n = currentSprint(p); return tasks.filter((t) => sprintOf(t, p) === n);
}
/** Everything released so far (current and finished sprints): what roadmap progress and history are built from. Never a future sprint. */
export function releasedTasks(tasks: Task[], p: Pick<Project, 'sprintNumber' | 'sprintStartedAt'>): Task[] {
  if (!p.sprintStartedAt) return tasks.filter((t) => sprintOf(t, p) <= 1 && !t.sprintNo);   // older data with no tags and no sprint yet: show as before
  const n = currentSprint(p); return tasks.filter((t) => sprintOf(t, p) <= n);
}
/** What the founder is preparing: tasks of one sprint that has not been released. */
export const plannedTasks = (tasks: Task[], sprintNo: number, p: Pick<Project, 'sprintNumber' | 'sprintStartedAt'>) => tasks.filter((t) => sprintOf(t, p) === sprintNo);
/** The sprint the founder plans next: the current one before it starts, otherwise the one after it. */
export const nextPlannedSprint = (p: Pick<Project, 'sprintNumber' | 'sprintStartedAt'>) => (p.sprintStartedAt ? currentSprint(p) + 1 : 1);

export interface Progress { total: number; todo: number; doing: number; review: number; done: number; pct: number; unassigned: number }
export function sprintProgress(tasks: Pick<Task, 'status' | 'assigneeId'>[]): Progress {
  const c = { total: tasks.length, todo: 0, doing: 0, review: 0, done: 0, unassigned: tasks.filter((t) => !t.assigneeId).length };
  for (const t of tasks) c[t.status] += 1;
  return { ...c, pct: c.total ? Math.round((c.done / c.total) * 100) : 0 };   // tasks in review are NOT counted as done
}
/** Why a sprint cannot be completed yet (null when it can). */
export function completionBlock(tasks: Pick<Task, 'status' | 'assigneeId'>[]): string | null {
  const g = sprintProgress(tasks);
  if (g.total === 0) return 'Add at least one task to this phase first.';
  const open = g.total - g.done;
  if (open === 0) return null;
  return `${open} of ${g.total} ${g.total === 1 ? 'task is' : 'tasks are'} not approved yet: ${g.todo} to do, ${g.doing} in progress, ${g.review} in review. Every task must be approved first.`;
}

export type MoveAction = 'start' | 'submit' | 'approve' | 'changes';
export type MoveDecision = { ok: true; action: MoveAction } | { ok: false; reason: string };
/** Whether dragging `t` into `to` is allowed for this person, and which popup it opens. `reason` is empty for "dropped where it already is". */
export function decideMove(t: Pick<Task, 'status' | 'assigneeId'>, to: TaskStatus, me: { id: string; isOwner: boolean }, state: SprintState): MoveDecision {
  if (t.status === to) return { ok: false, reason: '' };
  if (state !== 'active') return { ok: false, reason: state === 'completed' ? 'This phase is completed. Release the next one to keep going.' : 'This phase has not been released yet.' };
  if (t.status === 'done') return { ok: false, reason: 'Approved tasks stay completed.' };
  const mine = t.assigneeId === me.id;
  if (t.status === 'review') {
    if (!me.isOwner) return { ok: false, reason: 'Only the founder can approve work or send it back.' };
    if (to === 'done') return { ok: true, action: 'approve' };
    if (to === 'doing') return { ok: true, action: 'changes' };
    return { ok: false, reason: 'A task in review is approved or sent back by the founder.' };
  }
  if (to === 'done') return { ok: false, reason: 'Only the founder approves work, and only after it is submitted for review.' };
  if (!t.assigneeId) return { ok: false, reason: 'This task has no owner yet. The founder assigns tasks.' };
  if (!mine) return { ok: false, reason: me.isOwner ? 'Only the person it is assigned to can start or submit it.' : 'This task is assigned to someone else.' };
  if (t.status === 'todo') return to === 'doing' ? { ok: true, action: 'start' } : { ok: false, reason: 'Start the task first, then submit it for review.' };
  if (t.status === 'doing') return to === 'review' ? { ok: true, action: 'submit' } : { ok: false, reason: 'Once started, a task goes to review next.' };
  return { ok: false, reason: '' };
}

/**
 * Sorts tasks into sprints from the roadmap: a task goes to the sprint that covers the first week of its milestone. Only tasks that have not
 * started and are not in a finished sprint are moved, never more than five sprints ahead. Returns just the tasks that need to change.
 */
export function suggestSprints(tasks: Pick<Task, 'id' | 'status' | 'milestoneId' | 'sprintNo'>[], milestones: { id: string }[], _weeksPerSprint: number, firstOpenSprint: number): { id: string; sprintNo: number }[] {
  // One phase is one board stage: a task goes to the stage of its phase, in the order the phases are listed (at most six stages ahead).
  const at = new Map(milestones.map((m, i) => [m.id, i]));
  const out: { id: string; sprintNo: number }[] = [];
  for (const t of tasks) {
    if (t.status !== 'todo' || !t.milestoneId) continue;
    const i = at.get(t.milestoneId); if (i === undefined) continue;
    const target = Math.min(firstOpenSprint + 5, firstOpenSprint + i);
    if (target !== (t.sprintNo ?? firstOpenSprint)) out.push({ id: t.id, sprintNo: target });
  }
  return out;
}

/**
 * A roadmap laid out as board stages: each phase (milestone) is one stage, in order (at most six stages ahead), so "Phase 2" means the same
 * thing on the plan and on the board. A stage is named after its phase and its objective is the phase's goal. Pure, so the same layout serves
 * new projects and "Sort tasks into phases".
 */
export interface SprintLayoutItem { no: number; name: string; objective: string; milestoneIndexes: number[] }
export function layoutSprints(milestones: { title: string; details?: string | null; target?: string; startWeek?: number }[], _weeksPerSprint = 2, firstSprint = 1): SprintLayoutItem[] {
  const by = new Map<number, SprintLayoutItem>();
  milestones.forEach((m, i) => {
    const no = Math.min(firstSprint + 5, firstSprint + i);
    const it = by.get(no) ?? { no, name: '', objective: '', milestoneIndexes: [] };
    it.milestoneIndexes.push(i); by.set(no, it);
  });
  return [...by.values()].sort((a, b) => a.no - b.no).map((it) => {
    const ms = it.milestoneIndexes.map((i) => milestones[i]);
    const name = ms[0].title.trim().slice(0, 60);
    let objective = ms.map((m) => (m.details ?? '').trim() || m.title.trim()).join(' ').replace(/\s+/g, ' ');
    if (objective.length > 300) objective = `${objective.slice(0, 297).trimEnd()}…`;
    return { ...it, name, objective };
  });
}

/** The proof a task needs before it can be reviewed: a page on GitHub, GitLab or Bitbucket (a pull request, a commit or the repository). */
export const isGitLink = (url: string): boolean => /^https:\/\/(www\.)?(github\.com|gitlab\.com|bitbucket\.org)\/[^\s/]+\/\S+$/i.test(url.trim());

/** One colour per board stage, used by the columns, the teammate cards and their dots, so a stage looks the same everywhere. */
export const STAGE_COLOR: Record<TaskStatus, string> = { todo: '#A9B7CE', doing: '#F2B64A', review: '#EE8F3B', done: '#4FAF7C' };
