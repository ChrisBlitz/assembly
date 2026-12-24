import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSession } from '@/lib/auth';
import { toError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

/**
 * The owner's moderation tools. Everything here goes through database functions that refuse anyone who is not in the `admins`
 * table (migration 031 and 048), so hiding the page from other people is a convenience, not the protection.
 */
export type ReportStatus = 'open' | 'reviewed' | 'actioned' | 'dismissed';
export interface AdminReport { id: string; kind: 'user' | 'project' | string; targetId: string; targetName: string | null; reason: string; detail: string | null; status: ReportStatus; reporterId: string | null; createdAt: string; resolutionNote: string | null }
export interface AdminError { message: string; route: string | null; release: string | null; occurrences: number; people: number; lastSeen: string; sampleStack: string | null }

export function useIsAdmin() {
  const { session } = useSession();
  const q = useQuery({
    queryKey: ['admin', 'is', session?.user?.id ?? null], enabled: !!session, staleTime: 5 * 60_000, retry: 0,
    queryFn: async () => { const { data, error } = await supabase.rpc('is_admin'); if (error) throw toError(error); return data === true; },
  });
  return { isAdmin: q.data === true, isLoading: q.isLoading };
}

export function useAdminReports(status: 'open' | 'closed', enabled = true) {
  return useQuery({
    queryKey: ['admin', 'reports', status], enabled, retry: 0,
    queryFn: async (): Promise<AdminReport[]> => {
      const { data, error } = await supabase.rpc('admin_list_reports', { p_status: status === 'open' ? 'open' : null });
      if (error) throw toError(error);
      const rows = ((data ?? []) as any[]).map((r): AdminReport => ({ id: r.id, kind: r.kind, targetId: r.target_id, targetName: r.target_name, reason: r.reason, detail: r.detail, status: r.status, reporterId: r.reporter_id, createdAt: r.created_at, resolutionNote: r.resolution_note }));
      return status === 'open' ? rows : rows.filter((r) => r.status !== 'open').reverse();
    },
  });
}

export function useResolveReport() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, status, note }: { id: string; status: Exclude<ReportStatus, 'open'>; note: string }) => {
      const { error } = await supabase.rpc('admin_resolve_report', { p_report: id, p_status: status, p_note: note.trim() || null });
      if (error) throw toError(error);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'reports'] }),
  });
}

export function useAdminErrors(days: number, enabled = true) {
  return useQuery({
    queryKey: ['admin', 'errors', days], enabled, retry: 0,
    queryFn: async (): Promise<AdminError[]> => {
      const { data, error } = await supabase.rpc('admin_list_client_errors', { p_days: days });
      if (error) throw toError(error);
      return ((data ?? []) as any[]).map((r) => ({ message: r.message, route: r.route, release: r.release, occurrences: Number(r.occurrences), people: Number(r.people), lastSeen: r.last_seen, sampleStack: r.sample_stack }));
    },
  });
}
