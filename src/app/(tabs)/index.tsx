import { releasedTasks } from '@/lib/sprintBoard';
import { ExpandPress } from '@/components/ui/ExpandPress';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ActivationCard } from '@/components/ActivationCard';
import { HealthBadge } from '@/components/HealthBadge';
import { ProjectTile, roleFitsMe } from '@/components/ProjectListCard';
import { Avatar } from '@/components/ui/Avatar';
import { InlineBanner } from '@/components/ui/InlineBanner';
import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import { friendlyMessage } from '@/lib/errors';
import { initials, shortAgo } from '@/lib/format';
import { rankProjects } from '@/lib/recommend';
import { focusMilestone, TASK_STATUS, useTasks } from '@/lib/roadmapPlan';
import { describeEvent, useTimeline } from '@/lib/timeline';
import { projectHealth } from '@/lib/health';
import { useBlocks } from '@/lib/safety';
import { SERIF, usePage, usePageTitle, useShell } from '@/lib/layout';
import { HomeDesktop } from '@/components/HomeWeb';
import { useRecSignals } from '@/lib/recSignals';
import { logImpression } from '@/lib/discoveryLog';
import { actions, useStore, useStoreStatus } from '@/lib/store';
import { colors } from '@/theme';
import type { Project, User } from '@/types';
import { MatchBadge } from '@/components/ui/MatchBadge';

import { pick } from '@/theme/scheme';
const DAY = 86_400_000;
const greeting = (h: number) => (h < 12 ? 'Morning' : h < 18 ? 'Afternoon' : 'Evening');
const dateLine = (d: Date) => d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '').toUpperCase();
const DOT: Record<string, string> = { doing: colors.ink, review: colors.idea, todo: pick('#CFCBC2', '#4A4741') };

function Label({ children, right }: { children: string; right?: ReactNode }) {
  const { wide } = useShell(); // browsers: flush with the card edge (the 4px inset is the phone design)
  return (
    <View style={wide ? { paddingHorizontal: 0 } : undefined} className="flex-row items-center justify-between px-1">
      <Text variant="label">{children}</Text>
      {right}
    </View>
  );
}

/** Your current sprint at a glance: progress across the team's tasks, and what's still open on your plate. */
function SprintCard({ project, me }: { project: Project; me: User }) {
  const { data: allT = [] } = useTasks(project.id);
  const tasks = releasedTasks(allT, project);
  const [now] = useState(() => Date.now());
  const done = tasks.filter((t) => t.status === 'done').length;
  const pct = tasks.length ? Math.round((done / tasks.length) * 100) : 0;
  const mine = tasks.filter((t) => t.assigneeId === me.id && t.status !== 'done');
  const focus = focusMilestone(project);
  const started = !!project.sprintStartedAt;
  const left = project.sprintEndsOn ? Math.ceil((new Date(`${project.sprintEndsOn}T23:59:59`).getTime() - now) / DAY) : null;
  const when = !started ? 'SPRINT NOT STARTED' : `SPRINT ${project.sprintNumber ?? 1}${left == null ? '' : left > 0 ? ` · ENDS IN ${left}D` : ' · ENDED'}`;

  return (
    <PressableScale onPress={() => router.push(`/workspace/${project.id}`)} to={0.985}>
      <View className="gap-3.5 rounded-[18px] border border-line bg-surface p-4">
        <View className="flex-row items-center justify-between">
          <View className="flex-1 flex-row items-center gap-2.5">
            <ProjectTile project={project} size={32} dark />
            <View className="flex-1">
              <Text variant="strong" className="text-[15px] font-semibold" numberOfLines={1}>{project.name}</Text>
              <Text variant="label" className="text-[12px] normal-case tracking-normal">{when}</Text>
              <View className="mt-1"><HealthBadge project={project} withReason /></View>
            </View>
          </View>
          <Text variant="label" className="text-[13px] font-medium tracking-normal text-ink">{pct}%</Text>
        </View>
        <View className="h-1.5 overflow-hidden rounded-full bg-raised">
          <View style={{ width: `${pct}%` }} className="h-full rounded-full bg-ink" />
        </View>
        {focus ? <Text variant="caption" className={`text-[12.5px] ${focus.overdue ? 'text-idea' : ''}`} numberOfLines={1}>Focus: {focus.milestone.title}{focus.overdue ? ' · overdue' : ''}</Text> : null}
        {mine.length > 0 ? (
          <View className="border-t border-hairline">
            {mine.slice(0, 3).map((t) => (
              <View key={t.id} className="flex-row items-center gap-2.5 border-b border-hairline py-2.5">
                <View style={{ backgroundColor: DOT[t.status] ?? colors.faint }} className="h-2 w-2 rounded-full" />
                <Text variant="body" className="flex-1 text-[14px] text-ink" numberOfLines={1}>{t.title}</Text>
                <Text variant="label" className="text-[12px] tracking-normal">{TASK_STATUS[t.status].label}</Text>
              </View>
            ))}
          </View>
        ) : null}
        <View className="flex-row items-center justify-between">
          <Text variant="caption" className="text-[13px]">{mine.length ? `${mine.length} of your tasks open` : 'Nothing assigned to you'}</Text>
          <Text variant="strong" className="text-[14px] font-semibold">Open board →</Text>
        </View>
      </View>
    </PressableScale>
  );
}

