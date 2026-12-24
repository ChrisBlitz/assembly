import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useSession } from '@/lib/auth';
import { toError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { whenLabel } from '@/lib/pipeline';
import type { AppNotification, Application, Project, User } from '@/types';
import type { NotificationRow } from '@/types/database';

export const notificationsKey = ['notifications'] as const;

export const toNotification = (r: NotificationRow): AppNotification => ({
  id: r.id,
  type: r.type,
  actorId: r.actor_id ?? undefined,
  projectId: r.project_id ?? undefined,
  applicationId: r.application_id ?? undefined,
  updateId: r.update_id ?? undefined,
  detail: r.detail ?? undefined,
  readAt: r.read_at ?? undefined,
  createdAt: r.created_at,
});

async function fetchNotifications(): Promise<AppNotification[]> {
  const { data, error } = await supabase.from('notifications').select('*').order('created_at', { ascending: false }).limit(60);
  if (error) throw toError(error);
  return (data as NotificationRow[]).map(toNotification);
}

/** Inbox + unread count. Cached; refreshed by realtime via NotificationWatcher. */
export function useNotifications() {
  const { session } = useSession();
  const q = useQuery({ queryKey: notificationsKey, queryFn: fetchNotifications, enabled: !!session, staleTime: 15_000 });
  const items = q.data ?? [];
  return { items, unread: items.filter((n) => !n.readAt).length, isLoading: q.isLoading, error: q.error as Error | null, refetch: q.refetch };
}

/** Optimistic: flip locally, persist, reconcile. */
export async function markRead(qc: QueryClient, id: string) {
  const now = new Date().toISOString();
  qc.setQueryData<AppNotification[]>(notificationsKey, (old) => old?.map((n) => (n.id === id && !n.readAt ? { ...n, readAt: now } : n)));
  const { error } = await supabase.from('notifications').update({ read_at: now }).eq('id', id).is('read_at', null);
  if (error) qc.invalidateQueries({ queryKey: notificationsKey });
}

export async function markAllRead(qc: QueryClient) {
  const now = new Date().toISOString();
  qc.setQueryData<AppNotification[]>(notificationsKey, (old) => old?.map((n) => (n.readAt ? n : { ...n, readAt: now })));
  const { error } = await supabase.from('notifications').update({ read_at: now }).is('read_at', null);
  if (error) {
    qc.invalidateQueries({ queryKey: notificationsKey });
    throw toError(error);
  }
}

export interface DescribeContext { users: User[]; projects: Project[]; applications: Application[] }
export interface Described { title: string; body?: string; href?: string }

/** Turns a raw notification into the sentence shown in the inbox and in toasts. */
export function describe(n: AppNotification, { users, projects, applications }: DescribeContext): Described {
  const actor = users.find((u) => u.id === n.actorId)?.name ?? 'Someone';
  const project = projects.find((p) => p.id === n.projectId);
  const pName = project?.name ?? 'a project';
  const app = applications.find((a) => a.id === n.applicationId);
  const role = project?.roles.find((r) => r.id === app?.roleId)?.title;

  switch (n.type) {
    case 'application_received':
      return { title: `${actor} applied to ${pName}`, body: role ? `For ${role}` : undefined, href: n.applicationId ? `/applicant/${n.applicationId}` : undefined };
    case 'application_accepted':
      return {
        title: `You’re in! ${pName} accepted you`,
        body: role ? `Welcome aboard as ${role}. Open the workspace.` : 'Welcome aboard. Open the workspace.',
        href: n.projectId ? `/workspace/${n.projectId}` : undefined,
      };
    case 'application_declined':
      return { title: `Update on your ${pName} application`, body: 'The owner went another direction this time.', href: n.projectId ? `/project/${n.projectId}` : undefined };
    case 'project_dormant':
      return { title: `${pName} went dormant`, body: `No activity for 45 days. Post an update to wake it up.`, href: n.projectId ? `/project/${n.projectId}` : undefined };
    case 'application_expired':
      return { title: `Your ${pName} application expired`, body: 'No reply in 48 hours, so it closed automatically. You can apply again.', href: n.projectId ? `/project/${n.projectId}` : undefined };
    case 'member_left':
      return { title: `${actor} left ${pName}`, body: 'Their role is open again.', href: n.projectId ? `/project/${n.projectId}` : undefined };
    case 'member_removed':
      return { title: `You were removed from ${pName}`, href: n.projectId ? `/project/${n.projectId}` : undefined };
    case 'vouch_received':
      return { title: `${actor} vouched for you`, body: `For your work on ${pName}`, href: '/profile' };
    case 'ownership_claim':
      return { title: `${actor} asked to take over ${pName}`, body: 'Respond within 7 days or it transfers automatically.', href: n.projectId ? `/project/${n.projectId}` : undefined };
    case 'ownership_transferred':
      return { title: `${pName} changed hands`, body: 'Ownership was transferred. Check the team for details.', href: n.projectId ? `/project/${n.projectId}` : undefined };
    case 'new_project':
      return { title: `New in ${n.detail ?? 'your interests'}: ${pName}`, body: project?.tagline, href: n.projectId ? `/project/${n.projectId}` : undefined };
    case 'milestone_done':
      return { title: `${pName} reached a milestone`, body: n.detail, href: n.projectId ? `/project/${n.projectId}` : undefined };
    // Older notifications from tasks and messages (those features are gone) still read sensibly and open the project.
    case 'task_assigned':
      return { title: `${actor} assigned you a task`, body: n.detail, href: n.projectId ? `/workspace/${n.projectId}` : undefined };
    case 'direct_message':
      return { title: `${actor} sent you a message`, body: n.detail, href: n.actorId ? `/chat/${n.actorId}` : undefined };
    case 'member_joined':
      return { title: `${actor} joined ${pName}`, body: 'Your team just got bigger.', href: n.projectId ? `/workspace/${n.projectId}` : undefined };
    case 'badge_earned':
      return { title: 'You earned the Verified 30-Day Builder badge', body: `For shipping ${pName}. It’s on your profile.`, href: n.projectId ? `/project/${n.projectId}` : undefined };
    case 'project_shipped':
      return { title: `${pName} shipped`, body: 'The sprint is done and it’s live in the showcase.', href: n.projectId ? `/project/${n.projectId}` : undefined };
    case 'intro_scheduled':
      return { title: `${actor} would like an intro chat`, body: `About ${pName}${n.detail ? ` · ${whenLabel(n.detail)}` : ''}`, href: n.applicationId ? '/requests' : undefined };
    case 'sprint_started':
      return { title: `The ${pName} sprint has started`, body: `${actor} started it. Check the 4-week plan.`, href: n.projectId ? `/workspace/${n.projectId}` : undefined };
    case 'pulse_due':
      return { title: `Weekly check-in is open on ${pName}`, body: 'Share a link to what you did this week. It closes next Sunday at 12:00 UTC.', href: n.projectId ? `/workspace/${n.projectId}` : undefined };
    case 'pulse_missed':
      return { title: `You missed a check-in on ${pName}`, body: 'Check in now. Two in a row and the founder can re-open your role.', href: n.projectId ? `/workspace/${n.projectId}` : undefined };
    case 'pulse_flagged':
      return { title: `${actor} has gone quiet on ${pName}`, body: 'They missed two check-ins in a row. Reinstate them or re-open their role.', href: n.projectId ? `/workspace/${n.projectId}` : undefined };
    case 'team_invite':
      return { title: `${actor} invited you to join ${pName}`, body: n.detail ? `As ${n.detail}. Accept or decline within 7 days.` : 'Accept or decline within 7 days.', href: '/invites' };
    case 'moderation_action':
      return { title: n.projectId ? `A decision was made about ${pName}` : 'A decision was made about your account', body: 'Read the reason, and appeal if you think it is wrong.', href: '/moderation' };
    case 'appeal_decided':
      return { title: 'Your appeal has an answer', body: 'Open it to read the answer.', href: '/moderation' };
    case 'handover_needed':
      return { title: `${pName} has gone quiet`, body: 'The founder has not been active for three weeks. Talk to them, or ask to take it over from the project page if it goes dormant.', href: n.projectId ? `/project/${n.projectId}` : undefined };
    case 'project_health':
      return { title: `Something needs attention on ${pName}`, body: 'A milestone or task is overdue, or a blocker has waited for two days. It is on the board.', href: n.projectId ? `/workspace/${n.projectId}?view=roadmap` : undefined };
    case 'peer_feedback':
      return { title: `A teammate left you feedback on ${pName}`, body: 'It is private to you, and it does not show who wrote it.', href: '/profile' };
    case 'invite_accepted':
      return { title: `${actor} accepted your invitation`, body: `They joined ${pName}${n.detail ? ` as ${n.detail}` : ''}.`, href: n.projectId ? `/workspace/${n.projectId}` : undefined };
    case 'task_in_review':
    {
      const [taskTitle, ...rest] = (n.detail ?? '').split('\n'); const note = rest.join(' ').trim();
      return { title: `${actor} finished a task: ready for review`, body: taskTitle ? `“${taskTitle}” on ${pName}.${note ? ` They did: ${note}` : ''} Mark it done or send it back.` : `On ${pName}.`, href: n.projectId ? `/workspace/${n.projectId}` : undefined };
    }
    case 'contribution_acknowledged':
      return { title: `${actor} acknowledged your work on ${pName}`, body: 'It now counts toward your badge when the project ships.', href: n.projectId ? `/workspace/${n.projectId}` : undefined };
    case 'contribution_disputed':
      return { title: `${actor} asked about your work on ${pName}`, body: n.detail ? `“${n.detail}” Answer it from your contributions.` : 'Answer it from your contributions.', href: n.projectId ? `/workspace/${n.projectId}` : undefined };
    case 'contribution_clarified':
      return { title: `${actor} answered a question about their work`, body: `On ${pName}. ${n.detail ?? ''}`.trim(), href: n.projectId ? `/workspace/${n.projectId}` : undefined };
    case 'contribution_resolved':
      return { title: `The question about your work on ${pName} is resolved`, body: n.detail === 'acknowledged' ? `${actor} acknowledged your contribution.` : `${actor} reviewed it. You can see the reasons in your contribution history.`, href: n.projectId ? `/workspace/${n.projectId}` : undefined };
    case 'member_reinstated':
      return { title: `You’re back on ${pName}`, body: `${actor} reinstated you. Your check-in record starts fresh, so check in this Sunday.`, href: n.projectId ? `/workspace/${n.projectId}` : undefined };
    case 'pulse_blocked':
      return { title: `${actor} is blocked on ${pName}`, body: n.detail, href: n.projectId ? `/workspace/${n.projectId}` : undefined };
    case 'application_waiting':
      return { title: `An application to ${pName} is waiting`, body: 'It expires in about a day. Accept or decline to keep things moving.', href: n.applicationId ? `/applicant/${n.applicationId}` : undefined };
    case 'first_update_reminder':
      return { title: `Share a first update on ${pName}`, body: 'Teams that post early stay active. A couple of lines is enough.', href: n.projectId ? `/project/${n.projectId}` : undefined };
    case 'project_update': {
      const text = project?.updates.find((u) => u.id === n.updateId)?.body;
      return { title: `${actor} posted in ${pName}`, body: text ? (text.length > 90 ? `${text.slice(0, 90)}…` : text) : undefined, href: n.projectId ? `/project/${n.projectId}` : undefined };
    }
    case 'sprint_ended': {
      const [num, stage] = (n.detail ?? '1:ended').split(':');
      return { title: stage === 'reminder' ? `Sprint ${num} of ${pName} ended 2 days ago` : `Sprint ${num} of ${pName} has ended`, body: `Review it and start Sprint ${Number(num) + 1}, or ship the project.`, href: n.projectId ? `/workspace/${n.projectId}` : undefined };
    }
    case 'mention':
      return { title: `${actor} mentioned you in ${pName}`, body: n.detail, href: n.projectId ? `/workspace/${n.projectId}?tab=discussion` : undefined };
    case 'task_comment':
      return { title: `${actor} commented on “${n.detail ?? 'a task'}”`, body: `In ${pName}.`, href: n.projectId ? `/workspace/${n.projectId}` : undefined };
    case 'update_reply':
      return { title: `${actor} replied to your update on ${pName}`, body: n.detail, href: n.projectId ? `/project/${n.projectId}?tab=updates` : undefined };
  }
}

export function useNotificationActions() {
  const qc = useQueryClient();
  return { markRead: (id: string) => markRead(qc, id), markAllRead: () => markAllRead(qc) };
}
