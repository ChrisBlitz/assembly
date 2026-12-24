import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { toError } from '@/lib/errors';
import { useLiveChanges } from '@/lib/realtime';
import { supabase } from '@/lib/supabase';

/** Sprint retrospectives (migration 046): each member's answers to five questions, plus shared action items for the next sprint. */
export const RETRO_QUESTIONS = [
  { key: 'wentWell', label: 'What went well?', col: 'went_well' },
  { key: 'wentBadly', label: 'What didn’t go well?', col: 'went_badly' },
  { key: 'learned', label: 'What did we learn?', col: 'learned' },
  { key: 'change', label: 'What should change?', col: 'change' },
  { key: 'nextPriority', label: 'What should we prioritise next?', col: 'next_priority' },
] as const;
export type RetroKey = (typeof RETRO_QUESTIONS)[number]['key'];
export type Retro = { id: string; projectId: string; sprint: number; authorId: string; answers: Record<RetroKey, string>; updatedAt: string };
export type RetroAction = { id: string; projectId: string; sprint: number; body: string; ownerId?: string; done: boolean; createdBy: string; createdAt: string };

const toRetro = (r: any): Retro => ({ id: r.id, projectId: r.project_id, sprint: r.sprint_number, authorId: r.author_id, updatedAt: r.updated_at,
  answers: { wentWell: r.went_well, wentBadly: r.went_badly, learned: r.learned, change: r.change, nextPriority: r.next_priority } });
const toAction = (r: any): RetroAction => ({ id: r.id, projectId: r.project_id, sprint: r.sprint_number, body: r.body, ownerId: r.owner_id ?? undefined, done: r.done, createdBy: r.created_by, createdAt: r.created_at });

export const retroKey = (projectId: string) => ['retros', projectId] as const;
export const retroActionKey = (projectId: string) => ['retro-actions', projectId] as const;

export function useRetros(projectId: string | undefined, enabled = true) {
  const qc = useQueryClient();
  const on = !!projectId && enabled;
  const retros = useQuery({
    queryKey: retroKey(projectId ?? ''), enabled: on, staleTime: 15_000, retry: 0,   // before migration 046 the table doesn't exist: nothing is shown
    queryFn: async (): Promise<Retro[]> => {
      const { data, error } = await supabase.from('sprint_retros').select('*').eq('project_id', projectId).order('sprint_number', { ascending: false });
      if (error) throw toError(error);
      return ((data ?? []) as any[]).map(toRetro);
    },
  });
  const actions = useQuery({
    queryKey: retroActionKey(projectId ?? ''), enabled: on, staleTime: 15_000, retry: 0,
    queryFn: async (): Promise<RetroAction[]> => {
      const { data, error } = await supabase.from('retro_actions').select('*').eq('project_id', projectId).order('created_at', { ascending: true });
      if (error) throw toError(error);
      return ((data ?? []) as any[]).map(toAction);
    },
  });
  const refresh = useCallback(() => { if (projectId) { void qc.invalidateQueries({ queryKey: retroKey(projectId) }); void qc.invalidateQueries({ queryKey: retroActionKey(projectId) }); } }, [qc, projectId]);
  // Teammates' reflections and actions arrive live (the tables are in the realtime publication).
  useLiveChanges(on ? `retro:${projectId}` : null, [{ table: 'sprint_retros', filter: `project_id=eq.${projectId}` }, { table: 'retro_actions', filter: `project_id=eq.${projectId}` }], refresh, refresh);
  return { retros: retros.data ?? [], actions: actions.data ?? [], isLoading: retros.isLoading, error: (retros.error ?? null) as Error | null, refresh };
}

/** Save (create or replace) my reflection for a sprint. The database decides whether I may. */
export async function saveRetro(projectId: string, sprint: number, authorId: string, answers: Record<RetroKey, string>) {
  const row: Record<string, unknown> = { project_id: projectId, sprint_number: sprint, author_id: authorId };
  for (const q of RETRO_QUESTIONS) row[q.col] = answers[q.key].trim();
  const { error } = await supabase.from('sprint_retros').upsert(row, { onConflict: 'project_id,sprint_number,author_id' });
  if (error) throw toError(error);
}
export async function addRetroAction(projectId: string, sprint: number, body: string, ownerId: string | undefined, createdBy: string) {
  const { error } = await supabase.from('retro_actions').insert({ project_id: projectId, sprint_number: sprint, body: body.trim(), owner_id: ownerId ?? null, created_by: createdBy });
  if (error) throw toError(error);
}
export async function setRetroActionDone(id: string, done: boolean) {
  const { error } = await supabase.from('retro_actions').update({ done }).eq('id', id);
  if (error) throw toError(error);
}
export async function removeRetroAction(id: string) {
  const { error } = await supabase.from('retro_actions').delete().eq('id', id);
  if (error) throw toError(error);
}
