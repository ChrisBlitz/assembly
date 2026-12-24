import { useQuery } from '@tanstack/react-query';
import { useSession } from '@/lib/auth';
import { toError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

/** Badges are awarded by the database when a project ships; nothing in the app can create one. */
export type BadgeKind = 'builder_30';
export interface Badge { id: string; userId: string; projectId?: string; projectName: string; kind: BadgeKind; awardedAt: string }

export const BADGES: Record<BadgeKind, { label: string; short: string; hint: string }> = {
  builder_30: { label: 'Verified Builder', short: 'Verified Builder', hint: 'On the team for at least a week when the project shipped, with at least one completed contribution (with a link to the work) that a teammate acknowledged. Contributions are self-reported and reviewed by the team; Assembly does not check external work itself.' },
};

export const badgesKey = ['badges'] as const;
export function useBadges() {
  const { session } = useSession();
  const q = useQuery({
    queryKey: badgesKey, enabled: !!session, staleTime: 60_000,
    retry: 0,   // before migration 029 the table doesn't exist; no badges are shown
    queryFn: async (): Promise<Badge[]> => {
      const { data, error } = await supabase.from('badges').select('*').order('awarded_at', { ascending: false }).limit(500);
      if (error) throw toError(error);
      return ((data ?? []) as any[]).map((r) => ({ id: r.id, userId: r.user_id, projectId: r.project_id ?? undefined, projectName: r.project_name, kind: r.kind, awardedAt: r.awarded_at }));
    },
  });
  return { badges: q.data ?? [], isLoading: q.isLoading };
}
export const badgesOf = (userId: string, all: Badge[]) => all.filter((b) => b.userId === userId);
