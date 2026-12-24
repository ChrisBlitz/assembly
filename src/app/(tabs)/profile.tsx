import { router } from 'expo-router';
import { Bell, Bookmark, Briefcase, ChevronRight, GitBranch, Pencil, TrendingUp, Rocket, Settings, Share2, ShieldCheck } from 'lucide-react-native';
import { useMemo, useState, type ReactNode } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ContributionsList } from '@/components/Contributions';
import { GithubWork } from '@/components/GithubWork';
import { ProfileWeb } from '@/components/ProfileWeb';
import { PastProjectCard } from '@/components/PastProjectCard';
import { TrackRecord } from '@/components/TrackRecord';
import { ProjectRow } from '@/components/ProjectRow';
import { Avatar } from '@/components/ui/Avatar';
import { Chip } from '@/components/ui/Chip';
import { InlineBanner } from '@/components/ui/InlineBanner';
import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import { auth } from '@/lib/auth';
import { badgesOf, useBadges } from '@/lib/badges';
import { friendlyMessage } from '@/lib/errors';
import { initials } from '@/lib/format';
import { flag, localTime } from '@/lib/geo';
import { githubUsername } from '@/lib/github';
import { shareProfile } from '@/lib/portfolio';
import { creditFor, useTrust } from '@/lib/trust';
import { useNotifications } from '@/lib/notifications';
import { actions, useStore, useStoreStatus } from '@/lib/store';
import { colors } from '@/theme';
import { WEB_EXTRA } from '@/theme/webTokens';
import { openUrl } from '@/lib/links';
import { SERIF, usePage, usePageTitle, useShell } from '@/lib/layout';

function Stat({ value, label, first }: { value: string | number; label: string; first?: boolean }) {
  return (
    <View className={`flex-1 gap-1 px-2.5 py-3 ${first ? '' : 'border-l border-line'}`}>
      <Text variant="strong" className="text-[18px] font-semibold">{value}</Text>
      <Text variant="label" className="text-[12px] tracking-wide">{label}</Text>
    </View>
  );
}

function Row({ icon, title, subtitle, onPress, badge, first }: { icon: ReactNode; title: string; subtitle?: string; onPress: () => void; badge?: number; first?: boolean }) {
  return (
    <PressableScale onPress={onPress} to={0.99} haptic={false}>
      <View className={`min-h-[52px] flex-row items-center gap-3 px-3.5 py-2.5 ${first ? '' : 'border-t border-line'}`}>
        {icon}
        <View className="flex-1">
          <Text variant="strong" className="text-[15px] font-normal">{title}</Text>
          {subtitle ? <Text variant="caption" className="mt-0.5 text-[12px]">{subtitle}</Text> : null}
        </View>
        {badge ? <View className="min-w-[22px] items-center rounded-full bg-ink px-1.5 py-0.5"><Text variant="caption" className="text-[12px] font-bold text-white">{badge}</Text></View> : null}
        <ChevronRight size={17} color={colors.faint} />
      </View>
    </PressableScale>
  );
}

function Label({ children, right }: { children: string; right?: ReactNode }) {
  const { wide } = useShell(); // browsers: flush with the card edge
  return <View style={wide ? { paddingHorizontal: 0 } : undefined} className="flex-row items-center justify-between px-1"><Text variant="label">{children}</Text>{right}</View>;
}

