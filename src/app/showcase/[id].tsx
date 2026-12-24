import { useProjectGithub, type MemberGithub } from '@/lib/githubAuth';
import { router, useLocalSearchParams } from 'expo-router';
import { BadgeCheck, ExternalLink, GitBranch, PlayCircle, Rocket, Share2, ShieldCheck } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { Share } from '@/lib/share';
import { Alert } from '@/lib/alert';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ProjectTile } from '@/components/ProjectListCard';
import { ProjectTimeline } from '@/components/ProjectTimeline';
import { ShowcaseGallery } from '@/components/ShowcaseGallery';
import { BUILT_MAX } from '@/components/ShipSheet';
import { Avatar } from '@/components/ui/Avatar';
import { BackButton } from '@/components/ui/BackButton';
import { Button } from '@/components/ui/Button';
import { CoverArt } from '@/components/ui/CoverArt';
import { EmptyState } from '@/components/ui/EmptyState';
import { Field } from '@/components/ui/Field';
import { InlineBanner } from '@/components/ui/InlineBanner';
import { PressableScale } from '@/components/ui/PressableScale';
import { Sheet } from '@/components/ui/Sheet';
import { Skeleton } from '@/components/ui/Skeleton';
import { Text } from '@/components/ui/Text';
import { friendlyMessage } from '@/lib/errors';
import { success, warn } from '@/lib/haptics';
import { openUrl } from '@/lib/links';
import { showcaseShareText, useShowcase, type ShowcaseMember } from '@/lib/showcase';
import { EVIDENCE } from '@/lib/sprint';
import { actions, useStore } from '@/lib/store';
import { colors } from '@/theme';
import type { User } from '@/types';
import { usePage, usePageTitle, useShell } from '@/lib/layout';
import { ShowcaseHero } from '@/components/ShowcaseHero';

import { pick } from '@/theme/scheme';
const fmt = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' });

function Label({ children }: { children: string }) { return <Text variant="label" className="px-1">{children}</Text>; }

function LinkButton({ icon, label, url }: { icon: ReactNode; label: string; url: string }) {
  return (
    <PressableScale onPress={() => openUrl(url)} to={0.96} accessibilityLabel={`Open ${label}`}>
      <View className="h-10 flex-row items-center gap-2 rounded-[10px] border border-line bg-surface px-3.5">{icon}<Text variant="strong" className="text-[13.5px]">{label}</Text></View>
    </PressableScale>
  );
}

/** One teammate: their role, the Verified Builder badge, and the work teammates acknowledged, each with its evidence link. */
function MemberCard({ m, user, first, users, gh }: { m: ShowcaseMember; user?: User; first: boolean; users: User[]; gh?: MemberGithub }) {
  return (
    <View className={`gap-3 p-4 ${first ? '' : 'border-t border-line'}`}>
      <PressableScale onPress={() => user && router.push(`/u/${user.id}`)} disabled={!user} to={0.99} haptic={false}>
        <View className="flex-row items-center gap-3">
          {user ? <Avatar user={user} size={40} /> : <View className="h-10 w-10 rounded-full bg-raised" />}
          <View className="flex-1">
            <Text variant="strong" className="text-[15px] font-semibold" numberOfLines={1}>{user?.name ?? 'Former teammate'}</Text>
            <Text variant="caption" className="text-[12.5px]">{m.isOwner ? 'Founder' : m.role || 'Team member'}{m.tasksDone ? ` · ${m.tasksDone} task${m.tasksDone === 1 ? '' : 's'} done` : ''}</Text>
          </View>
          {m.badge ? <View className="flex-row items-center gap-1 rounded-md bg-liveSoft px-2 py-1"><ShieldCheck size={12} color={pick('#245E3D', '#9AD9B2')} /><Text variant="strong" className="text-[12px] font-semibold text-liveInk">Verified</Text></View> : null}
        </View>
      </PressableScale>
      {m.milestones.length ? <Text variant="caption" className="text-[12.5px]">Delivered: {m.milestones.join(', ')}</Text> : null}
      {gh?.login ? (
        <View accessibilityLabel={`GitHub @${gh.login}: ${gh.verifiedContributions} contributions verified on GitHub, ${gh.prsMerged} pull requests merged, ${gh.commits} commits`} className="flex-row items-center gap-1.5">
          <BadgeCheck size={14} color={colors.live} />
          <Text variant="caption" className="text-[12.5px]"><Text variant="strong" className="text-[12.5px]">GitHub @{gh.login}</Text>{` · ${gh.verifiedContributions} verified on GitHub · ${gh.prsMerged} PRs merged · ${gh.commits >= 100 ? '100+' : gh.commits} commits`}</Text>
        </View>
      ) : null}
      {m.accomplishments.length ? (
        <View className="gap-2">
          {m.accomplishments.map((a, i) => (
            <View key={i} className="gap-1 rounded-[10px] bg-bg p-3">
              <Text variant="body" className="text-[14px] leading-[19px] text-ink">{a.summary}</Text>
              {a.myPart ? <Text variant="caption" className="text-[12.5px]">Their part: {a.myPart}</Text> : null}
              {a.acknowledgedBy ? <Text variant="caption" className="text-[12px]">Acknowledged by {users.find((u) => u.id === a.acknowledgedBy)?.name ?? 'a teammate'}{a.acknowledgedAt ? ` · ${new Date(a.acknowledgedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}` : ''}</Text> : null}
              {a.url ? <PressableScale onPress={() => openUrl(a.url)} hitSlop={6} haptic={false}><Text variant="strong" className="text-[12px] text-ink">{a.evidence ? `Open ${EVIDENCE[a.evidence].label.toLowerCase()}` : 'Open evidence'} ↗</Text></PressableScale> : null}
            </View>
          ))}
        </View>
      ) : <Text variant="caption" className="text-[12.5px]">No acknowledged contributions recorded.</Text>}
    </View>
  );
}

