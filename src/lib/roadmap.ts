import { useQuery } from '@tanstack/react-query';
import { toError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import type { Milestone, Project } from '@/types';

/**
 * The roadmap is the existing milestone list, plus phases, dates and one dependency per milestone.
 * Progress inside a milestone comes from the tasks linked to it — nothing is stored twice.
 */
export type MilestoneStatus = 'done' | 'active' | 'next' | 'planned' | 'waiting';
export interface RoadmapItem {
  milestone: Milestone;
  status: MilestoneStatus;
  total: number; done: number;
  /** 0–1 when tasks are linked, otherwise null. */
  pct: number | null;
  waitingOn?: string;
  overdue: boolean;
  dateLabel?: string;
}
export interface Roadmap { goal: string; phases: { name: string; items: RoadmapItem[] }[]; doneCount: number; total: number; overallPct: number; nextUp?: RoadmapItem }

export type Progress = Record<string, { total: number; done: number }>;

const fmt = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

export function buildRoadmap(project: Pick<Project, 'tagline' | 'milestones'>, progress: Progress = {}): Roadmap {
  const ms = project.milestones;
  const byId = new Map(ms.map((m) => [m.id, m]));
  const today = todayIso();
  let nextAssigned = false;

  const items: RoadmapItem[] = ms.map((m) => {
    const p = progress[m.id] ?? { total: 0, done: 0 };
    const dep = m.dependsOn ? byId.get(m.dependsOn) : undefined;
    const blocked = !!dep && !dep.done && !m.done;
    let status: MilestoneStatus = 'planned';
    if (m.done) status = 'done';
    else if (blocked) status = 'waiting';
    else if (p.done > 0 && p.done < p.total) status = 'active';
    else if (!nextAssigned) { status = 'next'; nextAssigned = true; }
    return {
      milestone: m, status, total: p.total, done: p.done, pct: p.total ? p.done / p.total : null,
      waitingOn: blocked ? dep!.title : undefined,
      overdue: !m.done && !!m.targetOn && m.targetOn < today,
      dateLabel: m.targetOn ? fmt(m.targetOn) : m.target || undefined,
    };
  });

  // Group by phase in order of first appearance; unnamed milestones stay together.
  const phases: Roadmap['phases'] = [];
  for (const it of items) {
    const name = it.milestone.phase ?? '';
    let g = phases.find((x) => x.name === name);
    if (!g) { g = { name, items: [] }; phases.push(g); }
    g.items.push(it);
  }

  const doneCount = items.filter((i) => i.status === 'done').length;
  // In-progress milestones count for part of their task progress (capped, so "almost done" never looks finished).
  const partial = items.reduce((n, i) => n + (i.status === 'done' ? 1 : i.pct !== null ? Math.min(0.9, i.pct) : 0), 0);
  return {
    goal: project.tagline, phases, doneCount, total: items.length,
    overallPct: items.length ? partial / items.length : 0,
    nextUp: items.find((i) => i.status === 'active') ?? items.find((i) => i.status === 'next'),
  };
}

export const roadmapKey = (projectId: string) => ['roadmap', projectId] as const;

/** Task counts per milestone (counts only — the tasks themselves stay private to the team). */
export function useRoadmapProgress(projectId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: roadmapKey(projectId ?? ''),
    enabled: !!projectId && enabled,
    staleTime: 30_000,
    retry: 0,
    queryFn: async (): Promise<Progress> => {
      const { data, error } = await supabase.rpc('roadmap_progress', { p_project: projectId });
      if (error) throw toError(error);
      return Object.fromEntries((data ?? []).map((r: { milestone_id: string; total: number; done: number }) => [r.milestone_id, { total: r.total, done: r.done }]));
    },
  });
}

export interface RoadmapEdit { id: string; phase: string; targetOn: string | null; dependsOn: string | null }
/** Owner only (enforced by the existing milestone policy). Saves just the roadmap fields, never titles or done state. */
export async function saveRoadmap(edits: RoadmapEdit[]): Promise<void> {
  for (const e of edits) {
    const { error } = await supabase.from('milestones').update({ phase: e.phase.trim(), target_on: e.targetOn, depends_on: e.dependsOn }).eq('id', e.id);
    if (error) throw toError(error);
  }
}
