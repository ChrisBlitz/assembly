import { plannedDays } from '@/lib/sprint';
import { useIsFetching } from '@tanstack/react-query';
import { router, useLocalSearchParams, useNavigation, usePreventRemove } from 'expo-router';
import { Clock, Ellipsis, ExternalLink, FileQuestion, GitBranch, Globe, MessagesSquare, PenTool, Pin, Plus, Users } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { Platform, ScrollView, View } from 'react-native';
import { Share } from '@/lib/share';
import { Alert } from '@/lib/alert';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BookmarkButton } from '@/components/BookmarkButton';
import { CollabCard } from '@/components/detail/CollabCard';
import { MilestoneList } from '@/components/detail/MilestoneList';
import { RoleRow } from '@/components/detail/RoleRow';
import { SimilarProjects } from '@/components/detail/SimilarProjects';
import { ProjectCover, ProjectIntro } from '@/components/detail/ProjectHeader';
import { ProjectWeb } from '@/components/ProjectWeb';
import { TeamComposition } from '@/components/detail/TeamComposition';
import { SuggestedTeammates } from '@/components/detail/SuggestedTeammates';
import { TeamList } from '@/components/detail/TeamList';
import { GithubRepoPanel } from '@/components/GithubRepoPanel';
import { ProjectPulse } from '@/components/ProjectPulse';
import { ReportSheet } from '@/components/ReportSheet';
import { endLabel, sprintStatus } from '@/lib/blueprint';
import { ShipSheet } from '@/components/ShipSheet';
import { ShippedCaseStudy } from '@/components/ShippedCaseStudy';
import { TeamFit } from '@/components/TeamFit';
import { ShowcaseGallery } from '@/components/ShowcaseGallery';
import { StatusBadge } from '@/components/StatusBadge';
import { VouchSheet } from '@/components/VouchSheet';
import { UpdateSheet } from '@/components/UpdateSheet';
import { Avatar } from '@/components/ui/Avatar';
import { BackButton } from '@/components/ui/BackButton';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { PressableScale } from '@/components/ui/PressableScale';
import { Skeleton } from '@/components/ui/Skeleton';
import { Text } from '@/components/ui/Text';
import { UnderlineTabs } from '@/components/ui/UnderlineTabs';
import { similarProjects, suggestTeammates } from '@/lib/discovery';
import { takesApplications } from '@/lib/projectState';
import { publicShowcaseUrl } from '@/lib/publicProfile';
import { ProjectStateBanner } from '@/components/ProjectStateBanner';
import { LeaveSheet } from '@/components/LeaveSheet';
import { continuityCheck, continuityLines } from '@/lib/trustCare';
import { HealthBadge } from '@/components/HealthBadge';
import { ProjectTimeline } from '@/components/ProjectTimeline';
import { UpdateReplies } from '@/components/discussion/UpdateReplies';
import { useUpdateReplies } from '@/lib/discussion';
import { momentum } from '@/lib/momentum';
import { friendlyMessage } from '@/lib/errors';
import { timeAgo } from '@/lib/format';
import { warn } from '@/lib/haptics';
import { track } from '@/lib/activation';
import { bestRole } from '@/lib/starterPicks';
import { addRecent } from '@/lib/saved';
import { closeProjectToCard, markProjectPageReady } from '@/lib/cardExpand';
import { useTeammateAffinity } from '@/lib/recSignals';
import { useTrust } from '@/lib/trust';
import { actions, useStore } from '@/lib/store';
import { toast } from '@/lib/toast';
import { colors } from '@/theme';
import { openUrl } from '@/lib/links';
import { useBlocks } from '@/lib/safety';
import { useBarInset, usePage, usePageTitle, useShell } from '@/lib/layout';

type Tab = 'overview' | 'updates' | 'progress';

