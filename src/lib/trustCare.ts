import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSession } from '@/lib/auth';
import { toError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

/** Calls to the "trust and care" database functions (SQL 061). Each one checks who you are on the server; nothing here is the protection. */
export async function rpc<T = unknown>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await (supabase as unknown as { rpc: (f: string, a?: object) => Promise<{ data: unknown; error: unknown }> }).rpc(fn, args);
  if (error) throw toError(error as { message: string });
  return data as T;
}

// ───────── Moderation ─────────
export type ModAction = 'warn' | 'restrict' | 'lift' | 'archive_project' | 'restore_project';
export interface MyDecision { id: string; action: ModAction; reason: string; expiresAt: string | null; reversed: boolean; createdAt: string; targetKind: 'user' | 'project'; targetName: string | null; appeal: { status: 'open' | 'upheld' | 'reversed'; response: string | null } | null }
export interface MyModeration { restrictedUntil: string | null; actions: MyDecision[] }

export function describeDecision(d: Pick<MyDecision, 'action' | 'targetName' | 'expiresAt'>): string {
  switch (d.action) {
    case 'warn': return 'A warning about your account';
    case 'restrict': return `Your account was limited${d.expiresAt ? ` until ${new Date(d.expiresAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}`;
    case 'archive_project': return `Your project${d.targetName ? ` “${d.targetName}”` : ''} was archived`;
    default: return 'A decision about your account';
  }
}

export function useMyModeration() {
  const { session } = useSession();
  return useQuery({
    queryKey: ['moderation', 'mine', session?.user?.id ?? null], enabled: !!session, retry: 0, staleTime: 60_000,
    queryFn: async (): Promise<MyModeration> => {
      const j = await rpc<{ restricted_until: string | null; actions: any[] }>('my_moderation');
      return { restrictedUntil: j?.restricted_until ?? null, actions: (j?.actions ?? []).map((a): MyDecision => ({ id: a.id, action: a.action, reason: a.reason, expiresAt: a.expires_at, reversed: !!a.reversed, createdAt: a.created_at, targetKind: a.target_kind, targetName: a.target_name ?? null, appeal: a.appeal ? { status: a.appeal.status, response: a.appeal.response ?? null } : null })) };
    },
  });
}
export function useAppeal() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: ({ actionId, message }: { actionId: string; message: string }) => rpc('appeal_moderation', { p_action: actionId, p_message: message }), onSuccess: () => qc.invalidateQueries({ queryKey: ['moderation'] }) });
}

export interface AdminDecision { id: string; targetKind: string; targetId: string; targetName: string | null; action: ModAction; reason: string; expiresAt: string | null; reversedAt: string | null; createdAt: string; appealStatus: string | null }
export interface AdminAppeal { id: string; userName: string | null; action: ModAction; actionReason: string; message: string; status: string; response: string | null; createdAt: string }
export const useAdminDecisions = (enabled: boolean) => useQuery({ queryKey: ['admin', 'decisions'], enabled, retry: 0, queryFn: async (): Promise<AdminDecision[]> => ((await rpc<any[]>('admin_list_actions', { p_limit: 100 })) ?? []).map((r) => ({ id: r.id, targetKind: r.target_kind, targetId: r.target_id, targetName: r.target_name, action: r.action, reason: r.reason, expiresAt: r.expires_at, reversedAt: r.reversed_at, createdAt: r.created_at, appealStatus: r.appeal_status })) });
export const useAdminAppeals = (enabled: boolean) => useQuery({ queryKey: ['admin', 'appeals'], enabled, retry: 0, queryFn: async (): Promise<AdminAppeal[]> => ((await rpc<any[]>('admin_list_appeals', { p_status: 'open' })) ?? []).map((r) => ({ id: r.id, userName: r.user_name, action: r.action, actionReason: r.action_reason, message: r.message, status: r.status, response: r.response, createdAt: r.created_at })) });
export function useTakeAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (a: { kind: 'user' | 'project'; target: string; action: ModAction; reason: string; days?: number; report?: string }) => rpc('admin_take_action', { p_kind: a.kind, p_target: a.target, p_action: a.action, p_reason: a.reason, p_days: a.days ?? null, p_report: a.report ?? null }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin'] }); },
  });
}
export function useDecideAppeal() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (a: { id: string; outcome: 'upheld' | 'reversed'; response: string }) => rpc('admin_decide_appeal', { p_appeal: a.id, p_outcome: a.outcome, p_response: a.response }), onSuccess: () => qc.invalidateQueries({ queryKey: ['admin'] }) });
}

// ───────── Admin: Copilot usage and unfinished accounts ─────────
export interface CopilotUsage { days: number; calls: number; failed: number; people: number; costUsd: number; monthCostUsd: number; byKind: { kind: string; calls: number; costUsd: number }[] }
export const useCopilotUsage = (days: number, enabled: boolean) => useQuery({ queryKey: ['admin', 'copilot', days], enabled, retry: 0, queryFn: async (): Promise<CopilotUsage> => { const j = await rpc<any>('admin_copilot_usage', { p_days: days }); return { days: j.days, calls: Number(j.calls), failed: Number(j.failed), people: Number(j.people), costUsd: Number(j.cost_usd), monthCostUsd: Number(j.month_cost_usd), byKind: (j.by_kind ?? []).map((k: any) => ({ kind: k.kind, calls: Number(k.calls), costUsd: Number(k.cost_usd ?? 0) })) }; } });
export const useUnfinishedAccounts = (days: number, enabled: boolean) => useQuery({ queryKey: ['admin', 'unfinished', days], enabled, retry: 0, queryFn: async () => ((await rpc<any[]>('admin_unfinished_accounts', { p_days: days })) ?? []).map((r) => ({ userId: r.user_id as string, createdAt: r.created_at as string })) });
export function useDeleteUnfinished() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (days: number) => rpc<number>('admin_delete_unfinished_accounts', { p_days: days }), onSuccess: () => qc.invalidateQueries({ queryKey: ['admin'] }) });
}

// ───────── Handover and continuity ─────────
export interface Continuity { openTasks: number; openMilestones: number; teammates: number; pendingApplications: number; shipped: boolean }
export async function continuityCheck(projectId: string): Promise<Continuity> {
  const j = await rpc<any>('continuity_check', { p_project: projectId });
  return { openTasks: Number(j.open_tasks), openMilestones: Number(j.open_milestones), teammates: Number(j.teammates), pendingApplications: Number(j.pending_applications), shipped: !!j.shipped };
}
/** Plain sentences for what would be left behind. Empty when nothing is. */
export function continuityLines(c: Continuity): string[] {
  const n = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
  const out: string[] = [];
  if (c.teammates) out.push(`${n(c.teammates, 'teammate is', 'teammates are')} on this team. Tell them first, or hand the project over instead.`);
  if (c.openTasks) out.push(`${n(c.openTasks, 'task is', 'tasks are')} still open.`);
  if (c.openMilestones) out.push(`${n(c.openMilestones, 'milestone is', 'milestones are')} not finished.`);
  if (c.pendingApplications) out.push(`${n(c.pendingApplications, 'application is', 'applications are')} waiting for an answer, and will be closed.`);
  return out;
}
export const leaveWithHandover = (projectId: string, note: string) => rpc<{ unassigned: number }>('leave_project_with_handover', { p_project: projectId, p_note: note });

// ───────── This week ─────────
export interface Week { tasksDone: number; milestonesDone: number; newApplications: number; waitingForYou: number; unread: number; newProjects: number }
export function useMyWeek() {
  const { session } = useSession();
  return useQuery({
    queryKey: ['my-week', session?.user?.id ?? null], enabled: !!session, retry: 0, staleTime: 5 * 60_000,
    queryFn: async (): Promise<Week> => { const j = await rpc<any>('my_week'); return { tasksDone: Number(j.tasks_done), milestonesDone: Number(j.milestones_done), newApplications: Number(j.new_applications), waitingForYou: Number(j.waiting_for_you), unread: Number(j.unread), newProjects: Number(j.new_projects) }; },
  });
}
/** The sentence list behind the "This week" strip. Empty when there is nothing worth saying. */
export function weekLines(w: Week): string[] {
  const n = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
  const out: string[] = [];
  if (w.tasksDone) out.push(`${n(w.tasksDone, 'task', 'tasks')} finished on your teams`);
  if (w.milestonesDone) out.push(`${n(w.milestonesDone, 'milestone', 'milestones')} reached`);
  if (w.newApplications) out.push(`${n(w.newApplications, 'new application', 'new applications')}`);
  if (w.waitingForYou) out.push(`${w.waitingForYou} waiting for your answer`);
  if (w.newProjects) out.push(`${n(w.newProjects, 'new project', 'new projects')} on Discover`);
  return out;
}
