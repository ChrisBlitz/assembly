import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import { useSession } from '@/lib/auth';
import { toError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

const key = ['saved'] as const;

/** Bookmarked projects. Optimistic toggle; the server is the source of truth. */
export function useSaved() {
  const { session } = useSession();
  const uid = session?.user.id;
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: key,
    enabled: !!uid,
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase.from('saved_projects').select('project_id, created_at').order('created_at', { ascending: false });
      if (error) throw toError(error);
      return (data ?? []).map((r: any) => r.project_id as string);
    },
  });
  const ids = q.data ?? [];

  const toggle = useCallback(async (projectId: string) => {
    if (!uid) return;
    const has = (qc.getQueryData<string[]>(key) ?? []).includes(projectId);
    qc.setQueryData<string[]>(key, (old) => (has ? (old ?? []).filter((x) => x !== projectId) : [projectId, ...(old ?? [])]));
    const res = has
      ? await supabase.from('saved_projects').delete().eq('project_id', projectId).eq('user_id', uid)
      : await supabase.from('saved_projects').insert({ user_id: uid, project_id: projectId });
    if (res.error) { qc.invalidateQueries({ queryKey: key }); throw toError(res.error); }
  }, [uid, qc]);

  return { ids, saved: new Set(ids), toggle, isLoading: q.isLoading };
}

// ─────────── Recently viewed (this device) ───────────
const recentKey = (uid: string) => `engineered.recent.${uid}`;

export async function addRecent(uid: string, projectId: string) {
  try {
    const raw = await AsyncStorage.getItem(recentKey(uid));
    const list: string[] = raw ? JSON.parse(raw) : [];
    await AsyncStorage.setItem(recentKey(uid), JSON.stringify([projectId, ...list.filter((x) => x !== projectId)].slice(0, 15)));
  } catch { /* non-critical */ }
}

export function useRecent(uid: string) {
  const [ids, setIds] = useState<string[]>([]);
  const reload = useCallback(() => {
    AsyncStorage.getItem(recentKey(uid)).then((raw) => setIds(raw ? JSON.parse(raw) : [])).catch(() => {});
  }, [uid]);
  useEffect(reload, [reload]);
  return { ids, reload };
}
