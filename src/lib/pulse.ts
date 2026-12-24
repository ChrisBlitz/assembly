import { useQuery } from '@tanstack/react-query';
import { toError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

/** Project-level health counts for people who aren't on the team yet. Counts only — never names, titles or per-person data. */
export interface Pulse { tasksDone30: number; tasksOpen: number; overdue: number; blocked: number; lastTaskDoneAt: string | null; members: number; activeMembers: number }

export function useProjectPulse(projectId: string | undefined) {
  return useQuery({
    queryKey: ['pulse', projectId],
    enabled: !!projectId,
    staleTime: 60_000,
    retry: 0, // before migration 018 the function doesn't exist; the card then shows what it can without it
    queryFn: async (): Promise<Pulse> => {
      const { data, error } = await supabase.rpc('project_pulse', { p_project: projectId });
      if (error) throw toError(error);
      const r = (Array.isArray(data) ? data[0] : data) as Record<string, any>;
      return { tasksDone30: r.tasks_done_30d, tasksOpen: r.tasks_open, overdue: r.tasks_overdue, blocked: r.tasks_blocked, lastTaskDoneAt: r.last_task_done_at, members: r.members_total, activeMembers: r.members_active_14d };
    },
  });
}
