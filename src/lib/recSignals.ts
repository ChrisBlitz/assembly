import { useQuery } from '@tanstack/react-query';
import { affinitySignal } from '@/lib/scoringConfig';
import { supabase } from '@/lib/supabase';

/**
 * Server-side matching signals (migrations 041–042):
 *  - which A/B variant this person is in ("control" = weighted score, "embedding" = the same score with the word-similarity
 *    signal replaced by pgvector similarity), decided by the server so it can be measured honestly;
 *  - pgvector similarity between their profile and every project (0–1), when embeddings exist.
 * Missing migrations or embeddings simply mean "control, no affinity": ranking falls back to the weighted score.
 */
export type RecVariant = 'control' | 'embedding';

export function useRecSignals(userId: string | undefined) {
  const q = useQuery({
    queryKey: ['rec-signals', userId],
    enabled: !!userId,
    staleTime: 10 * 60_000,
    retry: 0,
    queryFn: async () => {
      const [v, a] = await Promise.all([supabase.rpc('my_rec_variant'), supabase.rpc('my_project_affinity')]);
      const variant: RecVariant = v.data === 'embedding' ? 'embedding' : 'control';
      const affinity = new Map<string, number>();
      for (const r of (a.data ?? []) as { project_id: string; similarity: number }[]) affinity.set(r.project_id, affinitySignal(Number(r.similarity)));
      return { variant, affinity };
    },
  });
  const variant = q.data?.variant ?? 'control';
  // Only the embedding variant ranks with embeddings; control keeps the original score, so the two can be compared.
  return { variant, affinity: variant === 'embedding' && q.data?.affinity.size ? q.data.affinity : undefined };
}

// The similarity rescaling (floor, ceiling and why) lives in lib/scoringConfig.ts.
export { AFFINITY_CEIL, AFFINITY_FLOOR, affinitySignal } from '@/lib/scoringConfig';

/** For a project's owner: how close in meaning each non-member's profile is to the project (rescaled 0–1). */
export function useTeammateAffinity(projectId: string | undefined, enabled: boolean) {
  const q = useQuery({
    queryKey: ['teammate-affinity', projectId],
    enabled: !!projectId && enabled,
    staleTime: 10 * 60_000,
    retry: 0,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('teammate_affinity', { p_project: projectId, p_limit: 60 });
      if (error) throw error;
      return new Map((data as { user_id: string; similarity: number }[]).map((r) => [r.user_id, affinitySignal(Number(r.similarity))]));
    },
  });
  return q.data;
}

/** Ask the embedder to refresh a profile or project right after it changed (fire and forget). */
export function requestEmbedding(kind: 'profile' | 'project', id: string) {
  supabase.functions.invoke('embed', { body: { kind, id } }).catch(() => {});
}
