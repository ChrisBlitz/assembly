import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSession } from '@/lib/auth';
import { toError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import type { Contribution, ContributionConfirmation, OwnershipClaim, Vouch } from '@/types';
import type { ClaimRow, ConfirmationRow, ContributionRow, VouchRow } from '@/types/database';

export const trustKeys = {
  contributions: ['contributions'] as const,
  vouches: ['vouches'] as const,
  claims: ['claims'] as const,
  confirmations: ['confirmations'] as const,
};

const toContribution = (r: ContributionRow): Contribution => ({
  id: r.id, userId: r.user_id, projectId: r.project_id ?? undefined, projectName: r.project_name, roleTitle: r.role_title,
  joinedAt: r.joined_at, leftAt: r.left_at ?? undefined, endedReason: r.ended_reason ?? undefined,
  updatesCount: r.updates_count, shipped: r.shipped, sprintsCompleted: r.sprints_completed ?? 0,
  tasksDone: r.tasks_done ?? 0, checkinsCount: r.checkins_count ?? 0, summary: r.summary ?? '',
});
const toConfirmation = (r: ConfirmationRow): ContributionConfirmation => ({ id: r.id, contributionId: r.contribution_id, confirmerId: r.confirmer_id, createdAt: r.created_at });
const toVouch = (r: VouchRow): Vouch => ({
  id: r.id, projectId: r.project_id ?? undefined, projectName: r.project_name, voucherId: r.voucher_id,
  voucheeId: r.vouchee_id, skills: r.skills, comment: r.comment, createdAt: r.created_at,
});
const toClaim = (r: ClaimRow): OwnershipClaim => ({
  id: r.id, projectId: r.project_id, claimantId: r.claimant_id, status: r.status, createdAt: r.created_at,
});

async function load<T, R>(table: string, map: (r: R) => T, order = 'created_at'): Promise<T[]> {
  const { data, error } = await supabase.from(table).select('*').order(order, { ascending: false }).limit(500);
  if (error) throw toError(error);
  return (data as R[]).map(map);
}

/**
 * Verified (system-written) data: contribution credits, vouches, ownership requests.
 * Loaded separately from the main store so a slow query never blocks the app.
 */
export function useTrust() {
  const { session } = useSession();
  const enabled = !!session;
  const c = useQuery({ queryKey: trustKeys.contributions, queryFn: () => load<Contribution, ContributionRow>('contributions', toContribution, 'joined_at'), enabled, staleTime: 30_000 });
  const v = useQuery({ queryKey: trustKeys.vouches, queryFn: () => load<Vouch, VouchRow>('vouches', toVouch), enabled, staleTime: 30_000 });
  const f = useQuery({ queryKey: trustKeys.confirmations, queryFn: () => load<ContributionConfirmation, ConfirmationRow>('contribution_confirmations', toConfirmation), enabled, staleTime: 30_000 });
  const o = useQuery({ queryKey: trustKeys.claims, queryFn: () => load<OwnershipClaim, ClaimRow>('ownership_claims', toClaim), enabled, staleTime: 30_000 });
  return {
    contributions: c.data ?? [],
    vouches: v.data ?? [],
    claims: o.data ?? [],
    confirmations: f.data ?? [],
    isLoading: c.isLoading || v.isLoading,
  };
}

export function useInvalidateTrust() {
  const qc = useQueryClient();
  return () => Promise.all(Object.values(trustKeys).map((k) => qc.invalidateQueries({ queryKey: k })));
}

// ═══════════════════════════ Credibility ═══════════════════════════
//
// What each kind of information is worth:
//   verified   → recorded by the system from real activity (updates posted, tasks finished, who was on the team)
//   confirmed  → the lead, or at least two teammates, said the work happened
//   self       → written by the person (their summary, past projects). Always labelled as such.

export type CreditLevel = 'founder' | 'confirmed' | 'evidenced' | 'listed';

export interface Credit {
  level: CreditLevel;
  /** Whether this contribution may count in someone's stats (shipped total etc). "Listed" never does. */
  counts: boolean;
  confirmations: number;
  ownerConfirmed: boolean;
  /** Personal evidence only: updates + finished tasks. Sprints credit the whole team, so they are not evidence. */
  evidence: number;
  label: string;
  hint: string;
}

const DAY = 86_400_000;

/**
 * How much weight a contribution deserves. Simply being on a team is "listed" and never counts.
 *  - founder:   they started the project.
 *  - confirmed: the lead or 2+ teammates confirmed it (and there is recorded work).
 *  - evidenced: 3+ recorded actions across at least a week.
 */
export function creditFor(c: Contribution, confirmations: ContributionConfirmation[], ownerId: string | undefined): Credit {
  const mine = confirmations.filter((x) => x.contributionId === c.id);
  const ownerConfirmed = !!ownerId && mine.some((x) => x.confirmerId === ownerId);
  const evidence = c.updatesCount + c.tasksDone + c.checkinsCount;
  const days = ((c.leftAt ? new Date(c.leftAt).getTime() : Date.now()) - new Date(c.joinedAt).getTime()) / DAY;
  const base = { confirmations: mine.length, ownerConfirmed, evidence };
  if (ownerId && c.userId === ownerId) return { ...base, level: 'founder', counts: true, label: 'Founder', hint: 'Started this project' };
  if (evidence > 0 && (ownerConfirmed || mine.length >= 2)) return { ...base, level: 'confirmed', counts: true, label: 'Confirmed', hint: ownerConfirmed ? 'Confirmed by the project lead' : `Confirmed by ${mine.length} teammates` };
  if (evidence >= 3 && days >= 7) return { ...base, level: 'evidenced', counts: true, label: 'Active contributor', hint: `${evidence} recorded actions` };
  return { ...base, level: 'listed', counts: false, label: 'On the team', hint: 'Not enough recorded work yet' };
}