/** Home: your sprint, open seats that fit you, and what your teams have been doing. */
export default function Home() {
  const insets = useSafeAreaInsets();
  const me = useStore((s) => s.me);
  const projects = useStore((s) => s.projects);
  const users = useStore((s) => s.users);
  const applications = useStore((s) => s.applications);
  const { refreshError } = useStoreStatus();
  const { blocked } = useBlocks();
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = useCallback(async () => { setRefreshing(true); await actions.refresh(); setRefreshing(false); }, []);
  const [now] = useState(() => new Date());
  usePageTitle('Home');
  const page = usePage('wide');
  const { desktop } = useShell(); // always false on phones

  const mine = useMemo(
    () => projects.filter((p) => p.ownerId === me.id || p.team.some((t) => t.userId === me.id))
      .sort((a, b) => Number(!!b.sprintStartedAt) - Number(!!a.sprintStartedAt) || b.lastActivityAt.localeCompare(a.lastActivityAt)),
    [projects, me.id],
  );
  const current = mine.find((p) => p.lifecycle !== 'dormant' && !p.shippedAt) ?? null;

  const { affinity } = useRecSignals(me.id);
  const allSeats = useMemo(() => {
    const { scores, order } = rankProjects(projects, me, applications, { affinity });
    const applied = new Set(applications.filter((a) => a.applicantId === me.id && a.status === 'pending').map((a) => a.projectId));
    // A seat is open only if it is unfilled and I have not already applied to that role.
    const free = (p: typeof projects[number]) => p.roles.filter((r) => !r.filled && !applications.some((a) => a.roleId === r.id && a.applicantId === me.id && a.status !== 'expired'));
    return order
      .filter((p) => p.ownerId !== me.id && !p.team.some((t) => t.userId === me.id) && !blocked.has(p.ownerId) && p.lifecycle === 'active' && p.recruiting && !p.shippedAt && projectHealth(p).status !== 'inactive' && !applied.has(p.id))
      .map((p) => { const open = free(p); const rec = scores.get(p.id); return { p, role: open.find((r) => roleFitsMe(r, me)) ?? open[0], score: rec?.score ?? 0 }; })
      .filter((x) => x.role);
  }, [projects, me, applications, blocked, affinity]);
  const seats = useMemo(() => allSeats.slice(0, 3), [allSeats]);
  // Measurement: the seats shown on Home count as impressions (once a day each).
  useEffect(() => { seats.forEach(({ p, score }, i) => logImpression(p.id, 'home', i + 1, score, !!affinity)); }, [seats, affinity]);

  const activity = useMemo(
    () => mine.flatMap((p) => p.updates.map((u) => ({ u, p }))).sort((a, b) => b.u.createdAt.localeCompare(a.u.createdAt)).slice(0, 5),
    [mine],
  );
  // What happened across your projects (joins, sprints, milestones, updates, launches); falls back to updates before migration 037.
  const timeline = useTimeline(mine.map((p) => p.id), 6);
  const events = timeline.data ?? [];
  const waiting = useMemo(() => {
    const owned = new Set(projects.filter((p) => p.ownerId === me.id).map((p) => p.id));
    return {
      toReview: applications.filter((a) => owned.has(a.projectId) && a.status === 'pending').length,
      sent: applications.filter((a) => a.applicantId === me.id && a.status === 'pending').length,
    };
  }, [projects, applications, me.id]);

  // Sections, laid out in one column on phones and two on desktop browsers.
  const activationBlock = (
    <ActivationCard />
  );
  const sprintBlock = (
    current ? <SprintCard project={current} me={me} /> : (
        <View className="gap-3 rounded-[18px] border border-line bg-surface p-4">
          <Text variant="strong" className="text-[15px] font-semibold">No active project yet</Text>
          <Text variant="caption" className="text-[13px] leading-[18px]">Join a team or start your own. Your phase, tasks and progress will show up here.</Text>
          <View className="flex-row gap-2">
            <PressableScale onPress={() => router.navigate('/discover')} to={0.97}><View className="h-10 justify-center rounded-[10px] bg-ink px-4"><Text variant="strong" className="text-[13.5px] font-semibold text-white">Find a project</Text></View></PressableScale>
            <PressableScale onPress={() => router.navigate('/create')} to={0.97}><View className="h-10 justify-center rounded-[10px] border border-line bg-surface px-4"><Text variant="strong" className="text-[13.5px]">Start one</Text></View></PressableScale>
          </View>
        </View>
      )
  );
  const appsBlock = (
    waiting.toReview + waiting.sent > 0 ? (
        <View className="gap-2.5">
          <Label>Applications</Label>
          <View className="overflow-hidden rounded-[18px] border border-line bg-surface">
            {waiting.toReview > 0 ? (
              <PressableScale onPress={() => router.push('/requests')} to={0.99} haptic={false}>
                <View className="flex-row items-center gap-3 px-4 py-3.5">
                  <View className="h-2 w-2 rounded-full bg-ink" />
                  <Text variant="strong" className="flex-1 text-[14.5px]">{waiting.toReview} {waiting.toReview === 1 ? 'person wants' : 'people want'} to join your project</Text>
                  <Text variant="strong" className="text-[13px] font-semibold">Review →</Text>
                </View>
              </PressableScale>
            ) : null}
            {waiting.sent > 0 ? (
              <PressableScale onPress={() => router.push('/requests')} to={0.99} haptic={false}>
                <View className={`flex-row items-center gap-3 px-4 py-3.5 ${waiting.toReview > 0 ? 'border-t border-line' : ''}`}>
                  <View className="h-2 w-2 rounded-full bg-[#CFCBC2]" />
                  <Text variant="strong" className="flex-1 text-[14.5px]">{waiting.sent} of your applications waiting for a reply</Text>
                  <Text variant="strong" className="text-[13px]">See →</Text>
                </View>
              </PressableScale>
            ) : null}
          </View>
        </View>
      ) : null
  );
  const seatsBlock = (
    seats.length > 0 ? (
        <View className="gap-2.5">
          <Label right={<PressableScale onPress={() => router.navigate('/discover')} hitSlop={8} haptic={false}><View className="h-8 justify-center"><Text variant="strong" className="text-[13px]">See all</Text></View></PressableScale>}>Seats for you</Label>
          <View className="overflow-hidden rounded-[18px] border border-line bg-surface">
            {seats.map(({ p, role, score }, i) => (
              <ExpandPress key={p.id} projectId={p.id} radius={0} to={0.99} haptic={false} surface="home" rank={i + 1}>
                <View className={`flex-row items-center gap-3 px-4 py-3.5 ${i ? 'border-t border-line' : ''}`}>
                  <ProjectTile project={p} />
                  <View className="flex-1 gap-0.5">
                    <Text variant="strong" className="text-[15px] font-semibold" numberOfLines={1}>{p.name}</Text>
                    <Text variant="caption" className="text-[13px]" numberOfLines={1}>{role!.title} · {role!.hoursPerWeek || p.weeklyHours} h/wk</Text>
                  </View>
                  {score > 0 ? <MatchBadge score={score} size="sm" /> : null}
                </View>
              </ExpandPress>
            ))}
          </View>
        </View>
      ) : null
  );
  const activityBlock = (
    <View className="gap-1">
        <Label>Recent activity</Label>
        {events.length > 0 ? events.map((e) => {
          const p = mine.find((x) => x.id === e.projectId); const who = users.find((x) => x.id === e.actorId);
          return (
            <PressableScale key={e.id} onPress={() => router.push(`/project/${e.projectId}?tab=progress`)} to={0.99} haptic={false}>
              <View className="flex-row gap-3 px-1 py-2.5">
                {who?.avatarUrl ? <Avatar user={who} size={28} /> : (
                  <View className="h-7 w-7 items-center justify-center rounded-full bg-raised"><Text variant="strong" className="text-[12px] font-semibold">{initials(who?.name ?? p?.name ?? '?')}</Text></View>
                )}
                <View className="flex-1 gap-0.5">
                  <Text variant="body" className="text-[14px] leading-[20px] text-ink">{describeEvent(e, who?.name.split(' ')[0])}</Text>
                  <Text variant="label" className="text-[12px] tracking-normal">{(p?.name ?? '').toUpperCase()} · {shortAgo(e.createdAt).toUpperCase()}</Text>
                </View>
              </View>
            </PressableScale>
          );
        }) : activity.length === 0 ? (
          <Text variant="caption" className="px-1 pt-2 text-[13px]">Updates from your teams show up here.</Text>
        ) : activity.map(({ u, p }) => {
          const author = users.find((x) => x.id === u.authorId);
          return (
            <PressableScale key={u.id} onPress={() => router.push(`/project/${p.id}`)} to={0.99} haptic={false}>
              <View className="flex-row gap-3 px-1 py-2.5">
                {author?.avatarUrl ? <Avatar user={author} size={28} /> : (
                  <View className="h-7 w-7 items-center justify-center rounded-full bg-raised"><Text variant="strong" className="text-[12px] font-semibold">{initials(author?.name ?? p.name)}</Text></View>
                )}
                <View className="flex-1 gap-0.5">
                  <Text variant="body" className="text-[14px] leading-[20px] text-ink">{author ? `${author.name.split(' ')[0]}: ` : ''}{u.title}</Text>
                  <Text variant="label" className="text-[12px] tracking-normal">{p.name.toUpperCase()} · {shortAgo(u.createdAt).toUpperCase()}</Text>
                </View>
              </View>
            </PressableScale>
          );
        })}
      </View>
  );

  // Browsers ≥1024px: the web design's Home (HomeWeb.web.tsx). Same data, same actions; phones never take this path.
  if (desktop) {
    return (
      <ScrollView className="flex-1 bg-bg" showsVerticalScrollIndicator={false} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.mute} />}>
        {refreshError ? <View style={{ paddingHorizontal: 40, paddingTop: 16 }}><InlineBanner message={friendlyMessage(refreshError)} actionLabel="Retry" onAction={onRefresh} /></View> : null}
        <HomeDesktop me={me} current={current} seats={seats} seatTotal={allSeats.length} mine={mine} />
      </ScrollView>
    );
  }

  return (
    <ScrollView className="flex-1 bg-bg" showsVerticalScrollIndicator={false}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.mute} />}
      contentContainerStyle={[{ paddingTop: insets.top + 8, paddingHorizontal: 16, paddingBottom: 28, gap: 24 }, page]}>
      {refreshError ? <InlineBanner message={friendlyMessage(refreshError)} actionLabel="Retry" onAction={onRefresh} /> : null}

      <View style={desktop ? { paddingHorizontal: 0 } : undefined} className="flex-row items-end justify-between px-1">
        <View className="flex-1 gap-1">
          <Text variant="label" className="tracking-wider">{dateLine(now)}</Text>
          <Text variant="display" style={desktop ? [SERIF, { fontSize: 34, lineHeight: 40 }] : undefined} className="tracking-tight" numberOfLines={1}>{greeting(now.getHours())}, {me.name.split(' ')[0] || 'there'}</Text>
          {desktop && seats.length > 0 ? <Text variant="body" className="text-[14.5px]">{seats.length === 1 ? 'One open seat' : `${seats.length} open seats`} that fit{seats.length === 1 ? 's' : ''} you, ranked by match.</Text> : null}
        </View>
        {desktop ? (
          <PressableScale onPress={() => router.navigate('/create')} to={0.97}>
            <View className="h-10 flex-row items-center justify-center rounded-lg bg-ink px-4"><Text variant="strong" className="text-[14px] font-semibold text-white">+  Create project</Text></View>
          </PressableScale>
        ) : (
        <PressableScale onPress={() => router.navigate('/profile')} to={0.94} accessibilityLabel="Your profile">
          {me.avatarUrl ? <Avatar user={me} size={44} /> : (
            <View className="h-11 w-11 items-center justify-center rounded-full bg-ink"><Text variant="strong" className="text-[14px] font-semibold text-white">{initials(me.name)}</Text></View>
          )}
        </PressableScale>
        )}
      </View>

      <View style={{ gap: 24 }}>{activationBlock}{sprintBlock}{appsBlock}{seatsBlock}{activityBlock}</View>
    </ScrollView>
  );
}