/** Profile: who you are, four numbers, your activity, shipped work, the rest of your profile, then settings. */
export default function Profile() {
  const insets = useSafeAreaInsets();
  // Browser layout (no-ops on phones): centred page width.
  const head = usePage('wide');
  const { desktop } = useShell();
  const [tab, setTab] = useState<'overview' | 'contributions' | 'projects' | 'github'>('overview');
  usePageTitle('Profile');
  const me = useStore((s) => s.me);
  const projects = useStore((s) => s.projects);
  const { refreshError } = useStoreStatus();
  const { unread } = useNotifications();
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = async () => { setRefreshing(true); await actions.refresh(); setRefreshing(false); };
  const ghUser = githubUsername(me.github);
  const { contributions, confirmations, vouches } = useTrust();
  const shippedNames = useMemo(
    () => contributions.filter((c) => c.userId === me.id && c.shipped && creditFor(c, confirmations, projects.find((p) => p.id === c.projectId)?.ownerId).counts).map((c) => c.projectName),
    [contributions, confirmations, projects, me.id],
  );

  const current = useMemo(
    () => projects.filter((p) => p.ownerId === me.id || p.team.some((t) => t.userId === me.id)).sort((a, b) => b.lastActivityAt.localeCompare(a.lastActivityAt))
      .map((p) => ({ p, role: p.ownerId === me.id ? 'Founder' : p.team.find((t) => t.userId === me.id)?.role ?? 'Member' })),
    [projects, me.id],
  );

  const { badges } = useBadges();
  const verified = badgesOf(me.id, badges).length;
  const { projectCount } = useMemo(() => ({ projectCount: projects.filter((p) => p.ownerId === me.id || p.team.some((t) => t.userId === me.id)).length }), [projects, me.id]);

  // Browsers ≥1024px: the web design's Profile (ProfileWeb.web.tsx), same data. Phones never take this path.
  if (desktop) {
    return <ProfileWeb onShare={() => shareProfile(me, shippedNames, vouches.filter((v) => v.voucheeId === me.id).length)} onEdit={() => router.push('/edit-profile')} githubSlot={<GithubWork handle={me.github} featured={me.featuredRepos} />} />;
  }

  // Sections, in one column on phones and two on desktop browsers.
  const identityBlock = (
    <View style={desktop ? { paddingHorizontal: 0 } : undefined} className="gap-3.5 px-1">
        <View className="flex-row items-center gap-3.5">
          {me.avatarUrl ? <Avatar user={me} size={desktop ? 84 : 64} /> : (
            <View style={{ width: desktop ? 84 : 64, height: desktop ? 84 : 64 }} className="items-center justify-center rounded-full bg-ink"><Text variant="strong" className={`${desktop ? 'text-[28px]' : 'text-[22px]'} font-semibold text-white`}>{initials(me.name)}</Text></View>
          )}
          <View className="flex-1 gap-[3px]">
            <Text variant="strong" style={desktop ? [SERIF, { fontSize: 30, lineHeight: 34 }] : undefined} className={`${desktop ? 'text-[24px]' : 'text-[22px]'} font-semibold tracking-tight`} numberOfLines={2}>{me.name}</Text>
            <Text variant="label" className="text-[12px] normal-case tracking-normal" numberOfLines={1}>@{me.handle}{me.country ? ` · ${me.country}` : ''}</Text>
          </View>
          <PressableScale onPress={() => router.push('/edit-profile')} hitSlop={8} to={0.92} accessibilityLabel="Settings">
            <View className="h-10 w-10 items-center justify-center"><Settings size={21} color={colors.ink} /></View>
          </PressableScale>
        </View>
        {me.headline ? <Text variant="body" className="text-[14px] leading-[20px]">{me.headline}</Text> : null}
        <View className="flex-row flex-wrap gap-1.5">
          {(desktop ? [] : me.skills.slice(0, 3)).map((x) => <View key={x} className="rounded-[7px] bg-raised px-2.5 py-[5px]"><Text variant="strong" className="text-[12px]">{x}</Text></View>)}
          <View className="flex-row items-center gap-1.5 rounded-[7px] bg-liveSoft px-2.5 py-[5px]"><View className="h-1.5 w-1.5 rounded-full bg-liveInk" /><Text variant="strong" className="text-[12px] text-liveInk">{me.weeklyHours} h/wk available</Text></View>
        </View>
      </View>
  );
  const statsBlock = (
    <View className="mt-5 flex-row overflow-hidden rounded-[14px] border border-line bg-surface">
        <Stat first value={shippedNames.length} label="Shipped" />
        <Stat value={verified} label="Verified" />
        <Stat value={projectCount} label="Projects" />
      </View>
  );
  const shippedBlock = (
    <View className="mt-6 gap-2.5">
        <Label right={
          <View className="flex-row items-center gap-4">
            <PressableScale onPress={() => router.push(`/u/${me.id}`)} hitSlop={8} haptic={false}><Text variant="strong" className="text-[13px]">Public view</Text></PressableScale>
            <PressableScale onPress={() => shareProfile(me, shippedNames, vouches.filter((v) => v.voucheeId === me.id).length)} hitSlop={8} haptic={false} accessibilityLabel="Share profile"><Share2 size={16} color={colors.ink} /></PressableScale>
          </View>
        }>Shipped work</Label>
        {shippedNames.length > 0 ? <ContributionsList userId={me.id} filter="shipped" showcase limit={2} /> : (
          <View className="rounded-[14px] border border-dashed border-line p-4"><Text variant="strong">Ship something to feature it here</Text><Text variant="caption" className="mt-0.5 text-[12.5px]">Shipped projects with recorded work become your portfolio — verified, not self-reported.</Text></View>
        )}
      </View>
  );
  const skillsBlock = (
    <View className="mt-6">
        <View className="mb-2.5"><Label>Skills</Label></View>
        {me.skills.length ? (
          <View className="flex-row flex-wrap gap-2">{me.skills.map((s) => <Chip key={s} label={s} size="sm" />)}</View>
        ) : (
          <PressableScale onPress={() => router.push('/edit-profile')} to={0.985}>
            <View className="rounded-[16px] border border-dashed border-line p-4"><Text variant="strong" className="text-ink">Add your skills</Text><Text variant="meta" className="mt-0.5">They help teams find you.</Text></View>
          </PressableScale>
        )}
      </View>
  );
  const interestsBlock = (
    me.interests.length > 0 ? (
        <View className="mt-6">
          <View className="mb-2.5"><Label>Interests</Label></View>
          <View className="flex-row flex-wrap gap-2">{me.interests.map((s) => <Chip key={s} label={s} size="sm" active tone="accent" />)}</View>
        </View>
      ) : null
  );
  const factsBlock = (
    <View className="mt-6 rounded-[14px] border border-line bg-surface px-3.5">
        {[
          me.country ? ['Location', `${flag(me.country)} ${me.country}${me.timezone ? ` · ${localTime(me.timezone)}` : ''}`] : null,
          ['Availability', `${me.weeklyHours} hrs/week · ${me.experience === 'Any' ? 'Any level' : me.experience}`],
          me.languages.length ? ['Languages', me.languages.join(', ')] : null,
          me.university || me.degree ? ['Education', [me.university, me.degree].filter(Boolean).join(' · ')] : null,
        ].filter(Boolean).map((r, i, arr) => (
          <View key={(r as string[])[0]} className={`flex-row items-start justify-between gap-4 py-3 ${i < arr.length - 1 ? 'border-b border-line' : ''}`}>
            <Text variant="meta" className="text-[13.5px]">{(r as string[])[0]}</Text>
            <Text variant="strong" className="flex-1 text-right text-[14px]" numberOfLines={2}>{(r as string[])[1]}</Text>
          </View>
        ))}
      </View>
  );
  const trackBlock = (
    <View className="mt-6 gap-2.5">
        <Label>Track record</Label>
        <TrackRecord userId={me.id} />
        <ContributionsList userId={me.id} filter="other" />
      </View>
  );
  const githubBlock = (
    ghUser ? (
        <View className="mt-6 gap-2.5">
          <Label>GitHub</Label>
          <GithubWork handle={me.github} featured={me.featuredRepos} />
        </View>
      ) : null
  );
  const projectsBlock = (
    current.length > 0 ? (
        <View className="mt-6 gap-2.5">
          <Label>Projects</Label>
          {current.slice(0, 3).map(({ p, role }) => <ProjectRow key={p.id} project={p} role={role} />)}
          {current.length > 3 ? <PressableScale onPress={() => router.navigate('/applications')} hitSlop={8} haptic={false}><Text variant="strong" className="text-[13.5px] text-ink">See all {current.length}</Text></PressableScale> : null}
        </View>
      ) : null
  );
  const pastBlock = (
    me.pastProjects?.length ? (
        <View className="mt-6 gap-2.5">
          <Label>Past work</Label>
          {me.pastProjects.map((pp) => <PastProjectCard key={pp.id} item={pp} />)}
        </View>
      ) : null
  );
  const aboutBlock = (
    me.bio ? (
        <View className="mt-6">
          <View className="mb-2"><Label>About</Label></View>
          <Text variant="soft" className="text-[14.5px] leading-[21px]">{me.bio}</Text>
        </View>
      ) : null
  );
  const settingsBlock = (
    <View className="mt-6 gap-2.5">
        <Label>Settings</Label>
        <View className="overflow-hidden rounded-[14px] border border-line bg-surface">
          <Row first icon={<Pencil size={19} color={colors.mute} />} title="Edit Profile" onPress={() => router.push('/edit-profile')} />
          <Row icon={<Briefcase size={19} color={colors.mute} />} title="Your Projects" onPress={() => router.navigate('/applications')} />
          <Row icon={<TrendingUp size={19} color={colors.mute} />} title="My progress" subtitle="Tasks, deadlines and what you’ve shipped" onPress={() => router.push('/progress')} />
          <Row icon={<Rocket size={19} color={colors.mute} />} title="Demo Day" subtitle="Finished projects built here" onPress={() => router.push('/shipped')} />
          <Row icon={<Bookmark size={19} color={colors.mute} />} title="Saved & recently viewed" onPress={() => router.push('/library')} />
          <Row icon={<GitBranch size={19} color={colors.mute} />} title="GitHub" subtitle={ghUser ? `@${ghUser} · open profile` : 'Connect your account'} onPress={() => (ghUser ? openUrl(`https://github.com/${ghUser}`) : router.push('/github-sync'))} />
          <Row icon={<Bell size={19} color={colors.mute} />} title="Notifications" subtitle={unread ? `${unread} unread` : undefined} badge={unread || undefined} onPress={() => router.navigate('/inbox')} />
          <Row icon={<Settings size={19} color={colors.mute} />} title="Settings" onPress={() => router.push('/edit-profile')} />
          <PressableScale onPress={() => auth.signOut()} haptic={false} to={0.99}>
            <View className="h-[52px] justify-center border-t border-line px-3.5"><Text variant="strong" className="text-[15px] font-normal text-danger">Log out</Text></View>
          </PressableScale>
        </View>
      </View>
  );

  return (
    <ScrollView className="flex-1 bg-bg" showsVerticalScrollIndicator={false}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.mute} />}
      contentContainerStyle={[{ paddingTop: insets.top + 8, paddingHorizontal: 16, paddingBottom: 32 }, head]}>
      {refreshError ? <View className="mb-3"><InlineBanner message={friendlyMessage(refreshError)} actionLabel="Retry" onAction={onRefresh} /></View> : null}

      {desktop ? (
        // Desktop (web design): a portfolio header, then the proof (left) beside the trust column (right).
        <View style={{ gap: 28 }}>
          <View className="flex-row items-start gap-6">
            <View style={{ width: 88, height: 88, backgroundColor: WEB_EXTRA.borderStrong }} className="items-center justify-center rounded-full">
              {me.avatarUrl ? <Avatar user={me} size={88} /> : <Text variant="strong" style={[SERIF, { fontSize: 32, color: colors.ink }]}>{initials(me.name)}</Text>}
            </View>
            <View className="flex-1 gap-2">
              <View className="flex-row flex-wrap items-center gap-3">
                <Text variant="display" style={[SERIF, { fontSize: 40, lineHeight: 46 }]} numberOfLines={2}>{me.name}</Text>
                {verified > 0 ? <View className="flex-row items-center gap-1.5 rounded-full bg-ink px-3 py-1"><ShieldCheck size={13} color={colors.onInk} /><Text variant="strong" className="text-[12.5px] font-semibold text-white">Verified Builder</Text></View> : null}
              </View>
              {me.headline ? <Text variant="body" className="text-[16px] leading-[23px]">{me.headline}</Text> : null}
              <View className="flex-row flex-wrap items-center gap-x-5 gap-y-1.5">
                {me.country ? <Text variant="caption" className="text-[13px]">{flag(me.country)} {me.country}{me.timezone ? ` · ${localTime(me.timezone)}` : ''}</Text> : null}
                {me.languages.length ? <Text variant="caption" className="text-[13px]">{me.languages.join(', ')}</Text> : null}
                <Text variant="caption" className="text-[13px]">{me.weeklyHours} h/week available · {me.experience === 'Any' ? 'Any level' : me.experience}</Text>
                {ghUser ? <Text variant="caption" className="text-[13px]">github.com/{ghUser}</Text> : null}
              </View>
            </View>
            <View className="flex-row gap-2.5">
              <PressableScale onPress={() => shareProfile(me, shippedNames, vouches.filter((v) => v.voucheeId === me.id).length)} to={0.97}><View className="h-10 flex-row items-center gap-2 rounded-lg border border-line bg-surface px-4"><Share2 size={15} color={colors.ink} /><Text variant="strong" className="text-[13.5px] font-medium">Share portfolio</Text></View></PressableScale>
              <PressableScale onPress={() => router.push('/edit-profile')} to={0.97}><View className="h-10 flex-row items-center gap-2 rounded-lg border border-line bg-surface px-4"><Pencil size={14} color={colors.ink} /><Text variant="strong" className="text-[13.5px] font-medium">Edit</Text></View></PressableScale>
            </View>
          </View>

          <View className="flex-row gap-6 border-b border-line">
            {(['overview', 'contributions', 'projects', ...(ghUser ? ['github'] : [])] as const).map((t) => (
              <PressableScale key={t} onPress={() => setTab(t as typeof tab)} haptic={false} to={0.98} accessibilityLabel={t}>
                <View style={{ borderBottomWidth: 2, borderBottomColor: tab === t ? colors.ink : 'transparent', paddingVertical: 10, marginBottom: -1 }}>
                  <Text variant="strong" className={`text-[14px] capitalize ${tab === t ? 'font-semibold text-ink' : 'font-normal text-faint'}`}>{t}</Text>
                </View>
              </PressableScale>
            ))}
          </View>

          {tab === 'contributions' ? <View style={{ maxWidth: 820 }}>{shippedBlock}{trackBlock}</View>
            : tab === 'projects' ? <View style={{ maxWidth: 820 }}>{projectsBlock}{pastBlock}</View>
            : tab === 'github' ? <View style={{ maxWidth: 820 }}>{githubBlock}</View>
            : (
            <View style={{ flexDirection: 'row', gap: 32, alignItems: 'flex-start' }}>
              <View style={{ flex: 1, minWidth: 0, marginTop: -24 }}>{aboutBlock}{shippedBlock}{projectsBlock}{pastBlock}</View>
              <View style={{ width: 340, gap: 16, marginTop: -24 }}>
                <View className="mt-6 gap-2 rounded-xl border border-line bg-surface p-5">
                  <Text variant="label">Track record</Text>
                  <View className="flex-row flex-wrap gap-y-4">
                    {[['Projects joined', projectCount], ['Shipped', shippedNames.length], ['Verified', verified], ['Vouches', vouches.filter((v) => v.voucheeId === me.id).length]].map(([l, v]) => (
                      <View key={l as string} style={{ width: '50%' }}><Text variant="display" style={[SERIF, { fontSize: 26, lineHeight: 30 }]}>{v}</Text><Text variant="caption" className="text-[12.5px]">{l}</Text></View>
                    ))}
                  </View>
                  <Text variant="caption" className="text-[12px] leading-[16px]">Recorded from real team activity. Shipped counts only work with recorded contributions.</Text>
                </View>
                {verified > 0 ? <View className="gap-2 rounded-xl border border-line bg-surface p-5"><View className="flex-row items-center gap-2"><ShieldCheck size={16} color={colors.ink} /><Text variant="strong" className="text-[15px] font-semibold">Verified Builder</Text></View><Text variant="caption" className="text-[12.5px] leading-[17px]">Earned after seven days on a team and one contribution acknowledged by another teammate.</Text></View> : null}
                {ghUser ? <View className="gap-2 rounded-xl border border-line bg-surface p-5"><Text variant="label">GitHub</Text><Text variant="strong" className="text-[14.5px] font-semibold">@{ghUser}</Text><PressableScale onPress={() => setTab('github')} haptic={false}><Text variant="strong" className="text-[13px] underline">See activity</Text></PressableScale></View> : null}
                <View className="gap-4 rounded-xl border border-line bg-surface p-5">
                  {!me.skills.length ? <PressableScale onPress={() => router.push('/edit-profile')} to={0.985}><View className="gap-0.5"><Text variant="label">Skills</Text><Text variant="strong" className="text-[14px] text-ink">Add your skills</Text><Text variant="caption" className="text-[12.5px]">They help teams find you.</Text></View></PressableScale> : null}
                  {me.skills.length ? <View className="gap-2"><Text variant="label">Skills</Text><View className="flex-row flex-wrap gap-1.5">{me.skills.map((x) => <View key={x} className="rounded-md border border-line px-2.5 py-1"><Text variant="strong" className="text-[12.5px] font-medium">{x}</Text></View>)}</View></View> : null}
                  {me.interests.length ? <View className="gap-2"><Text variant="label">Interests</Text><View className="flex-row flex-wrap gap-1.5">{me.interests.map((x) => <View key={x} style={{ backgroundColor: WEB_EXTRA.sunken }} className="rounded-md px-2.5 py-1"><Text variant="strong" className="text-[12.5px] font-medium">{x}</Text></View>)}</View></View> : null}
                </View>
                {me.university || me.degree ? <View className="gap-1.5 rounded-xl border border-line bg-surface p-5"><Text variant="label">Education</Text><Text variant="strong" style={[SERIF, { fontSize: 17 }]}>{me.university || me.degree}</Text>{me.university && me.degree ? <Text variant="caption" className="text-[13px]">{me.degree}</Text> : null}</View> : null}
                {settingsBlock}
              </View>
            </View>
          )}
        </View>
      ) : (
        <>{identityBlock}{statsBlock}{shippedBlock}{skillsBlock}{interestsBlock}{factsBlock}{trackBlock}{githubBlock}{projectsBlock}{pastBlock}{aboutBlock}{settingsBlock}</>
      )}
    </ScrollView>
  );
}
