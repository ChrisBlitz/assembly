import type { Milestone } from '@/types';

export interface TimelineBar { id: string; title: string; start: number; end: number; state: 'done' | 'current' | 'late' | 'planned'; leftPct: number; widthPct: number }
export interface Timeline { weeks: number; nowPct: number | null; bars: TimelineBar[]; shipped: boolean }

/**
 * One line per milestone across the weeks of the plan: planned (grey), current, done, or running late. Pure, so it is easy to test.
 * `currentWeek` is the roadmap week we are in now (null before the sprint starts).
 */
export function buildTimeline(milestones: Pick<Milestone, 'id' | 'title' | 'done' | 'startWeek' | 'endWeek' | 'position'>[], currentWeek: number | null, totalWeeks?: number, shipped = false): Timeline {
  const ms = [...milestones].filter((m) => m.startWeek && m.endWeek).sort((a, b) => (a.startWeek! - b.startWeek!) || ((a.position ?? 0) - (b.position ?? 0)));
  const weeks = Math.max(totalWeeks ?? 0, ...ms.map((m) => m.endWeek!), 1);
  const firstOpen = ms.find((m) => !m.done)?.id;
  const bars = ms.map((m) => {
    const start = Math.max(1, m.startWeek!), end = Math.max(start, m.endWeek!);
    const late = !m.done && currentWeek !== null && end < currentWeek;
    const state: TimelineBar['state'] = m.done ? 'done' : late ? 'late' : m.id === firstOpen && currentWeek !== null ? 'current' : 'planned';
    return { id: m.id, title: m.title, start, end, state, leftPct: ((start - 1) / weeks) * 100, widthPct: ((end - start + 1) / weeks) * 100 };
  });
  const nowPct = currentWeek === null ? null : Math.min(100, Math.max(0, ((Math.min(currentWeek, weeks) - 0.5) / weeks) * 100));
  return { weeks, nowPct, bars, shipped };
}
