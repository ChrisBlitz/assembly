import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { BadgeCheck, MoreHorizontal, PenTool, Share2, UserX } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Alert } from '@/lib/alert';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ContributionsList, VouchesList } from '@/components/Contributions';
import { ReportSheet } from '@/components/ReportSheet';
import { GithubWork } from '@/components/GithubWork';
import { PastProjectCard } from '@/components/PastProjectCard';
import { Avatar } from '@/components/ui/Avatar';
import { BackButton } from '@/components/ui/BackButton';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { EmptyState } from '@/components/ui/EmptyState';
import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import { flag } from '@/lib/geo';
import { githubUsername } from '@/lib/github';
import { openUrl } from '@/lib/links';
import { BADGES, badgesOf, useBadges } from '@/lib/badges';
import { figmaHandle, figmaLink, proofOfWork } from '@/lib/proofOfWork';
import { shareProfile } from '@/lib/portfolio';
import { useBlocks } from '@/lib/safety';
import { friendlyMessage } from '@/lib/errors';
import { useStore } from '@/lib/store';
import { creditFor, useTrust } from '@/lib/trust';
import { colors } from '@/theme';
import { MessageButton } from '@/components/MessageButton';
import { usePage, usePageTitle } from '@/lib/layout';

/** A person’s portfolio: shipped work first, backed by verified contributions and teammate vouches. */
export default function PublicProfile() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  // Browser layout (no-ops on phones): centred page width.
  const body = usePage('reading', false);
  const me = useStore((s) => s.me);
  const users = useStore((s) => s.users);
  const projects = useStore((s) => s.projects);
  const { contributions, confirmations, vouches } = useTrust();
  const user = id === me.id ? me : users.find((u) => u.id === id);
  usePageTitle(user?.name ?? 'Profile');
  const { isBlocked, block, unblock } = useBlocks();
  const [reporting, setReporting] = useState(false);
  const { badges } = useBadges();
  const myBadges = useMemo(() => badgesOf(id, badges), [badges, id]);
  const pow = useMemo(() => proofOfWork(id, contributions), [contributions, id]);

  const stats = useMemo(() => {
    const mine = contributions.filter((c) => c.userId === id).map((c) => ({ c, credit: creditFor(c, confirmations, projects.find((p) => p.id === c.projectId)?.ownerId) }));
    const credited = mine.filter((x) => x.credit.counts);
    const shipped = credited.filter((x) => x.c.shipped);
    return {
      shippedNames: shipped.map((x) => x.c.projectName),
      shipped: shipped.length,
      verified: credited.length,
      confirmed: mine.filter((x) => x.credit.level === 'confirmed' || x.credit.level === 'founder').length,
      vouches: vouches.filter((v) => v.voucheeId === id).length,
    };
  }, [contributions, confirmations, vouches, projects, id]);

  if (!user) {
    return (
      <View className="flex-1 bg-bg px-5" style={{ paddingTop: insets.top + 8 }}>
        <BackButton />
        <EmptyState icon={UserX} title="Profile not found" body="This person may have left Assembly." />
      </View>
    );
  }
  const isMe = user.id === me.id;
  const gh = githubUsername(user.github);

  return (
    <View className="flex-1 bg-bg">
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[{ paddingBottom: insets.bottom + 40 }, body]}>
        <View style={{ paddingTop: insets.top + 8 }} className="px-5">
          <LinearGradient colors={['rgba(194,65,12,0.08)', 'transparent']} style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 280 }} />
          <View className="flex-row items-center justify-between">
            <BackButton />
            <View className="flex-row items-center gap-2.5">
              {!isMe ? (
                <PressableScale onPress={() => Alert.alert(user.name, undefined, [
                  { text: 'Report', onPress: () => setReporting(true) },
                  isBlocked(user.id)
                    ? { text: 'Unblock', onPress: () => unblock(user.id).catch((e) => Alert.alert('Couldn’t unblock', friendlyMessage(e))) }
                    : { text: 'Block', style: 'destructive' as const, onPress: () => Alert.alert(`Block ${user.name}?`, 'You won’t see their projects or messages, and you can’t message each other. They aren’t told.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Block', style: 'destructive', onPress: () => block(user.id).catch((e) => Alert.alert('Couldn’t block', friendlyMessage(e))) }]) },
                  { text: 'Cancel', style: 'cancel' },
                ])} hitSlop={8} to={0.92} accessibilityLabel="More options">
                  <View className="h-10 w-10 items-center justify-center rounded-full border border-line bg-surface/90"><MoreHorizontal size={18} color={colors.ink} /></View>
                </PressableScale>
              ) : null}
              <MessageButton userId={user.id} />
              <PressableScale onPress={() => shareProfile(user, stats.shippedNames, stats.vouches)} hitSlop={8} to={0.92} accessibilityLabel="Share portfolio">
                <View className="h-10 flex-row items-center gap-2 rounded-full border border-line bg-surface/90 px-4"><Share2 size={16} color={colors.ink} /><Text variant="strong" className="text-[14px]">Share</Text></View>
              </PressableScale>
            </View>
          </View>

          <View className="mt-4 items-center">
            <Avatar user={user} size={92} />
            <Text variant="title" className="mt-4 text-[24px]">{user.name}</Text>
            {user.headline ? <Text variant="soft" className="mt-1 text-center text-[15px]">{user.headline}</Text> : null}
            {user.country ? <Text variant="meta" className="mt-1 text-[13.5px]">{flag(user.country)} {user.country}</Text> : null}
            {myBadges.length > 0 ? (
              <View className="mt-3 flex-row flex-wrap justify-center gap-2">
                {myBadges.slice(0, 4).map((b) => (
                  <PressableScale key={b.id} onPress={() => b.projectId && router.push(`/showcase/${b.projectId}`)} disabled={!b.projectId} to={0.96} haptic={false} accessibilityLabel={`${BADGES[b.kind].label}, ${b.projectName}`}>
                    <View className="flex-row items-center gap-2 rounded-full border border-live/40 bg-live/10 px-3.5 py-1.5"><BadgeCheck size={15} color={colors.live} /><Text variant="strong" className="text-[12.5px] text-live">{BADGES[b.kind].short} · {b.projectName}</Text></View>
                  </PressableScale>
                ))}
                {myBadges.length > 4 ? <Text variant="caption" className="self-center">+{myBadges.length - 4} more</Text> : null}
              </View>
            ) : null}
          </View>

          {/* Verified numbers: recorded from real activity, never typed in */}
          <View className="mt-5 flex-row rounded-[16px] border border-line bg-surface">
            {[
              { v: stats.shipped, l: 'Shipped' },
              { v: stats.verified, l: 'Verified' },
              { v: stats.confirmed, l: 'Confirmed' },
              { v: stats.vouches, l: 'Vouches' },
            ].map((s, i) => (
              <View key={s.l} className={`flex-1 items-center py-3.5 ${i > 0 ? 'border-l border-line' : ''}`}>
                <Text variant="display" className="text-[22px] leading-[26px]">{s.v}</Text>
                <Text variant="caption" className="mt-0.5 text-[12px]">{s.l}</Text>
              </View>
            ))}
          </View>
          <Text variant="caption" className="mt-2 px-1 text-[12px]">{pow.rate !== null ? `Finished ${pow.rate}% of the projects they started. ` : ''}Recorded from real team activity. Only work with evidence counts.</Text>

          {!isMe && isBlocked(user.id) ? (
            <Text variant="caption" className="mt-4 text-center">You’ve blocked {user.name.split(' ')[0]}. Open the ⋯ menu to unblock.</Text>
          ) : null}
        </View>

        <View className="gap-8 px-5 pt-8">
          <View className="gap-3">
            <Text variant="section">Shipped work</Text>
            <ContributionsList userId={user.id} filter="shipped" showcase />
            {stats.shipped === 0 ? (
              <View className="rounded-[16px] border border-dashed border-line p-5"><Text variant="strong">Nothing shipped yet</Text><Text variant="meta" className="mt-0.5">Shipped projects appear here once the team ships and the work is on record.</Text></View>
            ) : null}
          </View>

          <View className="gap-3">
            <Text variant="section">Other contributions</Text>
            <ContributionsList userId={user.id} filter="other" />
          </View>

          {vouches.some((v) => v.voucheeId === user.id) ? (
            <View className="gap-3"><Text variant="section">Vouches from teammates</Text><VouchesList userId={user.id} /></View>
          ) : null}

          {user.bio ? <View className="gap-2"><Text variant="section">About</Text><Text variant="soft" className="text-[14.5px] leading-[21px]">{user.bio}</Text></View> : null}

          {user.skills.length > 0 ? (
            <View className="gap-3"><Text variant="section">Skills</Text><View className="flex-row flex-wrap gap-2">{user.skills.map((s) => <Chip key={s} label={s} size="sm" />)}</View></View>
          ) : null}

          {figmaLink(user.figma) ? <PressableScale onPress={() => openUrl(figmaLink(user.figma)!)} to={0.985}><View className="flex-row items-center gap-3 rounded-2xl border border-line bg-surface p-4"><PenTool size={18} color={colors.mute} /><Text variant="strong">Figma {figmaHandle(user.figma)}</Text></View></PressableScale> : null}
          {gh ? <View className="gap-3"><Text variant="section">GitHub</Text><GithubWork handle={user.github} featured={user.featuredRepos} /></View> : null}

          {user.pastProjects?.length ? (
            <View className="gap-3">
              <Text variant="section">Earlier work</Text>
              <Text variant="caption" className="-mt-1">Added by {isMe ? 'you' : user.name.split(' ')[0]} — not verified by Assembly.</Text>
              {user.pastProjects.map((pp) => <PastProjectCard key={pp.id} item={pp} />)}
            </View>
          ) : null}
        </View>
      </ScrollView>
      {!isMe ? <ReportSheet visible={reporting} onClose={() => setReporting(false)} kind="user" targetId={user.id} personId={user.id} label={user.name} /> : null}
    </View>
  );
}
