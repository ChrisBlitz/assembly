import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSession } from '@/lib/auth';
import { toError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

/** Which kinds of PUSH are switched off (migration 046). The in-app Inbox always shows everything. */
export const PUSH_GROUPS = [
  { key: 'messages', label: 'Messages', hint: 'Direct messages' },
  { key: 'applications', label: 'Applications', hint: 'New applications and decisions' },
  { key: 'team', label: 'Team activity', hint: 'Mentions, replies, tasks and reviews' },
  { key: 'sprints', label: 'Sprint reminders', hint: 'Check-ins and sprint endings' },
  { key: 'updates', label: 'Project updates', hint: 'Updates, milestones and launches' },
] as const;
export type PushGroup = (typeof PUSH_GROUPS)[number]['key'];
export const prefsKey = (uid: string) => ['notification-prefs', uid] as const;

export function useNotifPrefs() {
  const { session } = useSession();
  const uid = session?.user.id;
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: prefsKey(uid ?? ''), enabled: !!uid, staleTime: 60_000, retry: 0,
    queryFn: async (): Promise<PushGroup[]> => {
      const { data, error } = await supabase.from('notification_prefs').select('mute_push').eq('user_id', uid).maybeSingle();
      if (error) throw toError(error);
      return ((data?.mute_push ?? []) as PushGroup[]);
    },
  });
  const muted = q.data ?? [];
  const setMuted = async (group: PushGroup, mute: boolean) => {
    const next = mute ? [...new Set([...muted, group])] : muted.filter((g) => g !== group);
    qc.setQueryData(prefsKey(uid!), next); // optimistic
    const { error } = await supabase.from('notification_prefs').upsert({ user_id: uid, mute_push: next, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
    if (error) { await qc.invalidateQueries({ queryKey: prefsKey(uid!) }); throw toError(error); }
  };
  return { muted, isLoading: q.isLoading, error: (q.error ?? null) as Error | null, setMuted };
}

/** Email about things that need you (SQL 062). Off until you switch it on. `available` is false until the database has the column. */
export function useEmailPref() {
  const { session } = useSession();
  const uid = session?.user.id;
  const qc = useQueryClient();
  const key = ['notification-email', uid ?? ''] as const;
  const q = useQuery({
    queryKey: key, enabled: !!uid, staleTime: 60_000, retry: 0,
    queryFn: async (): Promise<boolean> => {
      const { data, error } = await (supabase as unknown as { from: (t: string) => any }).from('notification_prefs').select('email_on').eq('user_id', uid).maybeSingle();
      if (error) throw toError(error);
      return data?.email_on === true;
    },
  });
  const set = async (on: boolean) => {
    qc.setQueryData(key, on);
    const { error } = await (supabase as unknown as { from: (t: string) => any }).from('notification_prefs').upsert({ user_id: uid, email_on: on, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
    if (error) { await qc.invalidateQueries({ queryKey: key }); throw toError(error); }
  };
  return { on: q.data === true, available: !q.error && !q.isLoading, set };
}
