import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSession } from '@/lib/auth';
import { toError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

/** Saved builders: private, named shortlists (SQL 061). Only their owner can ever see them. */
export interface BuilderList { id: string; name: string; people: { builderId: string; note: string; addedAt: string }[] }
const from = (t: string) => (supabase as unknown as { from: (t: string) => any }).from(t);
const ok = <T,>(r: { data: T; error: { message: string } | null }): T => { if (r.error) throw toError(r.error); return r.data; };
const key = ['builder-lists'];

export function useBuilderLists() {
  const { session } = useSession();
  return useQuery({
    queryKey: key, enabled: !!session, retry: 0,
    queryFn: async (): Promise<BuilderList[]> => {
      const lists = ok<any[]>(await from('builder_lists').select('id, name').order('created_at')) ?? [];
      if (!lists.length) return [];
      const items = ok<any[]>(await from('builder_list_items').select('list_id, builder_id, note, added_at').in('list_id', lists.map((l) => l.id)).order('added_at', { ascending: false })) ?? [];
      return lists.map((l) => ({ id: l.id, name: l.name, people: items.filter((i) => i.list_id === l.id).map((i) => ({ builderId: i.builder_id, note: i.note ?? '', addedAt: i.added_at })) }));
    },
  });
}
export function useListActions() {
  const qc = useQueryClient(); const refresh = () => qc.invalidateQueries({ queryKey: key });
  return {
    create: useMutation({ mutationFn: async (name: string) => (ok<any[]>(await from('builder_lists').insert({ name: name.trim() }).select('id')))[0].id as string, onSuccess: refresh }),
    add: useMutation({ mutationFn: async (v: { listId: string; builderId: string; note?: string }) => { ok(await from('builder_list_items').insert({ list_id: v.listId, builder_id: v.builderId, note: v.note ?? '' })); }, onSuccess: refresh }),
    remove: useMutation({ mutationFn: async (v: { listId: string; builderId: string }) => { ok(await from('builder_list_items').delete().eq('list_id', v.listId).eq('builder_id', v.builderId)); }, onSuccess: refresh }),
    delete: useMutation({ mutationFn: async (id: string) => { ok(await from('builder_lists').delete().eq('id', id)); }, onSuccess: refresh }),
  };
}
/** Which of my lists a builder is on. */
export const listsHolding = (lists: BuilderList[], builderId: string) => lists.filter((l) => l.people.some((p) => p.builderId === builderId));