/**
 * The public showcase of a shipped project: the goal, what the team actually built, screenshots and demo, links, technologies,
 * and every member with their verified accomplishments. Built to be shared outside Assembly.
 */
export default function Showcase() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  // Browser layout (no-ops on phones): centred page width.
  const body = usePage('reading', false);
  const { desktop } = useShell();
  const me = useStore((s) => s.me);
  const users = useStore((s) => s.users);
  const project = useStore((s) => s.projects.find((p) => p.id === id));
  usePageTitle(project ? `${project.name} · Showcase` : 'Showcase');
  const q = useShowcase(id, !!project?.shippedAt);
  const github = useProjectGithub(id, !!project?.shippedAt);
  const [editOpen, setEditOpen] = useState(false);

  if (!project || !project.shippedAt) {
    return (
      <View className="flex-1 bg-bg px-5" style={{ paddingTop: insets.top + 8 }}>
        <BackButton />
        <EmptyState icon={Rocket} title={project ? 'Not shipped yet' : 'Project not found'} body={project ? 'The showcase appears once the team ships.' : 'It may have been removed.'} actionLabel={project ? 'Open the project' : 'Back'} onAction={() => (project ? router.replace(`/project/${project.id}`) : router.back())} />
      </View>
    );
  }
  const members = q.data ?? [];
  const isOwner = project.ownerId === me.id;
  const onTeam = members.some((m) => m.userId === me.id);
  const share = async () => {
    try { await Share.share({ message: showcaseShareText(project, members, users, onTeam ? me.id : undefined) }); } catch { /* the person closed the share sheet */ }
  };

  return (
    <View className="flex-1 bg-bg">
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[{ paddingBottom: insets.bottom + 40 }, body]}>
        {desktop ? (
          <View className="gap-7 px-5 pt-8">
            <ShowcaseHero project={project} members={members} users={users} onShare={share} onOpenProject={() => router.push(`/project/${project.id}`)} />
            {q.error ? <InlineBanner message={friendlyMessage(q.error)} actionLabel="Retry" onAction={() => q.refetch()} /> : null}
            <View className="gap-2.5">
              <Label>What the team built</Label>
              <View className="gap-2 rounded-[14px] border border-line bg-surface p-4">
                {project.shippedBuilt ? <Text variant="body" className="text-[15px] leading-[22px] text-ink">{project.shippedBuilt}</Text>
                  : <Text variant="caption" className="text-[13px]">{isOwner ? 'Describe what you actually built, next to the original goal.' : 'The founder hasn’t written this yet.'}</Text>}
                {isOwner ? <View className="self-start"><Button label={project.shippedBuilt ? 'Edit' : 'Write it'} size="sm" variant="secondary" onPress={() => setEditOpen(true)} /></View> : null}
              </View>
            </View>
            <ShowcaseGallery project={project} isOwner={isOwner} />
            <ProjectTimeline projectId={project.id} users={users} />
            <Text variant="caption" className="px-1 text-[12px]">Accomplishments are self-reported with a link to the work, and shown only once a teammate acknowledged them. Assembly doesn’t check external work itself.</Text>
          </View>
        ) : (<>
        <View>
          <CoverArt category={project.category} name={project.name} uri={project.coverUrl} height={200} radius={0} />
          <View style={{ position: 'absolute', top: insets.top + 8, left: 20, right: 20 }} className="flex-row items-center justify-between">
            <BackButton />
            <PressableScale onPress={share} to={0.92} accessibilityLabel="Share showcase">
              <View className="h-10 w-10 items-center justify-center rounded-full border border-line bg-surface"><Share2 size={18} color={colors.ink} /></View>
            </PressableScale>
          </View>
        </View>

        <View className="gap-7 px-5 pt-5">
          <View className="gap-3">
            <View className="flex-row items-center gap-3">
              <ProjectTile project={project} size={48} dark />
              <View className="flex-1">
                <Text variant="display" className="text-[26px] leading-[30px] tracking-tight" numberOfLines={2}>{project.name}</Text>
                <Text variant="label" className="mt-1 text-[12px] text-live">● Shipped {fmt(project.shippedAt)}</Text>
              </View>
            </View>
            {project.shippedNote ? <Text variant="body" className="text-[16px] leading-[23px] text-ink">{project.shippedNote}</Text> : null}
            <View className="flex-row flex-wrap gap-2">
              {project.demoUrl ? <LinkButton icon={<ExternalLink size={15} color={colors.ink} />} label="Live product" url={project.demoUrl} /> : null}
              {project.githubUrl ? <LinkButton icon={<GitBranch size={15} color={colors.ink} />} label="Code" url={project.githubUrl} /> : null}
              {project.demoVideoUrl ? <LinkButton icon={<PlayCircle size={15} color={colors.ink} />} label="Demo video" url={project.demoVideoUrl} /> : null}
            </View>
            {onTeam ? <Button label="Share my work on this" variant="secondary" icon={<Share2 size={15} color={colors.ink} />} onPress={share} /> : null}
          </View>

          <View className="gap-2.5">
            <Label>The goal</Label>
            <View className="gap-2 rounded-[14px] border border-line bg-surface p-4">
              <Text variant="body" className="text-[15px] leading-[22px] text-ink">{project.tagline}</Text>
              {project.mvpIn ? <Text variant="caption" className="text-[13px] leading-[18px]">Version 1 set out to include: {project.mvpIn}</Text> : null}
            </View>
          </View>

          <View className="gap-2.5">
            <Label>What the team built</Label>
            <View className="gap-2 rounded-[14px] border border-line bg-surface p-4">
              {project.shippedBuilt ? <Text variant="body" className="text-[15px] leading-[22px] text-ink">{project.shippedBuilt}</Text>
                : <Text variant="caption" className="text-[13px]">{isOwner ? 'Describe what you actually built, next to the original goal.' : 'The founder hasn’t written this yet.'}</Text>}
              {isOwner ? <View className="self-start"><Button label={project.shippedBuilt ? 'Edit' : 'Write it'} size="sm" variant="secondary" onPress={() => setEditOpen(true)} /></View> : null}
            </View>
          </View>

          <ShowcaseGallery project={project} isOwner={isOwner} />

          {project.techStack.length ? (
            <View className="gap-2.5">
              <Label>Built with</Label>
              <View className="flex-row flex-wrap gap-1.5">{project.techStack.map((t) => <View key={t} className="rounded-[7px] bg-raised px-2.5 py-[5px]"><Text variant="strong" className="text-[12.5px]">{t}</Text></View>)}</View>
            </View>
          ) : null}

          <View className="gap-2.5">
            <Label>The team and what each person did</Label>
            {q.error ? <InlineBanner message={friendlyMessage(q.error)} actionLabel="Retry" onAction={() => q.refetch()} /> : null}
            {q.isLoading ? <View className="gap-2">{[0, 1].map((i) => <Skeleton key={i} height={90} radius={14} />)}</View> : members.length ? (
              <View className="overflow-hidden rounded-[14px] border border-line bg-surface">
                {members.map((m, i) => <MemberCard key={m.userId} m={m} user={users.find((u) => u.id === m.userId)} first={i === 0} users={users} gh={github.data?.get(m.userId)} />)}
              </View>
            ) : !q.error ? <Text variant="caption" className="px-1">The team list isn’t available yet.</Text> : null}
            <Text variant="caption" className="px-1 text-[12px]">Accomplishments are self-reported with a link to the work, and shown only once a teammate acknowledged them; you can see who did. Assembly doesn’t check external work itself.</Text>
          </View>

          <ProjectTimeline projectId={project.id} users={users} />

          <PressableScale onPress={() => router.push(`/project/${project.id}`)} haptic={false}><Text variant="strong" className="text-center text-[13.5px]">Open the project page →</Text></PressableScale>
        </View>
        </>)}
      </ScrollView>
      {isOwner ? <EditShowcaseSheet key={editOpen ? 'open' : 'closed'} projectId={project.id} note={project.shippedNote ?? ''} built={project.shippedBuilt ?? ''} visible={editOpen} onClose={() => setEditOpen(false)} /> : null}
    </View>
  );
}

function EditShowcaseSheet({ projectId, note, built, visible, onClose }: { projectId: string; note: string; built: string; visible: boolean; onClose: () => void }) {
  const [n, setN] = useState(note); const [b, setB] = useState(built); const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try { await actions.updateShowcase(projectId, n.trim(), b); success(); onClose(); }
    catch (e) { warn(); Alert.alert('Couldn’t save', friendlyMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Sheet visible={visible} onClose={onClose} title="Edit the showcase">
      <View className="gap-4">
        <Field label="What you shipped, and who it's for" multiline value={n} onChangeText={setN} maxLength={280} counter={280} />
        <Field label="What the team actually built" help="The features that made it into the product." multiline value={b} onChangeText={setB} maxLength={BUILT_MAX} counter={BUILT_MAX} />
        <Button label={busy ? 'Saving…' : 'Save'} full disabled={busy || !n.trim()} onPress={save} />
      </View>
    </Sheet>
  );
}
