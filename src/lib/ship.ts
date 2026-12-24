import { useQuery } from '@tanstack/react-query';
import { toError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import type { Project } from '@/types';

/**
 * Shipping: what a project needs, who will get the Verified 30-Day Builder badge, and how each person's work is described.
 * The database decides all of it; this only reads and explains.
 */
export interface ShipRow {
  userId: string; roleTitle: string; isOwner: boolean; checkins: number; missedStreak: number;
  summary: string; built: string[]; badgeEligible: boolean; completed: number; daysOnTeam: number;
  /** Completed contributions by review state (migration 033). Only acknowledged ones count. */
  acknowledged?: number; pending?: number; disputed?: number;
}
export const shipPreviewKey = (projectId: string) => ['ship-preview', projectId] as const;
export function useShipPreview(projectId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: shipPreviewKey(projectId ?? ''), enabled: !!projectId && enabled, staleTime: 10_000, retry: 0,   // before migration 029 the function doesn't exist
    queryFn: async (): Promise<ShipRow[]> => {
      const { data, error } = await supabase.rpc('ship_preview', { p_project: projectId });
      if (error) throw toError(error);
      return ((data ?? []) as any[]).map((r) => ({ userId: r.user_id, roleTitle: r.role_title ?? '', isOwner: !!r.is_owner, checkins: r.checkins ?? 0, missedStreak: r.missed_streak ?? 0, summary: r.summary ?? '', built: r.built ?? [], badgeEligible: !!r.badge_eligible, completed: r.completed ?? 0, daysOnTeam: r.days_on_team ?? 0, acknowledged: r.acknowledged ?? undefined, pending: r.pending ?? undefined, disputed: r.disputed ?? undefined }));
    },
  });
}

export interface ShipCheck { key: 'live' | 'repo'; label: string; ok: boolean }
/** Shipping needs something people can open: a live link or a code repository. Neither is required on its own. */
export function shipChecks(p: Pick<Project, 'sprintStartedAt' | 'demoUrl' | 'githubUrl'>, liveDraft?: string): ShipCheck[] {
  const live = !!(liveDraft ?? p.demoUrl)?.trim(), repo = !!p.githubUrl?.trim();
  return [{ key: 'live', label: 'A live link or a code repository', ok: live || repo }];
}
export const canShip = (p: Parameters<typeof shipChecks>[0], liveDraft?: string) => shipChecks(p, liveDraft).every((c) => c.ok);

/** The line shown beside someone's name on the showcase: their own words first, then what they finished, then their role. */
export function rosterLine(r: { summary?: string; built?: string[]; role?: string }): { text: string; source: 'own' | 'checklist' | 'role' } {
  const own = (r.summary ?? '').trim();
  if (own) return { text: own, source: 'own' };
  const built = (r.built ?? []).filter(Boolean);
  if (built.length) return { text: `Delivered ${built.length > 2 ? `${built.slice(0, 2).join(', ')} and ${built.length - 2} more` : built.join(' and ')}`, source: 'checklist' };
  return { text: r.role ?? '', source: 'role' };
}

/** Why someone will not get the badge, in plain words; null when they will. */
export function badgeReason(r: Pick<ShipRow, 'badgeEligible' | 'checkins' | 'missedStreak'> & Partial<Pick<ShipRow, 'completed' | 'daysOnTeam' | 'acknowledged' | 'pending' | 'disputed'>>, sprintTooShort: boolean): string | null {
  if (r.badgeEligible) return null;
  // The badge is verified work: at least one completed contribution, with proof, that a teammate acknowledged.
  if (r.checkins === 0 || r.completed === 0) return 'No completed contribution yet';
  if (!r.acknowledged) return r.pending ? 'Waiting for a teammate to acknowledge' : 'No acknowledged contribution';
  if (r.daysOnTeam !== undefined && r.daysOnTeam < 7) return 'On the team under a week';
  return 'Not eligible';
}
export const sprintRanUnderAWeek = (p: Pick<Project, 'sprintStartedAt'>, now: number = Date.now()) => !p.sprintStartedAt || now - new Date(p.sprintStartedAt).getTime() < 7 * 86_400_000;
