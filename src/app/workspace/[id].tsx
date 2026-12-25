import { useTopBarActions } from '@/lib/topBar';
import { AvatarStack } from '@/components/ui/Avatar';
import { HealthIntelCard } from '@/components/workspace/HealthIntelCard';
import { router, useLocalSearchParams } from 'expo-router';
import { Lock, PartyPopper, Timer } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { KeyboardAvoidingView, Platform, RefreshControl, ScrollView, View } from 'react-native';
import { DiscussionFeed } from '@/components/discussion/DiscussionFeed';
import { UnderlineTabs } from '@/components/ui/UnderlineTabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BackButton } from '@/components/ui/BackButton';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import { boardTasks, currentSprint, plannedTasks, releasedTasks } from '@/lib/sprintBoard';
import { NextSprintSheet } from '@/components/roadmap/NextSprintSheet';
import { RoadmapBoard } from '@/components/roadmap/RoadmapBoard';
import { SprintExplorer } from '@/components/workspace/SprintExplorer';
import { roadmapHealth, roadmapWeek, useSprintReviews, useTasks, weekActivity, focusMilestone } from '@/lib/roadmapPlan';
import { LaunchpadBar } from '@/components/workspace/LaunchpadBar';
import { PulseCheckCard } from '@/components/workspace/PulseCheckCard';
import { PulseCheckTable } from '@/components/workspace/PulseCheckTable';
import { ContributionCard } from '@/components/workspace/ContributionCard';
import { ShipSheet } from '@/components/ShipSheet';
import { StartSprintCard } from '@/components/workspace/StartSprintCard';
import { BADGES, badgesOf, useBadges } from '@/lib/badges';
import { useTrust } from '@/lib/trust';
import { cycleStart, plannedDays, sprintClock, usePulseStatus, type PulseMember } from '@/lib/sprint';
import { endLabel as dateLabel } from '@/lib/blueprint';
import { actions, useStore } from '@/lib/store';
import { colors } from '@/theme';
import { WorkspaceViews } from '@/components/WorkspaceViews';
import { SERIF, usePage, usePageTitle, useShell } from '@/lib/layout';

/**
 * The team's workspace: the phase (Launchpad, roadmap board, weekly check-ins, contributions) and a lightweight discussion.
 * Discord, Slack, GitHub and Figma stay one tap away on the Launchpad; nothing here tries to replace them.
 */