export default function ProjectDetail() {
  const { id, tab: tabParam, from } = useLocalSearchParams<{ id: string; tab?: string; from?: string }>();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const project = useStore((s) => s.projects.find((p) => p.id === id));
  // Browser layout (no-ops on phones): centred column, the action bar lined up with it, the project name as the tab title.
  const { wide, roomy } = useShell();
  const body = usePage(roomy ? 'detail' : 'reading', false);
  const bar = useBarInset(roomy ? 'detail' : 'reading');
  usePageTitle(project?.name ?? 'Project');
  const projects = useStore((s) => s.projects);
  const users = useStore((s) => s.users);
  const me = useStore((s) => s.me);
  const applications = useStore((s) => s.applications);
  const [stateBusy, setStateBusy] = useState(false);
  const [tab, setTab] = useState<Tab>(tabParam === 'updates' || tabParam === 'progress' ? tabParam : 'overview');
  const [updateOpen, setUpdateOpen] = useState(false);
  const [shipOpen, setShipOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [vouchTarget, setVouchTarget] = useState<string | null>(null);
  const { vouches } = useTrust();
  const fetching = useIsFetching() > 0;

  useEffect(() => { if (id) { addRecent(me.id, id); track(me.id, 'first_project_viewed'); } }, [id, me.id]); // "Recently viewed" + activation

  // Opened out of a card: however it closes (back button, Android back), shrink back into that card.
  // (Native only: on web, holding a removal also blocks the browser from leaving the page.)
  const [shrinkBack, setShrinkBack] = useState(from === 'card' && Platform.OS !== 'web');
  usePreventRemove(shrinkBack, ({ data }) => {
    const leave = () => { setShrinkBack(false); requestAnimationFrame(() => navigation.dispatch(data.action)); };
    if (!id || !closeProjectToCard(id, leave)) leave();
  });

  const isOwner = project?.ownerId === me.id;
  const isMember = !!project && (isOwner || project.team.some((t) => t.userId === me.id));
  const { blocked } = useBlocks();
  const teammateAffinity = useTeammateAffinity(project?.id, !!isOwner && !!project?.recruiting);
  const suggested = useMemo(() => (project && isOwner && project.recruiting ? suggestTeammates(project, users.filter((u) => !blocked.has(u.id)), applications, 3, teammateAffinity) : []), [project, isOwner, users, applications, blocked, teammateAffinity]);
  const similar = useMemo(() => (project ? similarProjects(project, projects) : []), [project, projects]);
  const replies = useUpdateReplies(project?.id, isMember && (tab === 'updates' || roomy));
  const teamUsers = useMemo(() => (project?.team ?? []).map((t) => users.find((u) => u.id === t.userId)).filter((u): u is NonNullable<typeof u> => !!u), [project, users]);

  if (!project) {
    return (
      <View className="flex-1 bg-bg px-5" style={{ paddingTop: insets.top + 8 }}>
        <BackButton />
        {fetching ? (
          <View className="mt-8 gap-4"><Skeleton height={220} radius={16} /><Skeleton height={30} width="60%" /><Skeleton height={16} /><Skeleton height={16} width="80%" /></View>
        ) : (
          <EmptyState icon={FileQuestion} title="Project not found" body="It may have been removed, or the link is out of date." actionLabel="Back to Discover" onAction={() => router.navigate('/discover')} />
        )}
      </View>
    );
  }

  const owner = users.find((u) => u.id === project.ownerId);
  const dormant = project.lifecycle === 'dormant';
  const closed = !project.recruiting;
  const openRoles = project.roles.filter((r) => !r.filled);
  const myLive = applications.filter((a) => a.projectId === project.id && a.applicantId === me.id && a.status !== 'expired');
  const applyable = dormant || closed || isMember || !takesApplications(project) ? [] : openRoles.filter((r) => !myLive.some((a) => a.roleId === r.id));
  const started = timeAgo(project.createdAt).replace(' ago', '');
  // Vouching opens once the project completes a milestone (or ships) and both people have been on it a day — same rule the database enforces.
  const DAY = 86_400_000;
  const myJoined = project.team.find((t) => t.userId === me.id)?.joinedAt;
  const vouchesOpen = project.milestones.some((m) => m.done) || !!project.shippedAt;
  const vouchState = (uid: string): 'eligible' | 'done' | null => {
    const them = project.team.find((t) => t.userId === uid);
    if (!isMember || !them || uid === me.id || !vouchesOpen || !myJoined) return null;
    if (Date.now() - new Date(myJoined).getTime() < DAY || Date.now() - new Date(them.joinedAt).getTime() < DAY) return null;
    return vouches.some((v) => v.projectId === project.id && v.voucherId === me.id && v.voucheeId === uid) ? 'done' : 'eligible';
  };
  const mom = momentum(project);
  const announcements = project.updates.filter((u) => u.isAnnouncement);
  const regular = project.updates.filter((u) => !u.isAnnouncement);

  const run = (job: Promise<unknown>, ok?: string) => job.then(() => ok && toast.show({ title: ok })).catch((e) => { warn(); Alert.alert('Something went wrong', friendlyMessage(e)); });
  const toggleMilestone = (mid: string, done: boolean) => run(actions.setMilestoneDone(project.id, mid, done));

  const publish = () => Alert.alert(`Publish ${project.name}?`, 'It appears in Discover and people can apply to your roles.', [
    { text: 'Not yet', style: 'cancel' },
    { text: 'Publish', onPress: () => { setStateBusy(true); run(actions.publishProject(project.id), 'Published: people can find it now').finally(() => setStateBusy(false)); } },
  ]);
  const archive = async () => {
    // Before archiving: say what would be left behind, so a founder never walks away from a team by accident.
    let left: string[] = [];
    try { left = continuityLines(await continuityCheck(project.id)); } catch { /* the check is a courtesy: archiving still works without it */ }
    Alert.alert(`Archive ${project.name}?`, `It leaves Discover and closes to new applications. The team keeps the workspace and its record, and you can un-archive it later.${left.length ? `\n\nBefore you do:\n• ${left.join('\n• ')}` : ''}`, [
      { text: 'Keep it', style: 'cancel' },
      { text: 'Archive', style: 'destructive', onPress: () => run(actions.setArchived(project.id, true), 'Project archived') },
    ]);
  };
  const stateBanner = <ProjectStateBanner project={project} isOwner={isOwner} busy={stateBusy} onPublish={publish} onUnarchive={() => run(actions.setArchived(project.id, false), 'Project un-archived')} />;

  const menu = () =>
    Alert.alert(project.name, undefined, [
      { text: 'Share', onPress: () => Share.share({ message: `Check out “${project.name}” on Assembly — ${project.tagline}` }).catch(() => {}) },
      ...(isOwner ? [
        { text: 'Edit project', onPress: () => router.push(`/edit-project/${project.id}`) },
        ...(project.isDraft ? [{ text: 'Publish project', onPress: publish }] : []),
        ...(!project.shippedAt && !project.isDraft && !project.archivedAt ? [{ text: 'Mark as shipped', onPress: () => setShipOpen(true) }] : []),
        ...(project.shippedAt ? [project.publicShowcase
          ? { text: 'Make showcase private', onPress: () => run(actions.setPublicShowcase(project.id, false), 'The showcase is private again') }
          : { text: 'Make showcase public', onPress: () => Alert.alert('Make the showcase public?', `Anyone with the link can see what the team built, its links and the team’s roles. Teammates appear by name only if they made their own profile public. The link: ${publicShowcaseUrl(project.id).replace('https://', '')}`, [
              { text: 'Not now', style: 'cancel' }, { text: 'Make public', onPress: () => run(actions.setPublicShowcase(project.id, true), 'The showcase is public') }]) }] : []),
        ...(!project.isDraft && !project.archivedAt ? [{ text: 'Archive project', onPress: archive }] : []),
        ...(project.archivedAt ? [{ text: 'Un-archive project', onPress: () => run(actions.setArchived(project.id, false), 'Project un-archived') }] : []),
        { text: closed ? 'Reopen recruitment' : 'Close recruitment', onPress: () => run(actions.setRecruiting(project.id, closed), closed ? 'Recruitment reopened' : 'Recruitment closed') },
      ] : []),
      ...(!isOwner ? [{ text: 'Report project', style: 'destructive' as const, onPress: () => setReportOpen(true) }] : []),
      ...(isMember ? [{ text: 'Open workspace', onPress: () => router.push(`/workspace/${project.id}`) }] : []),
      ...(isMember && !isOwner ? [{
        text: 'Leave project', style: 'destructive' as const,
        onPress: () => setLeaveOpen(true),
      }] : []),
      { text: 'Cancel', style: 'cancel' as const },
    ]);

  const manageMember = (uid: string, name: string) =>
    Alert.alert(name, undefined, [
      { text: 'Remove from project', style: 'destructive', onPress: () => Alert.alert(`Remove ${name}?`, 'Their role reopens.', [
          { text: 'Cancel', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: () => run(actions.removeMember(project.id, uid), `${name} was removed`) },
        ]) },
      { text: 'Cancel', style: 'cancel' },
    ]);

  const bottom = isMember
    ? { label: 'Open Workspace', onPress: () => router.push(`/workspace/${project.id}`) }
    : applyable.length > 0
    ? { label: 'Apply for Role', onPress: () => router.push(applyable.length === 1 ? `/apply/${project.id}?role=${applyable[0].id}` : `/apply/${project.id}`) }
    : null;

  const tabs: { key: Tab; label: string }[] = [{ key: 'overview', label: 'Overview' }, { key: 'updates', label: 'Updates' }, { key: 'progress', label: 'Progress' }];

  const sheets = (
    <>
      <VouchSheet projectId={project.id} projectName={project.name} target={users.find((u) => u.id === vouchTarget)} role={project.team.find((t) => t.userId === vouchTarget)?.role} visible={!!vouchTarget} onClose={() => setVouchTarget(null)} />
      {isMember && !isOwner ? <LeaveSheet visible={leaveOpen} onClose={() => setLeaveOpen(false)} projectId={project.id} projectName={project.name} onLeft={() => { void actions.refresh(); toast.show({ title: 'You left the project' }); router.back(); }} /> : null}
      {!isOwner ? <ReportSheet visible={reportOpen} onClose={() => setReportOpen(false)} kind="project" targetId={project.id} personId={project.ownerId} label="this project" /> : null}
      <ShipSheet project={project} users={users} visible={shipOpen} onClose={() => setShipOpen(false)} />
      <UpdateSheet projectId={project.id} projectName={project.name} canAnnounce={isOwner} visible={updateOpen} onClose={() => setUpdateOpen(false)} />
    </>
  );

  // Browsers ≥960px wide: the web design's project page (ProjectWeb.web.tsx). Same data and actions; phones never take this path.
  if (roomy) {
    const sorted = [...announcements, ...regular];
    return (
      <View className="flex-1 bg-bg" onLayout={from === 'card' ? () => markProjectPageReady(project.id) : undefined}>
        {project.isDraft || project.archivedAt ? <View style={{ paddingHorizontal: 32, paddingTop: 16 }}>{stateBanner}</View> : null}
        <ProjectWeb
          project={project} owner={owner} users={users} me={me} isOwner={isOwner} isMember={isMember} dormant={dormant} closed={closed} applyable={applyable} myLive={myLive} similar={similar} updates={sorted}
          vouchState={vouchState} onVouch={setVouchTarget} onManage={manageMember} onMenu={menu}
          onShare={() => Share.share({ message: `Check out “${project.name}” on Assembly — ${project.tagline}` }).catch(() => {})}
          onPost={() => setUpdateOpen(true)} onWorkspace={() => router.push(`/workspace/${project.id}`)}
          onApply={(roleId) => router.push(roleId ? `/apply/${project.id}?role=${roleId}` : `/apply/${project.id}`)}
          renderReplies={(u) => <UpdateReplies updateId={u.id} projectId={project.id} replies={replies.data?.[u.id] ?? []} team={teamUsers} meId={me.id} ownerId={project.ownerId} />}
          extras={<>
            <ShowcaseGallery project={project} isOwner={isOwner} />
            {project.githubUrl ? <GithubRepoPanel url={project.githubUrl} /> : null}
            {project.shippedAt ? <ShippedCaseStudy project={project} /> : null}
            {isOwner ? <><TeamComposition project={project} meId={me.id} /><SuggestedTeammates items={suggested} /></> : null}
            <CollabCard project={project} owner={owner} me={me} />
            {project.githubUrl || project.demoUrl || project.figmaUrl || project.discordUrl ? (
              <View className="gap-2.5">
                <Text variant="section" className="text-[17px]">Links</Text>
                {[{ url: project.githubUrl, Icon: GitBranch }, { url: project.figmaUrl, Icon: PenTool }, { url: project.discordUrl, Icon: MessagesSquare }, { url: project.demoUrl, Icon: Globe }].filter((l) => l.url).map((l) => (
                  <PressableScale key={l.url} onPress={() => openUrl(l.url!)} to={0.985}>
                    <View className="flex-row items-center gap-3 rounded-[16px] border border-line bg-surface p-3.5"><l.Icon size={18} color={colors.mute} /><Text variant="strong" className="flex-1 text-[14px]" numberOfLines={1}>{l.url!.replace(/^https?:\/\//, '')}</Text><ExternalLink size={16} color={colors.faint} /></View>
                  </PressableScale>
                ))}
              </View>
            ) : null}
          </>}
        />
        {sheets}
      </View>
    );
  }

  return (
    <View className="flex-1 bg-bg" onLayout={from === 'card' ? () => markProjectPageReady(project.id) : undefined}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[{ paddingBottom: bottom ? insets.bottom + 100 : insets.bottom + 40 }, body, wide ? { paddingTop: 24 } : null]}>
        {(() => {
          const controls = <>
          <BackButton />
          <View className="flex-row gap-2.5">
            <BookmarkButton projectId={project.id} />
            <PressableScale onPress={menu} hitSlop={8} to={0.92} accessibilityLabel="More options">
              <View className="h-10 w-10 items-center justify-center rounded-full border border-line bg-surface"><Ellipsis size={20} color={colors.ink} /></View>
            </PressableScale>
          </View>
          </>;
          // Web design: without an uploaded cover the page opens on the title block (the generated cover art is for phones).
          if (roomy && !project.coverUrl) return <View className="flex-row items-center justify-between px-5 pb-1">{controls}</View>;
          return <ProjectCover project={project} top={insets.top} radius={wide ? 16 : 0} controls={controls} />;
        })()}

        <View className="px-5 pt-4">
          {project.isDraft || project.archivedAt ? <View className="mb-4">{stateBanner}</View> : null}
          <ProjectIntro project={project} />

          {project.shippedAt ? (
            <PressableScale onPress={() => router.push(`/showcase/${project.id}`)} to={0.99} accessibilityLabel="View the showcase">
              <View className="mt-3 rounded-[14px] border border-live/30 bg-live/10 px-4 py-3">
                <Text variant="caption" className="font-semibold text-live">Shipped {timeAgo(project.shippedAt)}</Text>
                {project.shippedNote ? <Text variant="soft" className="mt-1 text-[14px] leading-[20px]">{project.shippedNote}</Text> : null}
                <Text variant="strong" className="mt-1.5 text-[13px]">View the showcase →</Text>
              </View>
            </PressableScale>
          ) : null}

          <View className="mt-4 flex-row items-center gap-5">
            <View className="flex-row items-center gap-1.5"><Users size={16} color={colors.faint} /><Text variant="meta" className="text-[13px]">{project.team.length} {project.team.length === 1 ? 'member' : 'members'}</Text></View>
            <View className="flex-row items-center gap-1.5"><Clock size={16} color={colors.faint} /><Text variant="meta" className="text-[13px]">Started {started} ago</Text></View>
          </View>

          <View className="mt-3 flex-row flex-wrap items-center gap-x-4 gap-y-1">
            <HealthBadge project={project} withReason />
            {mom.updates30 > 0 ? <Text variant="meta" className="text-[13px]">{mom.updates30} update{mom.updates30 === 1 ? '' : 's'} this month</Text> : null}
            {mom.totalMilestones > 0 ? <Text variant="meta" className="text-[13px]">{mom.shipped}/{mom.totalMilestones} milestones</Text> : null}
          </View>

          <View style={roomy ? { flexDirection: 'row', gap: 32, alignItems: 'flex-start' } : undefined}>
          <View style={roomy ? { flex: 1, minWidth: 0 } : undefined}>
          <View className="mt-5"><UnderlineTabs value={tab} onChange={setTab} tabs={tabs} /></View>

          <View className="mt-5 gap-7">
            {tab === 'overview' && (
              <>
                {project.mvpIn || project.mvpOut || project.sprintEndsOn ? (
                  <View className="gap-3 rounded-[16px] border border-line bg-surface p-4">
                    <View className="flex-row items-baseline justify-between"><Text variant="section" className="text-[17px]">The plan</Text>{!project.shippedAt && project.sprintEndsOn ? <Text variant="meta" className="text-[13px]">{project.sprintStartedAt ? `Sprint ends ${endLabel(project.sprintEndsOn)} · ${sprintStatus(project.sprintEndsOn)}` : `${plannedDays(project)}-day sprint · starts when the team is ready`}</Text> : null}</View>
                    {project.mvpIn ? <View className="gap-1"><Text variant="label">In V1</Text><Text variant="soft" className="text-[14.5px] leading-[21px]">{project.mvpIn}</Text></View> : null}
                    {project.mvpOut ? <View className="gap-1"><Text variant="label">Out of scope</Text><Text variant="soft" className="text-[14.5px] leading-[21px]">{project.mvpOut}</Text></View> : null}
                  </View>
                ) : null}
                <ShowcaseGallery project={project} isOwner={isOwner} />
                {project.githubUrl ? <GithubRepoPanel url={project.githubUrl} /> : null}
                {project.shippedAt ? <ShippedCaseStudy project={project} /> : null}
                {!project.shippedAt ? <ProjectPulse project={project} /> : null}
                <TeamList project={project} users={users} meId={me.id} vouch={{ state: vouchState, onVouch: setVouchTarget }}
                  /* owners get a small manage menu on other members */ />
                {isOwner && project.team.length > 1 ? (
                  <View className="-mt-4 flex-row flex-wrap gap-2">
                    {project.team.filter((t) => t.userId !== me.id).map((t) => {
                      const u = users.find((x) => x.id === t.userId);
                      return u ? <PressableScale key={u.id} onPress={() => manageMember(u.id, u.name)} hitSlop={6} haptic={false}><Text variant="caption" className="text-[12.5px] text-ink">Manage {u.name.split(' ')[0]}</Text></PressableScale> : null;
                    })}
                  </View>
                ) : null}

                <View className="gap-3">
                  <Text variant="section" className="text-[17px]">Roles Needed</Text>
                  {openRoles.length === 0 ? (
                    <Text variant="soft" className="text-[14px]">No open roles right now.</Text>
                  ) : (
                    <View className="gap-2.5">
                      {openRoles.map((r) => {
                        const mine = myLive.find((a) => a.roleId === r.id);
                        return (
                          <RoleRow key={r.id} role={r} project={project} action={
                            mine ? <StatusBadge status={mine.status} /> : applyable.some((a) => a.id === r.id) ? (
                              <PressableScale onPress={() => router.push(`/apply/${project.id}?role=${r.id}`)} to={0.94}><View className="h-9 justify-center rounded-[10px] bg-ink px-3.5"><Text variant="strong" className="text-[13px] font-semibold text-white">Apply</Text></View></PressableScale>
                            ) : undefined
                          } />
                        );
                      })}
                    </View>
                  )}
                  {!isMember && !isOwner && applyable.length > 0 && (me.skills.length > 0 || me.interests.length > 0) ? (
                    <TeamFit person={me} project={project} role={bestRole(project, me, applications)} self />
                  ) : null}
                  {closed ? <Text variant="caption">Recruitment is closed for now.</Text> : dormant && !isMember ? <Text variant="caption">This project is dormant and isn’t taking applications.</Text> : null}
                </View>

                <View className="gap-3">
                  <Text variant="section" className="text-[17px]">Collaboration</Text>
                  <CollabCard project={project} owner={owner} me={me} />
                </View>

                {project.githubUrl || project.demoUrl || project.figmaUrl || project.discordUrl ? (
                  <View className="gap-2.5">
                    <Text variant="section" className="text-[17px]">Links</Text>
                    {[{ url: project.githubUrl, Icon: GitBranch }, { url: project.figmaUrl, Icon: PenTool }, { url: project.discordUrl, Icon: MessagesSquare }, { url: project.demoUrl, Icon: Globe }].filter((l) => l.url).map((l) => (
                      <PressableScale key={l.url} onPress={() => openUrl(l.url!)} to={0.985}>
                        <View className="flex-row items-center gap-3 rounded-[16px] border border-line bg-surface p-3.5">
                          <l.Icon size={18} color={colors.mute} /><Text variant="strong" className="flex-1 text-[14px]" numberOfLines={1}>{l.url!.replace(/^https?:\/\//, '')}</Text><ExternalLink size={16} color={colors.faint} />
                        </View>
                      </PressableScale>
                    ))}
                  </View>
                ) : null}

                {isOwner ? <><TeamComposition project={project} meId={me.id} /><SuggestedTeammates items={suggested} /></> : null}
                <SimilarProjects projects={similar} />
              </>
            )}

            {tab === 'updates' && (
              <View className="gap-3">
                {isMember ? <Button label="Post an update" full icon={<Plus size={16} color={colors.onInk} />} onPress={() => setUpdateOpen(true)} /> : null}
                {project.updates.length === 0 ? (
                  <View className="rounded-[16px] border border-dashed border-line p-5"><Text variant="strong">No updates yet</Text><Text variant="meta" className="mt-0.5">{isMember ? 'Post the first one.' : 'The team hasn’t posted anything yet.'}</Text></View>
                ) : (
                  [...announcements, ...regular].map((u) => {
                    const a = users.find((x) => x.id === u.authorId);
                    return (
                      <View key={u.id} className={`rounded-[16px] border bg-surface p-4 ${u.isAnnouncement ? 'border-ink/20' : 'border-line'}`}>
                        {u.isAnnouncement ? <View className="mb-2.5 flex-row items-center gap-1.5"><Pin size={14} color={colors.ink} /><Text variant="caption" className="text-[12px] font-semibold uppercase tracking-wide text-ink">Announcement</Text></View> : null}
                        <View className="flex-row items-center gap-3">
                          {a ? <Avatar user={a} size={34} /> : null}
                          <View className="flex-1"><Text variant="strong" numberOfLines={1}>{a?.name ?? 'Team member'}</Text><Text variant="caption" className="mt-0.5">{timeAgo(u.createdAt)}</Text></View>
                        </View>
                        {u.title ? <Text variant="heading" className="mt-3 text-[16px]">{u.title}</Text> : null}
                        <Text variant="body" className="mt-2 text-[14.5px] leading-[21px] text-[#2C2B28]">{u.body}</Text>
                        {isMember ? <UpdateReplies updateId={u.id} projectId={project.id} replies={replies.data?.[u.id] ?? []} team={teamUsers} meId={me.id} ownerId={project.ownerId} /> : null}
                      </View>
                    );
                  })
                )}
              </View>
            )}

            {tab === 'progress' && <MilestoneList project={project} canToggle={isOwner} onToggle={toggleMilestone} isMember={isMember} meId={me.id} users={users} />}
            {tab === 'progress' && <ProjectTimeline projectId={project.id} users={users} />}
          </View>
          </View>
          </View>
        </View>
      </ScrollView>

      {bottom && !(roomy && applyable.length > 0) ? (
        <View style={[{ paddingBottom: Math.max(insets.bottom, 14) }, bar]} className="absolute bottom-0 left-0 right-0 border-t border-line bg-bg px-5 pt-3">
          <Button label={bottom.label} full onPress={bottom.onPress} />
        </View>
      ) : null}

      <VouchSheet projectId={project.id} projectName={project.name} target={users.find((u) => u.id === vouchTarget)} role={project.team.find((t) => t.userId === vouchTarget)?.role} visible={!!vouchTarget} onClose={() => setVouchTarget(null)} />
      {isMember && !isOwner ? <LeaveSheet visible={leaveOpen} onClose={() => setLeaveOpen(false)} projectId={project.id} projectName={project.name} onLeft={() => { void actions.refresh(); toast.show({ title: 'You left the project' }); router.back(); }} /> : null}
      {!isOwner ? <ReportSheet visible={reportOpen} onClose={() => setReportOpen(false)} kind="project" targetId={project.id} personId={project.ownerId} label="this project" /> : null}
      <ShipSheet project={project} users={users} visible={shipOpen} onClose={() => setShipOpen(false)} />
      <UpdateSheet projectId={project.id} projectName={project.name} canAnnounce={isOwner} visible={updateOpen} onClose={() => setUpdateOpen(false)} />
    </View>
  );
}
