import type { Project } from '@/types';
import { colors } from '@/theme';

export type MomentumLevel = 'hot' | 'steady' | 'quiet';

export interface Momentum {
  level: MomentumLevel;
  label: string;
  color: string;
  updates30: number;
  shipped: number;
  totalMilestones: number;
}

const DAY = 24 * 3600_000;

/**
 * When did this project last make real progress?
 * Real progress = a posted update, a finished task or a reached milestone. Editing the project, toggling recruiting
 * or answering applications are not progress, so none of them can make a stalled project look alive.
 * (Before migration 018 there is no such timestamp, so we fall back to the old overall-activity time.)
 */
export function lastProgress(p: Project): string | null {
  if (p.lastProgressAt === undefined) return p.lastActivityAt;
  const latestUpdate = p.updates.reduce<string | null>((m, u) => (!m || u.createdAt > m ? u.createdAt : m), null);
  const a = p.lastProgressAt, b = latestUpdate;
  return a && b ? (a > b ? a : b) : a ?? b;
}

/** A simple, explainable "is this project alive?" signal. */
export function momentum(p: Project): Momentum {
  const since = (iso: string) => (Date.now() - new Date(iso).getTime()) / DAY;
  const at = lastProgress(p);
  const days = at ? since(at) : Infinity;
  const fresh = since(p.createdAt) <= 14 && !at; // brand new, nothing posted yet — not "active", just new
  const updates30 = p.updates.filter((u) => since(u.createdAt) <= 30).length;
  const shipped = p.milestones.filter((m) => m.done).length;

  const [level, label, color] =
    p.lifecycle === 'dormant' ? (['quiet', 'Dormant', colors.faint] as const)
    : days <= 3 ? (['hot', 'Very active', colors.live] as const)
    : days <= 14 ? (['steady', 'Active', colors.live] as const)
    : fresh ? (['steady', 'Just started', colors.live] as const)
    : (['quiet', 'Quiet lately', colors.faint] as const);

  return { level, label, color, updates30, shipped, totalMilestones: p.milestones.length };
}

/** "Active 3h ago" / "Quiet · 3w" — a single phrase for cards. */
export function activityLabel(p: Project): { text: string; color: string; level: MomentumLevel } {
  const m = momentum(p);
  const at = lastProgress(p);
  if (!at) return { text: m.label === 'Just started' ? 'Just started' : 'No updates yet', color: m.color, level: m.level };
  const mins = Math.max(1, Math.round((Date.now() - new Date(at).getTime()) / 60000));
  const ago = mins < 60 ? `${mins}m` : mins < 1440 ? `${Math.round(mins / 60)}h` : mins < 20160 ? `${Math.round(mins / 1440)}d` : `${Math.round(mins / 10080)}w`;
  if (p.lifecycle === 'dormant') return { text: `Dormant · ${ago}`, color: m.color, level: m.level };
  if (m.level === 'quiet') return { text: `Quiet · ${ago}`, color: m.color, level: m.level };
  return { text: mins < 1440 ? 'Active today' : `Active ${ago} ago`, color: m.color, level: m.level };
}
