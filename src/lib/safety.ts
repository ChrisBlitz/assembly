import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';
import { useSession } from '@/lib/auth';
import { toError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

/**
 * Report and block. Blocking hides a person's projects, messages and suggestions from you; the database also stops
 * you messaging each other or applying to each other's projects. The other person is never told.
 */
export type ReportKind = 'user' | 'project' | 'message' | 'update';
export const REPORT_REASONS: { key: 'spam' | 'harassment' | 'inappropriate' | 'impersonation' | 'scam' | 'other'; label: string }[] = [
  { key: 'spam', label: 'Spam or ads' },
  { key: 'harassment', label: 'Harassment or hate' },
  { key: 'inappropriate', label: 'Inappropriate content' },
  { key: 'impersonation', label: 'Pretending to be someone' },
  { key: 'scam', label: 'Scam or fake project' },
  { key: 'other', label: 'Something else' },
];
export type ReportReason = (typeof REPORT_REASONS)[number]['key'];

export const blocksKey = ['blocks'] as const;

/** The people I have blocked. */
export function useBlocks() {
  const { session } = useSession();
  const q = useQuery({
    queryKey: blocksKey,
    enabled: !!session,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from('user_blocks').select('blocked_id, created_at').order('created_at', { ascending: false });
      if (error) throw toError(error);
      return (data ?? []).map((r: { blocked_id: string }) => r.blocked_id);
    },
  });
  const ids = q.data ?? [];
  const blocked = useMemo(() => new Set(ids), [ids]);
  const qc = useQueryClient();

  const block = useCallback(async (userId: string) => {
    qc.setQueryData<string[]>(blocksKey, (old) => (old?.includes(userId) ? old : [userId, ...(old ?? [])]));
    const { error } = await supabase.from('user_blocks').insert({ blocked_id: userId });
    if (error && error.code !== '23505') { qc.invalidateQueries({ queryKey: blocksKey }); throw toError(error); }
  }, [qc]);
  const unblock = useCallback(async (userId: string) => {
    qc.setQueryData<string[]>(blocksKey, (old) => (old ?? []).filter((x) => x !== userId));
    const { error } = await supabase.from('user_blocks').delete().eq('blocked_id', userId);
    if (error) { qc.invalidateQueries({ queryKey: blocksKey }); throw toError(error); }
  }, [qc]);

  return { ids, blocked, isBlocked: (id?: string) => !!id && blocked.has(id), block, unblock, isLoading: q.isLoading };
}

export async function reportContent(kind: ReportKind, targetId: string, reason: ReportReason, detail: string): Promise<void> {
  const { error } = await supabase.from('reports').insert({ kind, target_id: targetId, reason, detail: detail.trim().slice(0, 500) });
  if (error) {
    if (error.code === '23505') return;   // already reported: from the person's side that's the same as done
    throw toError(error);
  }
}
