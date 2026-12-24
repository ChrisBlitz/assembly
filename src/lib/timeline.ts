import { useQuery } from '@tanstack/react-query';
import { toError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

/** What happened on a project, written by the database as it happens (migration 037). */
export type TimelineKind = 'created' | 'recruiting_opened' | 'recruiting_closed' | 'member_joined' | 'sprint_started' | 'sprint_completed' | 'milestone_done' | 'update_posted' | 'shipped';
export interface TimelineEvent { id: string; projectId: string; kind: TimelineKind; actorId?: string; detail?: string; createdAt: string }

export const timelineKey = (projectIds: string[]) => ['timeline', ...[...projectIds].sort()] as const;

/** One project's timeline (newest first), or the latest events across several projects (for Home). */
export function useTimeline(projectIds: string[], limit = 60) {
  return useQuery({
    queryKey: [...timelineKey(projectIds), limit],
    enabled: projectIds.length > 0, staleTime: 30_000, retry: 0,   // before migration 037 the table doesn't exist: show nothing
    queryFn: async (): Promise<TimelineEvent[]> => {
      const { data, error } = await supabase.from('project_events').select('id, project_id, kind, actor_id, detail, created_at').in('project_id', projectIds).order('created_at', { ascending: false }).limit(limit);
      if (error) throw toError(error);
      return ((data ?? []) as any[]).map((r) => ({ id: r.id, projectId: r.project_id, kind: r.kind, actorId: r.actor_id ?? undefined, detail: r.detail ?? undefined, createdAt: r.created_at }));
    },
  });
}

/** One sentence per event: "Maya joined as Frontend", "Sprint 2 started", "Milestone done: Auth & profiles". */
export function describeEvent(e: Pick<TimelineEvent, 'kind' | 'detail'>, actorName?: string): string {
  const who = actorName ?? 'Someone';
  switch (e.kind) {
    case 'created': return `${who} started the project`;
    case 'recruiting_opened': return 'Recruitment opened';
    case 'recruiting_closed': return 'Recruitment closed';
    case 'member_joined': return e.detail ? `${who} joined as ${e.detail}` : `${who} joined the team`;
    case 'sprint_started': return `${e.detail ?? 'A sprint'} started`;
    case 'sprint_completed': { const [n, ...rest] = (e.detail ?? '').split(': '); return rest.length ? `${n} completed: ${rest.join(': ')}` : `${e.detail || 'A sprint'} completed`; }
    case 'milestone_done': return e.detail ? `Milestone done: ${e.detail}` : 'A milestone was completed';
    case 'update_posted': return e.detail ? `${who} posted “${e.detail}”` : `${who} posted an update`;
    case 'shipped': return e.detail ? `Shipped: ${e.detail}` : 'Shipped 🚀';
  }
}

/** Events that show real progress (used to highlight them). */
export const isMilestoneEvent = (k: TimelineKind) => k === 'sprint_completed' || k === 'milestone_done' || k === 'shipped';
