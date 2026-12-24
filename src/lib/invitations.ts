import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSession } from '@/lib/auth';
import { toError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

/** Team invitations (migration 057): a founder invites one person to one open role; that person accepts or declines within 7 days. */
export interface Invitation { id: string; projectId: string; roleId: string; inviterId: string; inviteeId: string; message: string; status: 'pending' | 'accepted' | 'declined' | 'cancelled'; createdAt: string; decidedAt?: string }
export const INVITE_DAYS = 7;
export const isExpired = (i: Pick<Invitation, 'status' | 'createdAt'>, now = Date.now()) => i.status === 'pending' && now - new Date(i.createdAt).getTime() > INVITE_DAYS * 86_400_000;
export const daysLeft = (i: Pick<Invitation, 'createdAt'>, now = Date.now()) => Math.max(0, Math.ceil((new Date(i.createdAt).getTime() + INVITE_DAYS * 86_400_000 - now) / 86_400_000));

const toInvitation = (r: any): Invitation => ({ id: r.id, projectId: r.project_id, roleId: r.role_id, inviterId: r.inviter_id, inviteeId: r.invitee_id, message: r.message ?? '', status: r.status, createdAt: r.created_at, decidedAt: r.decided_at ?? undefined });
const unavailable = (e: { code?: string; message?: string }) => e.code === '42P01' || e.code === 'PGRST205' || /schema cache|does not exist/i.test(e.message ?? '');

export const invitationsKey = ['invitations'] as const;

/** Invitations sent to me, newest first. Empty when the feature is not installed yet. */
export function useMyInvitations() {
  const { session } = useSession();
  const me = session?.user?.id;
  return useQuery({
    queryKey: [...invitationsKey, 'mine', me ?? null], enabled: !!me, retry: 0, staleTime: 30_000,
    queryFn: async (): Promise<Invitation[]> => {
      const { data, error } = await supabase.from('project_invitations').select('*').eq('invitee_id', me!).order('created_at', { ascending: false }).limit(100);
      if (error) { if (unavailable(error)) return []; throw toError(error); }
      return (data ?? []).map(toInvitation);
    },
  });
}

/** A project's invitations (the founder sees them). */
export function useProjectInvitations(projectId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: [...invitationsKey, 'project', projectId ?? null], enabled: !!projectId && enabled, retry: 0, staleTime: 30_000,
    queryFn: async (): Promise<Invitation[]> => {
      const { data, error } = await supabase.from('project_invitations').select('*').eq('project_id', projectId!).order('created_at', { ascending: false }).limit(200);
      if (error) { if (unavailable(error)) return []; throw toError(error); }
      return (data ?? []).map(toInvitation);
    },
  });
}

export function useInvitationActions() {
  const qc = useQueryClient();
  const done = () => qc.invalidateQueries({ queryKey: invitationsKey });
  const invite = useMutation({
    mutationFn: async (v: { projectId: string; roleId: string; inviteeId: string; message: string }) => {
      const { error } = await supabase.rpc('invite_to_project', { p_project: v.projectId, p_role: v.roleId, p_invitee: v.inviteeId, p_message: v.message.trim() });
      if (error) throw toError(error);
    }, onSuccess: done,
  });
  const respond = useMutation({
    mutationFn: async (v: { id: string; accept: boolean }) => {
      const { error } = await supabase.rpc('respond_to_invitation', { p_invite: v.id, p_accept: v.accept });
      if (error) throw toError(error);
    }, onSuccess: done,
  });
  const cancel = useMutation({
    mutationFn: async (id: string) => { const { error } = await supabase.rpc('cancel_invitation', { p_invite: id }); if (error) throw toError(error); }, onSuccess: done,
  });
  return { invite, respond, cancel };
}
