import type { Project } from '@/types';
import { colors } from '@/theme';

import { pick } from '@/theme/scheme';
/**
 * Project health from real progress, never from logins: finished tasks, reached milestones and posted updates move
 * `lastProgressAt` (see migration 018); overdue milestones and a sprint left running past its end are warning signs.
 */
export type Health = 'active' | 'at_risk' | 'inactive' | 'completed';
export interface HealthInfo { status: Health; label: string; reason: string; color: string }

const DAY = 86_400_000;
export const AT_RISK_DAYS = 14;
export const INACTIVE_DAYS = 30;
export const HEALTH_META: Record<Health, { label: string; color: string }> = {
  active: { label: 'Active', color: colors.live },
  at_risk: { label: 'At risk', color: colors.idea },
  inactive: { label: 'Inactive', color: pick('#5F5B54', '#A9A59C') },   // display colour only (≥4.5:1 on the background)
  completed: { label: 'Completed', color: colors.ink },
};

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const ago = (days: number) => (days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`);

type HealthInput = Pick<Project, 'shippedAt' | 'lifecycle' | 'createdAt' | 'milestones' | 'updates' | 'sprintStartedAt' | 'sprintEndsOn'> & { lastProgressAt?: string | null };

/** The last time something real happened: progress recorded by the database, or the newest update; otherwise when it was created. */
export function lastProgress(p: HealthInput): string {
  const newestUpdate = p.updates.reduce<string | undefined>((m, u) => (!m || u.createdAt > m ? u.createdAt : m), undefined);
  return [p.lastProgressAt ?? undefined, newestUpdate, p.createdAt].filter(Boolean).sort().at(-1)!;
}

export function projectHealth(p: HealthInput, now: number = Date.now()): HealthInfo {
  const make = (status: Health, reason: string): HealthInfo => ({ status, reason, ...HEALTH_META[status] });
  if (p.shippedAt) return make('completed', 'Shipped');

  const since = Math.floor((now - new Date(lastProgress(p)).getTime()) / DAY);
  const age = Math.floor((now - new Date(p.createdAt).getTime()) / DAY);
  if (p.lifecycle === 'dormant') return make('inactive', 'Paused by the team');
  if (since > INACTIVE_DAYS) return make('inactive', `No progress for ${since} days`);

  const today = iso(new Date(now));
  const overdue = p.milestones.filter((m) => !m.done && !!m.targetOn && m.targetOn < today).length;
  if (overdue > 0) return make('at_risk', `${overdue} milestone${overdue === 1 ? '' : 's'} overdue`);
  if (p.sprintStartedAt && p.sprintEndsOn) {
    const late = Math.floor((now - new Date(`${p.sprintEndsOn}T23:59:59`).getTime()) / DAY);
    if (late >= 3) return make('at_risk', `Sprint ended ${late} days ago`);
  }
  if (since > AT_RISK_DAYS && age > AT_RISK_DAYS) return make('at_risk', `No progress for ${since} days`);

  return make('active', age <= 7 && since === age ? 'Just started' : `Progress ${ago(since)}`);
}
