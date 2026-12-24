import { router } from 'expo-router';
import { Briefcase, ChevronRight, Inbox, Plus } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ProjectTile } from '@/components/ProjectListCard';
import { EmptyState } from '@/components/ui/EmptyState';
import { InlineBanner } from '@/components/ui/InlineBanner';
import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import { friendlyMessage } from '@/lib/errors';
import { select } from '@/lib/haptics';
import { HealthBadge } from '@/components/HealthBadge';
import { actions, useStore, useStoreStatus } from '@/lib/store';
import { colors } from '@/theme';
import { usePage, usePageTitle } from '@/lib/layout';

import { pick } from '@/theme/scheme';
type Seg = 'created' | 'joined';

/** Build (My Projects): Created / Joined. (Route name stays `applications`; the Applications list is /requests.) */
export default function MyProjects() {
  const insets = useSafeAreaInsets();
  // Browser layout (no-ops on phones): centred page width.
  const head = usePage('wide');
  usePageTitle('Build');
  const me = useStore((s) => s.me);
  const projects = useStore((s) => s.projects);
  const apps = useStore((s) => s.applications);
  const { refreshError } = useStoreStatus();
  const [seg, setSeg] = useState<Seg>('created');
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = async () => { setRefreshing(true); await actions.refresh(); setRefreshing(false); };

  const created = useMemo(() => projects.filter((p) => p.ownerId === me.id), [projects, me.id]);
  const joined = useMemo(() => projects.filter((p) => p.ownerId !== me.id && p.team.some((t) => t.userId === me.id)), [projects, me.id]);
  const list = seg === 'created' ? created : joined;
  const waiting = apps.filter((a) => a.applicantId === me.id && a.status === 'pending').length;
  const pending = useMemo(() => {
    const mine = new Set(created.map((p) => p.id));
    return apps.filter((a) => mine.has(a.projectId) && a.status === 'pending').length;
  }, [apps, created]);

  return (
    <ScrollView
      className="flex-1 bg-bg"
      showsVerticalScrollIndicator={false}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.mute} />}
      contentContainerStyle={[{ paddingTop: insets.top + 8, paddingHorizontal: 16, paddingBottom: 24 }, head]}>
      <View className="flex-row items-end justify-between px-1">
        <View className="gap-1">
          <Text variant="label" className="tracking-wider">My projects · {created.length + joined.length}</Text>
          <Text variant="display" className="tracking-tight">Build</Text>
        </View>
        <View className="flex-row gap-2">
          <PressableScale onPress={() => router.push('/requests')} hitSlop={6} to={0.92}>
            <View accessibilityLabel={`Applications${pending ? `, ${pending} pending` : ''}`} className="h-11 w-11 items-center justify-center rounded-xl border border-line bg-surface">
              <Inbox size={19} color={colors.ink} />
              {pending > 0 ? <View className="absolute -right-1 -top-1 h-[18px] min-w-[18px] items-center justify-center rounded-full border-2 border-bg bg-ink px-1"><Text variant="caption" className="text-[12px] font-bold leading-[15px] text-white">{pending}</Text></View> : null}
            </View>
          </PressableScale>
          <PressableScale onPress={() => router.navigate('/create')} hitSlop={6} to={0.92} accessibilityLabel="New Project">
            <View className="h-11 w-11 items-center justify-center rounded-xl bg-ink"><Plus size={22} color={colors.onInk} strokeWidth={2} /></View>
          </PressableScale>
        </View>
      </View>

      {refreshError ? <View className="mt-4"><InlineBanner message={friendlyMessage(refreshError)} actionLabel="Retry" onAction={onRefresh} /></View> : null}

      {/* Created | Joined */}
      <View className="mt-5 flex-row gap-1 rounded-xl bg-raised p-1">
        {(['created', 'joined'] as Seg[]).map((s) => (
          <PressableScale key={s} onPress={() => { select(); setSeg(s); }} haptic={false} to={0.98} style={{ flex: 1 }}>
            <View className={`h-[38px] items-center justify-center rounded-[9px] ${seg === s ? 'bg-surface' : ''}`} style={seg === s ? { shadowColor: pick('#17171A', '#EFEDE8'), shadowOpacity: 0.1, shadowRadius: 2, shadowOffset: { width: 0, height: 1 }, elevation: 1 } : undefined}>
              <Text variant="strong" className={`text-[14px] ${seg === s ? 'text-ink' : 'text-faint'}`}>{s === 'created' ? 'Created' : 'Joined'}</Text>
            </View>
          </PressableScale>
        ))}
      </View>

      <View className="mt-4 gap-2.5">
        {list.length === 0 ? (
          <EmptyState icon={Briefcase}
            title={seg === 'created' ? 'No projects yet' : waiting ? `${waiting} application${waiting === 1 ? '' : 's'} waiting for a reply` : 'You haven’t joined a team yet'}
            body={seg === 'created' ? 'Got an idea? Start a project and find people to build it with. You don’t need to be an expert.'
              : waiting ? 'Owners usually reply within a few days. You’ll see the team here once you’re accepted.' : 'Apply to a role that fits your skills. Your first one takes about a minute.'}
            actionLabel={seg === 'created' ? 'Create a project' : waiting ? 'See my applications' : 'Find a project'}
            onAction={() => (seg === 'created' ? router.navigate('/create') : waiting ? router.push('/requests') : router.navigate('/discover'))} />
        ) : (
          list.map((p, i) => (
            <Animated.View key={p.id} entering={i < 6 ? FadeInDown.delay(i * 40).duration(280) : undefined}>
              <View className="gap-3 rounded-2xl border border-line bg-surface p-3.5">
                <PressableScale onPress={() => router.push(`/project/${p.id}`)} to={0.985}>
                  <View className="flex-row items-start gap-3">
                    <ProjectTile project={p} dark={seg === 'created'} />
                    <View className="flex-1 gap-[3px]">
                      <Text variant="strong" className="text-[16px] font-semibold" numberOfLines={1}>{p.name}</Text>
                      <Text variant="body" className="text-[14px] leading-[19px]" numberOfLines={2}>{p.tagline || p.description}</Text>
                    </View>
                    <ChevronRight size={18} color={colors.faint} />
                  </View>
                </PressableScale>
                <View className="flex-row items-center justify-between gap-3 border-t border-hairline pt-2.5">
                  <View className="flex-row items-center gap-2">
                    <HealthBadge project={p} />
                    {p.sprintStartedAt && !p.shippedAt ? <Text variant="label" className="text-[12px] tracking-wide">· Sprint {p.sprintNumber ?? 1}</Text> : null}
                  </View>
                  <PressableScale onPress={() => router.push(`/workspace/${p.id}`)} hitSlop={8} haptic={false} accessibilityLabel={`Open the ${p.name} workspace`} style={{ minHeight: 28, justifyContent: 'center' }}>
                    <Text variant="strong" className="text-[12.5px] font-semibold">Workspace →</Text>
                  </PressableScale>
                </View>
              </View>
            </Animated.View>
          ))
        )}

        {list.length > 0 && seg === 'created' ? (
          <PressableScale onPress={() => router.navigate('/create')} to={0.97}>
            <View className="mt-1 h-[50px] flex-row items-center justify-center gap-2 rounded-[14px] border border-dashed border-line"><Plus size={17} color={colors.ink} /><Text variant="strong" className="text-[14.5px] font-semibold">New Project</Text></View>
          </PressableScale>
        ) : null}
      </View>
    </ScrollView>
  );
}
