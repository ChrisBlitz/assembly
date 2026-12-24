import { router, useLocalSearchParams } from 'expo-router';
import { ChevronRight, Inbox, Search, SquarePen } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { RefreshControl, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar } from '@/components/ui/Avatar';
import { BackButton } from '@/components/ui/BackButton';
import { Chip } from '@/components/ui/Chip';
import { EmptyState } from '@/components/ui/EmptyState';
import { InlineBanner } from '@/components/ui/InlineBanner';
import { PressableScale } from '@/components/ui/PressableScale';
import { Skeleton } from '@/components/ui/Skeleton';
import { Text } from '@/components/ui/Text';
import { select } from '@/lib/haptics';
import { friendlyMessage } from '@/lib/errors';
import { shortAgo } from '@/lib/format';
import { describe, useNotificationActions, useNotifications } from '@/lib/notifications';
import { useStore } from '@/lib/store';
import { colors } from '@/theme';
import { Conversations } from '@/components/Conversations';
import type { AppNotification, NotificationType } from '@/types';
import { SERIF, usePage, usePageTitle, useShell } from '@/lib/layout';
import { ChatThread } from '@/components/ChatThread';
import { TeamThreadList, TeamThreadView } from '@/components/TeamThreads';
import { NotificationsWeb } from '@/components/NotificationsWeb';
import { Tx } from '@/components/web/ui';
import { Pressable } from 'react-native';
import { MessageCircle } from 'lucide-react-native';

import { pick } from '@/theme/scheme';
/** Conversation with your team: mentions, task comments and replies (the "Messages" filter). */
const TEAM = new Set<NotificationType>(['mention', 'task_comment', 'update_reply']);

/** The short mono tag on each row, grouped the way people think about them. */
export function kindTag(t: NotificationType): string {
  if (t === 'team_invite' || t === 'invite_accepted') return 'Invite';
  if (t === 'moderation_action' || t === 'appeal_decided') return 'Safety';
  if (t === 'handover_needed' || t === 'project_health') return 'Project';
  if (t === 'mention') return 'Mention';
  if (t === 'task_comment') return 'Comment';
  if (t === 'update_reply') return 'Reply';
  if (t.startsWith('application') || t === 'intro_scheduled') return 'Application';
  if (t.startsWith('contribution') || t === 'task_in_review') return 'Review';
  if (t.startsWith('pulse') || t === 'sprint_started' || t === 'sprint_ended' || t === 'member_reinstated') return 'Sprint';
  if (t === 'milestone_done') return 'Milestone';
  if (t === 'task_assigned') return 'Task';
  if (t.startsWith('member')) return 'Team';
  if (t === 'project_update' || t === 'first_update_reminder') return 'Update';
  if (t === 'badge_earned' || t === 'project_shipped') return 'Shipped';
  if (t === 'vouch_received') return 'Vouch';
  if (t === 'direct_message') return 'Message';
  if (t.startsWith('ownership')) return 'Owner';
  if (t === 'new_project') return 'New';
  return 'Notice';
}

/** One row: unread dot, type tag and age, then what happened. */
function Row({ n, first, onOpen }: { n: AppNotification; first: boolean; onOpen: (n: AppNotification, href?: string) => void }) {
  const users = useStore((s) => s.users);
  const projects = useStore((s) => s.projects);
  const applications = useStore((s) => s.applications);
  const d = describe(n, { users, projects, applications });
  const unread = !n.readAt;
  return (
    <PressableScale onPress={() => onOpen(n, d.href)} to={0.99} haptic={false}>
      <View className={`flex-row gap-3 p-3.5 ${first ? '' : 'border-t border-line'}`} style={{ backgroundColor: unread ? pick('#FFFBF8', '#242220') : colors.surface }}>
        <View className="w-2 pt-[7px]">{unread ? <View className="h-[7px] w-[7px] rounded-full bg-ink" /> : null}</View>
        <View className="flex-1 gap-1.5">
          <View className="flex-row items-center gap-2">
            <View className="rounded bg-neutralSoft px-1.5 py-0.5"><Text variant="label" className="text-[12px] tracking-wide text-mute">{kindTag(n.type)}</Text></View>
            <Text variant="label" className="text-[12px] tracking-wide">{shortAgo(n.createdAt)}</Text>
          </View>
          <Text variant="body" className="text-[14px] leading-[20px] text-ink" numberOfLines={3}>{d.title}</Text>
          {d.body ? <Text variant="caption" className="text-[12.5px] leading-[17px]" numberOfLines={2}>{d.body}</Text> : null}
        </View>
      </View>
    </PressableScale>
  );
}

