import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';

/**
 * Project search in Postgres (migration 043): weighted full-text with prefixes, accent-insensitive, typo-tolerant
 * (pg_trgm), filtered and ranked on the server. Returns ids in rank order, or null while unavailable — the caller then
 * falls back to the on-device search so the box never goes dead offline or before the migration is run.
 */
export function useServerSearch(query: string, opts: { categories?: string[]; remote?: boolean | null } = {}) {
  const q = query.trim();
  const cats = opts.categories?.length ? [...opts.categories].sort() : null;
  const res = useQuery({
    queryKey: ['search', q.toLowerCase(), cats, opts.remote ?? null],
    enabled: q.length > 0,
    staleTime: 30_000,
    retry: 0,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('search_projects', { q, p_categories: cats, p_remote: opts.remote ?? null, p_open_only: false, p_limit: 100, p_offset: 0 });
      if (error) throw error;
      return (data as { project_id: string; rank: number }[]).map((r) => r.project_id);
    },
  });
  return { ids: res.isError ? null : res.data ?? null, loading: res.isFetching };
}