export default function Workspace() {
  const { id, tab: tabParam, view: viewParam } = useLocalSearchParams<{ id: string; tab?: string; view?: string }>();
  const [view, setView] = useState<'sprint' | 'discussion'>(tabParam === 'discussion' ? 'discussion' : 'sprint');
  const [seenParam, setSeenParam] = useState(tabParam);
  if (seenParam !== tabParam) { setSeenParam(tabParam); setView(tabParam === 'discussion' ? 'discussion' : 'sprint'); } // the sidebar's Workspace / Discussion links change it
  const insets = useSafeAreaInsets();
  const me = useStore((s) => s.me);
  const users = useStore((s) => s.users);
  const project = useStore((s) => s.projects.find((p) => p.id === id));
  // Browser layout (no-ops on phones): centred page, two columns on desktop, the project in the tab title.
  const head = usePage('wide');
  const body = usePage('wide', false);
  const narrowBody = usePage('reading', false);
  const { desktop, roomy } = useShell();
  usePageTitle(project ? `${project.name} · Workspace` : 'Workspace');
  const isMember = !!project?.team.some((t) => t.userId === me.id);
  const isOwner = project?.ownerId === me.id;
  const pulse = usePulseStatus(id, isMember);
  const [refreshing, setRefreshing] = useState(false);
  const [shipOpen, setShipOpen] = useState(false);
  const [nextOpen, setNextOpen] = useState(false);
  const [showMilestones, setShowMilestones] = useState(false);
  const tasksQ = useTasks(id, isMember);
  const allTasks = useMemo(() => tasksQ.data ?? [], [tasksQ.data]);
  // Everything else on this page sees only released sprints; the founder's planning view gets all of them.
  const tasks = useMemo(() => (project ? releasedTasks(allTasks, project) : allTasks), [allTasks, project]);
  const reviews = useSprintReviews(id, isMember);
  const { badges } = useBadges();
  const { contributions } = useTrust();
  const started = !!project?.sprintStartedAt;
  const clock = project ? sprintClock(project) : null;

  // Before migration 027 (or while loading) show the team with no check-ins rather than an empty table.
  const rows: PulseMember[] = useMemo(() => pulse.data ?? (project?.team ?? []).map((t) => ({
    userId: t.userId, roleTitle: t.role, isOwner: t.userId === project?.ownerId, joinedAt: t.joinedAt, missedStreak: 0, checkedInNow: false, health: 'active' as const,
  })), [pulse.data, project]);

  const topUsers = project ? project.team.map((t) => users.find((u) => u.id === t.userId)).filter((u): u is NonNullable<typeof u> => !!u) : [];
  useTopBarActions(topUsers.length ? <AvatarStack users={topUsers} size={24} max={5} /> : null);
  if (!project) return <View className="flex-1 bg-bg px-5" style={{ paddingTop: insets.top + 8 }}><BackButton /><EmptyState icon={Lock} title="Project not found" body="It may have been removed." actionLabel="Back" onAction={() => router.back()} /></View>;
  if (!isMember) return <View className="flex-1 bg-bg px-5" style={{ paddingTop: insets.top + 8 }}><BackButton /><EmptyState icon={Lock} title="Only the team can open this" body="The workspace is private to the people building the project." actionLabel="View the project" onAction={() => router.replace(`/project/${project.id}`)} /></View>;

  const owner = users.find((u) => u.id === project.ownerId);
  const mine = rows.find((r) => r.userId === me.id);
  const ended = !!clock?.over && !project.shippedAt;
  const myBadge = badgesOf(me.id, badges).find((b) => b.projectId === project.id);
  const myContribution = contributions.find((c) => c.projectId === project.id && c.userId === me.id);
  const sub = desktop && (['board', 'roadmap', 'team', 'notes', 'contributions'] as const).find((v) => v === viewParam) || null; // browser pages from the sidebar
  const health = roadmapHealth(project, tasks);
  const readyToLaunch = started && !project.shippedAt && ((health.milestones > 0 && health.milestonesDone / health.milestones >= 0.7) || !!clock?.over);
  const viewerCanReview = rows.some((r) => r.userId !== me.id && !!r.canReview);
  const ctx = { meId: me.id, ownerId: project.ownerId, canReview: viewerCanReview };
  const refreshAll = () => Promise.all([actions.refresh(), tasksQ.refetch(), pulse.refetch()]);
  const myWeek = weekActivity(tasks, me.id, cycleStart());
  const rw = roadmapWeek(project);
  const sprintN = Math.max(1, project.sprintNumber ?? 1);
  const focus = focusMilestone(project);
  const teamUsers = project.team.map((t) => users.find((u) => u.id === t.userId)).filter((u): u is NonNullable<typeof u> => !!u);

  // Sections, in one column on phones and two on desktop browsers.
  const launchpadBlock = (
    <LaunchpadBar project={project} isOwner={!!isOwner} />
  );
  const shippedNoteBlock = (
    project.shippedAt ? (
          <View className="flex-row items-center gap-3 rounded-[16px] border border-live/30 bg-live/10 p-5"><PartyPopper size={22} color={colors.live} /><View className="flex-1"><Text variant="strong" className="text-[15px] text-live">{myBadge ? `You earned the ${BADGES.builder_30.label} badge` : 'This project shipped'}</Text><Text variant="caption" className="mt-0.5">{myBadge ? 'It’s on your profile now. The workspace stays here as the record.' : 'The phase is complete. The workspace stays here as the record.'}</Text></View></View>
        ) : null
  );
  const startCardBlock = (
    !started && !project.shippedAt ? <StartSprintCard project={project} isOwner={!!isOwner} ownerName={owner?.name.split(' ')[0] ?? 'The founder'} /> : null
  );
  const endedNoteBlock = (
    ended ? (
          <View className="gap-3 rounded-[16px] border border-idea/40 bg-idea/10 p-5">
            <Text variant="strong" className="text-[15px]">The phase has ended</Text>
            <Text variant="caption">{isOwner ? 'Review it and start the next phase to keep going on the roadmap, or ship the project below if you launched.' : 'The founder will start the next phase or mark the project as shipped.'}</Text>
            {isOwner ? <View className="self-start"><Button label={project.sprintCompletedAt ? `Release Phase ${sprintN + 1}` : `Complete Phase ${sprintN}`} size="sm" onPress={() => setNextOpen(true)} /></View> : null}
          </View>
        ) : null
  );
  const checkinBlock = (
    started && !project.shippedAt ? <PulseCheckCard projectId={project.id} me={mine} activity={myWeek} /> : null
  );
  const launchBlock = (
    readyToLaunch && isOwner ? (
          <View className="gap-3 rounded-[16px] border border-ink/20 bg-ink/5 p-5">
            <Text variant="section">Ready to launch?</Text>
            <Text variant="caption">Shipping adds {project.name} to the public showcase and gives everyone who took part their credit and badge.</Text>
            <View className="self-start"><Button label="Ship the project" size="sm" onPress={() => setShipOpen(true)} /></View>
          </View>
        ) : null
  );
  const contributionBlock = (
    started && myContribution ? <ContributionCard projectId={project.id} summary={myContribution.summary} me={mine} meId={me.id} ownerId={project.ownerId} users={users} /> : null
  );
  // Overview shows one sprint at a time (pick it, then its tasks in tabs). The full milestone list and its editor stay one tap away.
  const roadmapBlock = (
    <View className="gap-4">
      <SprintExplorer project={project} allTasks={allTasks} users={users} ctx={ctx} isOwner={!!isOwner} onChanged={refreshAll} />
      <PressableScale onPress={() => setShowMilestones((v) => !v)} haptic={false} accessibilityLabel={showMilestones ? 'Hide phases' : 'Show phases'}>
        <View className="flex-row items-center justify-between rounded-[14px] border border-line bg-surface px-4 py-3"><Text variant="strong" className="text-[14px]">Milestones{isOwner ? ' and roadmap editor' : ''}</Text><Text variant="caption" className="text-[13px]">{showMilestones ? 'Hide' : 'Show'}</Text></View>
      </PressableScale>
      {showMilestones ? <RoadmapBoard project={project} tasks={tasks} users={users} ctx={ctx} onChanged={refreshAll} /> : null}
    </View>
  );
  const consistencyBlock = (
    <PulseCheckTable projectId={project.id} rows={rows} users={users} meId={me.id} isOwner={!!isOwner} started={started} tasks={tasks} />
  );
  const pastSprintsBlock = (
    (reviews.data ?? []).length ? (
          <View className="gap-2">
            <Text variant="section">Past phases</Text>
            {(reviews.data ?? []).map((r) => <View key={r.id} className="gap-1 rounded-[16px] border border-line bg-surface p-3.5"><Text variant="strong" className="text-[14px]">Sprint {r.number} · {dateLabel(r.startedAt.slice(0, 10))} – {dateLabel(r.endedAt.slice(0, 10))}</Text><Text variant="soft" className="text-[13.5px] leading-[19px]">{r.review}</Text>{r.nextFocus ? <Text variant="caption" className="text-[12.5px]">Next focus: {r.nextFocus}</Text> : null}</View>)}
          </View>
        ) : null
  );

  const healthBlock = <HealthIntelCard project={project} meId={me.id} />;
  return (
    <View className="flex-1 bg-bg">
      {!sub && roomy && view === 'discussion' ? <View style={[{ paddingTop: insets.top + 8 }, head]} className="px-5 pb-1"><Text variant="strong" className="text-[15px]" numberOfLines={1}>{project.name}</Text></View> : null}
      {sub || (roomy && view === 'discussion') ? null : <View style={[{ paddingTop: insets.top + 8 }, head]} className="px-5 pb-3">
        {roomy ? null : <BackButton />}
        {roomy ? null : <Text variant="label" className="mt-4 text-ink">SPRINT WORKSPACE</Text>}
        <Text variant="hero" style={roomy ? [SERIF, { fontSize: 36, lineHeight: 42 }] : undefined} className="mt-1 text-[26px] leading-[31px]" numberOfLines={2}>{project.name}</Text>
        <View className="mt-2 flex-row items-center gap-2">
          <Timer size={15} color={colors.mute} />
          <Text variant="strong" className="text-[14px] text-mute">{project.shippedAt ? 'Shipped' : clock ? `Phase ${sprintN} · ${clock.label}` : 'Not started yet'}</Text>
        </View>
        {clock ? (rw ? <Text variant="body" className="mt-0.5 pl-[23px] text-[13.5px]">Roadmap week {rw.week}{rw.total ? ` of ${rw.total}` : ''}</Text> : null)
          : <Text variant="body" className="mt-0.5 text-[13.5px]">Starts when the founder starts the sprint · {plannedDays(project)} days planned</Text>}
        {focus && !project.shippedAt ? (
          <View accessibilityLabel={`This week’s focus: ${focus.milestone.title}${focus.overdue ? ', overdue' : ''}`} className="mt-3 flex-row items-center gap-2.5 rounded-xl border border-line bg-surface px-3.5 py-2.5">
            <Text variant="label" className="text-[12px]">Focus</Text>
            <Text variant="strong" className="flex-1 text-[14px] font-semibold" numberOfLines={1}>{focus.milestone.title}</Text>
            {focus.overdue ? <View className="rounded-md bg-idea/10 px-2 py-0.5"><Text variant="strong" className="text-[12px] text-idea">Overdue</Text></View> : null}
          </View>
        ) : null}
        {isOwner && started && !project.shippedAt && !ended ? <PressableScale onPress={() => setNextOpen(true)} hitSlop={8} haptic={false} accessibilityLabel="Complete or release the phase"><Text variant="strong" className="mt-2.5 text-[13.5px] text-ink">{project.sprintCompletedAt ? `Release Phase ${sprintN + 1}` : `Complete Phase ${sprintN}`}</Text></PressableScale> : null}
      </View>}

      {roomy || sub ? null : <View style={body} className="px-5 pb-2"><UnderlineTabs value={view} onChange={setView} tabs={[{ key: 'sprint', label: 'Sprint' }, { key: 'discussion', label: 'Discussion' }]} /></View>}

      {sub ? (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[{ paddingBottom: insets.bottom + 40, gap: 24 }, head]}>
          <WorkspaceViews view={sub} project={project} tasks={tasks} allTasks={allTasks} users={users} rows={rows} ctx={ctx} meId={me.id} isOwner={!!isOwner} onChanged={refreshAll} reviews={reviews.data ?? []}
            teamSlot={<>{consistencyBlock}{isOwner && project.roles.some((r) => !r.filled) ? <View className="gap-2.5"><Text variant="label">Open roles</Text>{project.roles.filter((r) => !r.filled).map((r) => (
              <View key={r.id} className="flex-row items-center justify-between rounded-xl border border-line bg-surface px-4 py-3.5"><View><Text variant="strong" className="text-[14.5px] font-semibold">{r.title}</Text><Text variant="caption" className="font-mono text-[12px]">{r.hoursPerWeek} h/wk</Text></View><PressableScale onPress={() => router.push('/requests')} to={0.97}><View className="h-9 justify-center rounded-lg bg-ink px-4"><Text variant="strong" className="text-[13.5px] font-semibold text-white">Review</Text></View></PressableScale></View>))}</View> : null}</>}
            contributionSlot={<>{contributionBlock}{pastSprintsBlock}</>} />
        </ScrollView>
      ) : view === 'discussion' ? (
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={insets.top} style={{ flex: 1 }}>
          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={[{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: insets.bottom + 40 }, narrowBody]}>
            <DiscussionFeed projectId={project.id} members={teamUsers} meId={me.id} ownerId={project.ownerId} />
          </ScrollView>
        </KeyboardAvoidingView>
      ) : (
      <ScrollView showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} tintColor={colors.mute} onRefresh={async () => { setRefreshing(true); await Promise.all([actions.refresh(), pulse.refetch()]); setRefreshing(false); }} />}
        contentContainerStyle={[{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: insets.bottom + 40, gap: 24 }, body]}>
        {roomy ? (
          // Desktop: the roadmap gets the room; your check-in, contribution and the team's consistency sit beside it.
          <View style={{ flexDirection: 'row', gap: 28, alignItems: 'flex-start' }}>
            <View style={{ flex: 1, minWidth: 0, gap: 24 }}>{shippedNoteBlock}{startCardBlock}{endedNoteBlock}{launchBlock}{roadmapBlock}{pastSprintsBlock}</View>
            <View style={{ width: 380, gap: 24 }}>{launchpadBlock}{healthBlock}{consistencyBlock}</View>
          </View>
        ) : (
          <>{healthBlock}{launchpadBlock}{shippedNoteBlock}{startCardBlock}{endedNoteBlock}{checkinBlock}{launchBlock}{contributionBlock}{roadmapBlock}{consistencyBlock}{pastSprintsBlock}</>
        )}
      </ScrollView>
      )}
      {isOwner ? <ShipSheet project={project} users={users} visible={shipOpen} onClose={() => setShipOpen(false)} /> : null}
      {isOwner ? <NextSprintSheet key={nextOpen ? 'open' : 'closed'} project={project} tasks={boardTasks(tasks, project)} nextTasks={plannedTasks(allTasks, currentSprint(project) + 1, project)} visible={nextOpen} onClose={() => setNextOpen(false)} onChanged={refreshAll} /> : null}
    </View>
  );
}