/** Inbox: everything that happened, newest first, with an Unread filter. Used as the Inbox tab and as /notifications. */
export function InboxScreen({ inTab }: { inTab?: boolean }) {
  const insets = useSafeAreaInsets();
  // Browser layout (no-ops on phones): centred page width, and on desktop the Inbox splits into the list (left) and the
  // open conversation (right), with the conversation in the address (/inbox?with=<id>) so back/forward and links work.
  const { desktop, roomy, content } = useShell();
  const split = desktop && !!inTab;
  const { with: withId, team: teamId } = useLocalSearchParams<{ with?: string; team?: string }>();
  const page = usePage('reading');
  const pageBody = usePage('reading', false);
  const head = split ? undefined : page;
  const body = split ? undefined : pageBody;
  const withName = useStore((s) => (withId ? s.users.find((u) => u.id === withId)?.name : undefined));
  usePageTitle(split && withName ? `${withName} · Inbox` : inTab ? 'Inbox' : 'Notifications');
  const { items, unread, isLoading, error, refetch } = useNotifications();
  const { markRead, markAllRead } = useNotificationActions();
  const me = useStore((s) => s.me);
  const users = useStore((s) => s.users);
  const projects = useStore((s) => s.projects);
  const apps = useStore((s) => s.applications);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState('');
  const [composing, setComposing] = useState(false);
  const [markError, setMarkError] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'unread' | 'team' | 'teams' | 'applications' | 'projects'>('all');
  const openThread = (otherId: string) => router.setParams({ with: otherId, team: undefined });
  const openTeam = (projectId: string) => router.setParams({ team: projectId, with: undefined });
  const open = (n: AppNotification, href?: string) => {
    markRead(n.id);
    if (split && href?.startsWith('/chat/')) { openThread(href.slice('/chat/'.length)); return; }
    if (href) router.push(href as never);
  };
  const shown = filter === 'unread' ? items.filter((n) => !n.readAt) : filter === 'team' ? items.filter((n) => TEAM.has(n.type) || n.type === 'direct_message') : filter === 'applications' ? items.filter((n) => kindTag(n.type) === 'Application') : filter === 'projects' ? items.filter((n) => ['Update', 'Shipped', 'Sprint', 'Milestone', 'Team', 'Task', 'New'].includes(kindTag(n.type))) : items;
  const needle = query.trim().toLowerCase();
  const shownQ = needle ? shown.filter((n) => describe(n, { users, projects, applications: apps }).title.toLowerCase().includes(needle)) : shown;
  const people = users.filter((u) => u.id !== me.id && (!needle || u.name.toLowerCase().includes(needle)));
  // Applications waiting on me (as an owner) or sent by me and still open: one row into the Applications list.
  const pending = useMemo(() => {
    const mine = new Set(projects.filter((p) => p.ownerId === me.id).map((p) => p.id));
    return apps.filter((a) => a.status === 'pending' && (mine.has(a.projectId) || a.applicantId === me.id)).length;
  }, [projects, apps, me.id]);

  const list = (
    <View className="flex-1 bg-bg">
      {split ? (
        <View style={{ paddingTop: 16, paddingHorizontal: 16, gap: 12 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Tx s={16} w={600}>Inbox</Tx>
            <Pressable onPress={() => { select(); setComposing((v) => !v); }} accessibilityRole="button" accessibilityLabel="New message" hitSlop={8} style={{ width: 32, height: 32, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: composing ? colors.ink : colors.raised }}><SquarePen size={16} color={composing ? colors.onInk : colors.ink} /></Pressable>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, height: 36, paddingHorizontal: 10, borderRadius: 10, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface }}>
            <Search size={15} color={colors.mute} />
            <TextInput value={query} onChangeText={setQuery} placeholder={composing ? 'Search people' : 'Search conversations'} placeholderTextColor={colors.mute} accessibilityLabel={composing ? 'Search people' : 'Search conversations'} style={{ flex: 1, fontSize: 13, color: colors.ink, outlineStyle: 'none' } as never} />
          </View>
          <View style={{ flexDirection: 'row', gap: 18, borderBottomWidth: 1, borderBottomColor: colors.line }}>
            {([['all', 'All'], ['unread', unread ? `Unread ${unread}` : 'Unread'], ['team', 'Messages'], ['teams', 'Teams'], ['applications', 'Applications']] as const).map(([k, l]) => (
              <Pressable key={k} onPress={() => { select(); setFilter(k); }} accessibilityRole="link" style={{ height: 34, justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: filter === k ? colors.ink : 'transparent', marginBottom: -1 }}><Tx s={13} w={filter === k ? 500 : 400} tone={filter === k ? 'ink' : 'ink3'}>{l}</Tx></Pressable>
            ))}
          </View>
        </View>
      ) : (
      <>
      <View style={[{ paddingTop: insets.top + 8 }, head]} className="px-5 pb-3">
        {inTab || roomy ? null : <View className="mb-3"><BackButton /></View>}
        <View className="flex-row items-end justify-between">
          <Text variant="display" className="tracking-tight">{inTab ? 'Inbox' : 'Notifications'}</Text>
          <PressableScale onPress={() => (unread > 0 ? markAllRead().catch((e) => setMarkError(friendlyMessage(e))) : undefined)} hitSlop={10} haptic={false} disabled={unread === 0}>
            <View accessibilityLabel="Mark all as read" className="h-9 justify-center"><Text variant="strong" className={`text-[13px] ${unread ? 'text-ink' : 'text-faint'}`}>Mark all read</Text></View>
          </PressableScale>
        </View>
      </View>
      <View style={body} className="flex-row gap-1.5 px-4 pb-3">
        <Chip size="sm" label="All" active={filter === 'all'} onPress={() => { select(); setFilter('all'); }} />
        <Chip size="sm" label={unread ? `Unread · ${unread}` : 'Unread'} active={filter === 'unread'} onPress={() => { select(); setFilter('unread'); }} />
        <Chip size="sm" label="Messages" active={filter === 'team'} onPress={() => { select(); setFilter('team'); }} />
      </View>
      </>
      )}
      <ScrollView showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} tintColor={colors.mute} onRefresh={async () => { setRefreshing(true); await refetch(); setRefreshing(false); }} />}
        contentContainerStyle={[{ paddingHorizontal: 16, paddingBottom: insets.bottom + 30, gap: 12 }, body]}>
        {error && !split ? <InlineBanner message={friendlyMessage(error)} actionLabel="Retry" onAction={() => refetch()} /> : null}
        {markError && !split ? <InlineBanner message={markError} /> : null}
        {inTab && !desktop ? (
          <PressableScale onPress={() => router.push('/requests')} to={0.99}>
            <View className="flex-row items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3.5">
              <View className="flex-1">
                <Text variant="strong" className="text-[15px] font-semibold">Applications</Text>
                <Text variant="caption" className="mt-0.5 text-[12.5px]">{pending ? `${pending} waiting for a reply` : 'Sent and received'}</Text>
              </View>
              {pending ? <View className="rounded-md bg-accentSoft px-2 py-1"><Text variant="label" className="text-[12px] text-accent">{pending}</Text></View> : null}
              <ChevronRight size={18} color={colors.faint} />
            </View>
          </PressableScale>
        ) : null}
        {split && composing ? (
          <View className="gap-2">
            <Text variant="label" className="px-1">New message</Text>
            <View className="overflow-hidden rounded-2xl border border-line bg-surface">
              {people.length === 0 ? <View style={{ padding: 16 }}><Tx s={13} tone="ink3">No one found.</Tx></View> : people.slice(0, 30).map((u, i) => (
                <PressableScale key={u.id} onPress={() => { setComposing(false); setQuery(''); openThread(u.id); }} to={0.99} haptic={false} accessibilityLabel={`Message ${u.name}`}>
                  <View className={`flex-row items-center gap-3 px-4 py-3 ${i ? 'border-t border-line' : ''}`}><Avatar user={u} size={32} /><Text variant="strong" className="text-[14px]" numberOfLines={1}>{u.name}</Text></View>
                </PressableScale>
              ))}
            </View>
          </View>
        ) : null}
        {split && !composing && (filter === 'all' || filter === 'teams') ? <TeamThreadList meId={me.id} selectedId={teamId} onOpen={openTeam} query={query} /> : null}
        {!composing && filter !== 'unread' && filter !== 'teams' && filter !== 'applications' ? <Conversations meId={me.id} users={users} onOpen={split ? openThread : undefined} selectedId={split ? withId : undefined} query={split ? query : undefined} /> : null}
        {composing || filter === 'teams' || (split && (filter === 'all' || filter === 'team')) ? null : isLoading ? (
          <View className="gap-3">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} height={64} radius={12} />)}</View>
        ) : shownQ.length === 0 ? (
          desktop ? null : <View className="rounded-2xl border border-line bg-surface">
            <EmptyState icon={Inbox} title="You’re all caught up" body="New applicants, replies and project updates show up here." actionLabel={filter === 'all' ? 'Find a project' : undefined} onAction={() => router.navigate('/discover')} />
          </View>
        ) : (
          <View className="overflow-hidden rounded-2xl border border-line bg-surface">
            {shownQ.map((n, i) => <Row key={n.id} n={n} first={i === 0} onOpen={open} />)}
          </View>
        )}
      </ScrollView>
    </View>
  );
  if (!split && roomy && !inTab) {
    return <NotificationsWeb items={shown} unread={unread} filter={filter === 'teams' ? 'team' : filter} setFilter={setFilter} onMarkAll={() => (unread > 0 ? markAllRead().catch((e) => setMarkError(friendlyMessage(e))) : undefined)} onOpen={open}
      describeFor={(n) => describe(n, { users, projects, applications: apps })} kindOf={(n) => kindTag(n.type)} loading={isLoading} error={error ? <InlineBanner message={friendlyMessage(error)} actionLabel="Retry" onAction={() => refetch()} /> : markError ? <InlineBanner message={markError} /> : null} />;
  }
  if (!split) return list;
  return (
    <View className="flex-1 flex-row bg-bg">
      <View style={{ width: 380, borderRightWidth: 1, borderRightColor: colors.line }}>{list}</View>
      <View style={{ flex: 1, minWidth: 0 }}>
        {teamId ? <TeamThreadView key={teamId} projectId={teamId} /> : withId ? <View style={{ flex: 1, flexDirection: 'row', minHeight: 0 }}><View style={{ flex: 1, minWidth: 0 }}><ChatThread key={withId} otherId={withId} embedded /></View>{content >= 1180 ? <ThreadAbout otherId={withId} /> : null}</View> : (
          <View className="flex-1 items-center justify-center gap-2 px-10">
            <View className="h-12 w-12 items-center justify-center rounded-2xl border border-line bg-surface"><MessageCircle size={22} color={colors.mute} /></View>
            <Text variant="strong" className="mt-2 text-[16px] font-semibold">Your messages</Text>
            <Text variant="caption" className="max-w-[340px] text-center text-[13.5px] leading-[19px]">Pick a conversation on the left. Message teammates, founders you applied to, and people who wrote to you.</Text>
          </View>
        )}
      </View>
    </View>
  );
}

