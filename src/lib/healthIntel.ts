import type { SprintReview } from '@/lib/roadmapPlan';
import type { PulseMember } from '@/lib/sprint';
import type { Milestone, Project, Task } from '@/types';

/**
 * Project health, measured. Every number is a count of real records (tasks, milestones, check-ins, reviews); the status
 * follows fixed, documented rules; the suggestions are the obvious next step for each risk found. Nothing is estimated
 * by a model and nothing is invented.
 */
const DAY = 86_400_000;
const isoDay = (d: Date) => d.toISOString().slice(0, 10);
const over = (dueOn: string | undefined, now: number) => !!dueOn && new Date(`${dueOn.slice(0, 10)}T23:59:59`).getTime() < now;

export type HealthLevel = 'on_track' | 'watch' | 'needs_attention';
export interface Risk { key: string; label: string; severity: 'low' | 'medium' | 'high'; fix: string }
export interface HealthIntel {
  level: HealthLevel;
  /** Share of planned work finished: tasks if the team uses them, otherwise milestones. 0–100. */
  progressPct: number;
  milestones: { done: number; total: number };
  tasks: { done: number; total: number; inReview: number };
  openBlockers: number;
  overdueTasks: number;
  missedMilestones: Milestone[];
  /** Contributions waiting for a teammate's review. */
  unreviewed: number;
  participation: { active: number; total: number; quiet: string[] };
  /** Tasks finished in each sprint, oldest first (past sprints from their review dates, plus the running one). */
  sprintTrend: { sprint: number; done: number }[];
  risks: Risk[];
}

export function projectHealthIntel(input: { project: Project; tasks: Task[]; pulse: PulseMember[]; reviews: SprintReview[]; now?: number }): HealthIntel {
  const { project, tasks, pulse, reviews } = input;
  const now = input.now ?? Date.now();
  const doneT = tasks.filter((t) => t.status === 'done').length;
  const ms = project.milestones;
  const msDone = ms.filter((m) => m.done).length;
  const open = tasks.filter((t) => t.status !== 'done');
  const blockers = open.filter((t) => t.blocked).length;
  const overdue = open.filter((t) => over(t.dueOn, now)).length;
  const missed = ms.filter((m) => !m.done && over(m.targetOn, now));
  const unreviewed = pulse.reduce((n, m) => n + (m.pendingCount ?? 0), 0);
  const quiet = pulse.filter((m) => !m.isOwner && m.health === 'flagged').map((m) => m.userId);
  const nudge = pulse.filter((m) => !m.isOwner && m.health === 'warning').length;
  const active = pulse.filter((m) => m.health === 'active').length;
  const progressPct = tasks.length ? Math.round((doneT / tasks.length) * 100) : ms.length ? Math.round((msDone / ms.length) * 100) : 0;

  const risks: Risk[] = [];
  if (blockers) risks.push({ key: 'blockers', label: `${blockers} open ${blockers === 1 ? 'blocker' : 'blockers'}`, severity: blockers >= 2 ? 'high' : 'medium', fix: 'Pair up on the blocked task this week, or move it out of the sprint.' });
  if (overdue) risks.push({ key: 'overdue', label: `${overdue} overdue ${overdue === 1 ? 'task' : 'tasks'}`, severity: overdue >= 3 ? 'high' : 'medium', fix: 'Re-plan the overdue work: shrink it, re-assign it, or move the date honestly.' });
  if (missed.length) risks.push({ key: 'milestones', label: `${missed.length} ${missed.length === 1 ? 'milestone' : 'milestones'} past the deadline`, severity: 'medium', fix: 'Decide whether to cut scope or move the milestone, and say so in an update.' });
  if (unreviewed >= 1) risks.push({ key: 'reviews', label: `${unreviewed} ${unreviewed === 1 ? 'contribution' : 'contributions'} waiting for review`, severity: unreviewed >= 3 ? 'medium' : 'low', fix: 'Ask a teammate to acknowledge or question them: unreviewed work doesn’t count toward badges.' });
  if (quiet.length) risks.push({ key: 'quiet', label: `${quiet.length} ${quiet.length === 1 ? 'person has' : 'people have'} gone quiet`, severity: 'high', fix: 'Reach out before re-opening the role: a short message often brings them back.' });
  else if (nudge) risks.push({ key: 'nudge', label: `${nudge} missed the last check-in`, severity: 'low', fix: 'A nudge in the team discussion is usually enough.' });
  if (project.sprintStartedAt && project.sprintEndsOn && !project.shippedAt) {
    const left = Math.ceil((new Date(`${project.sprintEndsOn}T23:59:59`).getTime() - now) / DAY);
    if (left <= 3 && left >= 0 && progressPct < 60 && tasks.length) risks.push({ key: 'sprint', label: `Sprint ends in ${left} ${left === 1 ? 'day' : 'days'} with ${progressPct}% done`, severity: 'medium', fix: 'Pick the one outcome that matters and cut the rest from this sprint.' });
  }

  const high = risks.filter((r) => r.severity === 'high').length;
  const level: HealthLevel = high >= 2 || (high >= 1 && risks.length >= 3) ? 'needs_attention' : risks.some((r) => r.severity !== 'low') || high ? 'watch' : 'on_track';

  const trend: { sprint: number; done: number }[] = [...reviews].sort((a, b) => a.number - b.number).map((r) => ({
    sprint: r.number,
    done: tasks.filter((t) => t.completedAt && t.completedAt >= r.startedAt && t.completedAt <= r.endedAt).length,
  }));
  if (project.sprintStartedAt) {
    const cur = project.sprintNumber ?? 1;
    if (!trend.some((t) => t.sprint === cur)) trend.push({ sprint: cur, done: tasks.filter((t) => t.completedAt && t.completedAt >= project.sprintStartedAt!).length });
  }

  return {
    level, progressPct, milestones: { done: msDone, total: ms.length }, tasks: { done: doneT, total: tasks.length, inReview: tasks.filter((t) => t.status === 'review').length },
    openBlockers: blockers, overdueTasks: overdue, missedMilestones: missed, unreviewed, participation: { active, total: pulse.length, quiet }, sprintTrend: trend, risks,
  };
}

export const HEALTH_LEVEL_LABEL: Record<HealthLevel, string> = { on_track: 'On track', watch: 'Worth a look', needs_attention: 'Needs attention' };
export { isoDay };
