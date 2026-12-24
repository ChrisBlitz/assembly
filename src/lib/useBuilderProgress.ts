import { useQueries, useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useSession } from '@/lib/auth';
import { builderProgress, type Progress } from '@/lib/builderProgress';
import { toError } from '@/lib/errors';
import { toTask } from '@/lib/roadmapPlan';
import { fetchPulse, pulseKey } from '@/lib/sprint';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { useTrust } from '@/lib/trust';
import type { Task } from '@/types';

/** Gathers the real records "My progress" is summarised from: my projects, applications, tasks, contributions and review queue. */
export function useBuilderProgress(): { progress: Progress; isLoading: boolean } {
  const { session } = useSession();
  const uid = session?.user.id;
  const me = useStore((s) => s.me);
  const projects = useStore((s) => s.projects);
  const applications = useStore((s) => s.applications);
  const { contributions } = useTrust();
  const mine = useMemo(() => projects.filter((p) => p.ownerId === me.id || p.team.some((t) => t.userId === me.id)), [projects, me.id]);
  const active = useMemo(() => mine.filter((p) => !p.shippedAt && p.sprintStartedAt).slice(0, 8), [mine]);

  const tasksQ = useQuery({
    queryKey: ['my-tasks', uid], enabled: !!uid, staleTime: 30_000, retry: 0,
    queryFn: async (): Promise<Task[]> => {
      const { data, error } = await supabase.from('tasks').select('*').eq('assignee_id', uid).order('due_on', { ascending: true, nullsFirst: false }).limit(300);
      if (error) throw toError(error);
      return ((data ?? []) as any[]).map(toTask);
    },
  });
  const pulses = useQueries({ queries: active.map((p) => ({ queryKey: pulseKey(p.id), staleTime: 20_000, retry: 0, queryFn: () => fetchPulse(p.id) })) });

  const progress = (() => {
    const rows = pulses.map((q, i) => ({ p: active[i], rows: q.data ?? [] }));
    const pendingReviews = rows.reduce((n, r) => n + r.rows.filter((m) => m.userId !== me.id && m.canReview).reduce((k, m) => k + (m.pendingCount ?? 0), 0), 0);
    const checkinDue = rows.filter((r) => r.rows.some((m) => m.userId === me.id && !m.checkedInNow)).map((r) => r.p);
    return builderProgress({ meId: me.id, mySkills: me.skills, projects, applications, tasks: tasksQ.data ?? [], contributions, pendingReviews, checkinDue });
  })();

  return { progress, isLoading: tasksQ.isLoading };
}