/** Inbox, right panel (web): who you're talking to and the teams you share. All from the real profile and projects. */
function ThreadAbout({ otherId }: { otherId: string }) {
  const me = useStore((s) => s.me);
  const other = useStore((s) => s.users.find((u) => u.id === otherId));
  const projects = useStore((s) => s.projects);
  if (!other) return null;
  const shared = projects.filter((p) => [p.ownerId, ...p.team.map((t) => t.userId)].includes(other.id) && [p.ownerId, ...p.team.map((t) => t.userId)].includes(me.id));
  return (
    <View style={{ width: 280, borderLeftWidth: 1, borderLeftColor: colors.line, padding: 20, gap: 18 }}>
      <Text variant="label">About this conversation</Text>
      <View className="gap-2.5 rounded-xl border border-line bg-surface p-4">
        <View className="flex-row items-center gap-3"><Avatar user={other} size={40} /><View className="flex-1"><Text variant="strong" style={[SERIF, { fontSize: 17 }]} numberOfLines={1}>{other.name}</Text>{other.headline ? <Text variant="caption" className="text-[12.5px]" numberOfLines={2}>{other.headline}</Text> : null}</View></View>
        <PressableScale onPress={() => router.push(`/u/${other.id}`)} haptic={false}><Text variant="strong" className="text-[13px] underline">View profile</Text></PressableScale>
      </View>
      {shared.length ? <View className="gap-2"><Text variant="label">Shared teams</Text>{shared.map((p) => (
        <PressableScale key={p.id} onPress={() => router.push(`/project/${p.id}`)} haptic={false} to={0.99}><View className="flex-row items-center gap-2.5"><View className="h-7 w-7 items-center justify-center rounded-lg border border-line bg-surface"><Text variant="strong" style={[SERIF, { fontSize: 14 }]}>{p.name[0]}</Text></View><Text variant="strong" className="flex-1 text-[13.5px] font-medium" numberOfLines={1}>{p.name}</Text></View></PressableScale>))}</View> : null}
    </View>
  );
}
