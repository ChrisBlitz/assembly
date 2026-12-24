import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSession } from '@/lib/auth';
import { toError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

/** Planned absences (yours, and your teammates') and the hours of the day you like to collaborate (migration 046). */
export type Absence = { id: string; userId: string; startsOn: string; endsOn: string; note: string };
const toAbsence = (r: any): Absence => ({ id: r.id, userId: r.user_id, startsOn: r.starts_on, endsOn: r.ends_on, note: r.note ?? '' });
export const absencesKey = ['planned-absences'] as const;

/** Absences that haven't ended yet: mine plus my teammates' (the database only shows me teammates', never strangers'). */
export function usePlannedAbsences() {
  const { session } = useSession();
  return useQuery({
    queryKey: absencesKey, enabled: !!session, staleTime: 60_000, retry: 0,
    queryFn: async (): Promise<Absence[]> => {
      const today = new Date().toISOString().slice(0, 10);
      const { data, error } = await supabase.from('planned_absences').select('*').gte('ends_on', today).order('starts_on', { ascending: true });
      if (error) throw toError(error);
      return ((data ?? []) as any[]).map(toAbsence);
    },
  });
}
export function useAbsenceActions() {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: absencesKey });
  return {
    add: async (userId: string, startsOn: string, endsOn: string, note: string) => {
      const { error } = await supabase.from('planned_absences').insert({ user_id: userId, starts_on: startsOn, ends_on: endsOn, note: note.trim() });
      if (error) throw toError(error); await refresh();
    },
    remove: async (id: string) => {
      const { error } = await supabase.from('planned_absences').delete().eq('id', id);
      if (error) throw toError(error); await refresh();
    },
  };
}
export const isoDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(new Date(`${s}T12:00:00`).getTime());
export const absenceLabel = (a: Absence) => {
  const f = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  return a.startsOn === a.endsOn ? f(a.startsOn) : `${f(a.startsOn)} – ${f(a.endsOn)}`;
};

export const collabKey = (uid: string) => ['collab-hours', uid] as const;
/** Preferred collaboration hours, in your own local time (e.g. 9 to 17). */
export function useCollabHours(userId: string | undefined) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: collabKey(userId ?? ''), enabled: !!userId, staleTime: 60_000, retry: 0,
    queryFn: async (): Promise<{ from: number | null; to: number | null }> => {
      const { data, error } = await supabase.from('profiles').select('collab_from, collab_to').eq('id', userId).maybeSingle();
      if (error) throw toError(error);
      return { from: data?.collab_from ?? null, to: data?.collab_to ?? null };
    },
  });
  const save = async (from: number | null, to: number | null) => {
    const { error } = await supabase.from('profiles').update({ collab_from: from, collab_to: to }).eq('id', userId!);
    if (error) throw toError(error);
    await qc.invalidateQueries({ queryKey: collabKey(userId!) });
  };
  return { ...q, hours: q.data ?? { from: null, to: null }, save };
}
