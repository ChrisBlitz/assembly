import { router } from 'expo-router';
import { Inbox } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { Alert } from '@/lib/alert';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar } from '@/components/ui/Avatar';
import { BackButton } from '@/components/ui/BackButton';
import { Chip } from '@/components/ui/Chip';
import { CoverArt } from '@/components/ui/CoverArt';
import { EmptyState } from '@/components/ui/EmptyState';
import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import { timeAgo } from '@/lib/format';
import { friendlyMessage } from '@/lib/errors';
import { actions, useStore } from '@/lib/store';
import { toast } from '@/lib/toast';
import { colors } from '@/theme';
import { answerLabel, pipelineKey, pipelineLabel, whenLabel, type PipelineKey } from '@/lib/pipeline';
import { usePage, usePageTitle } from '@/lib/layout';

type Filter = 'all' | PipelineKey;
const COLOR: Record<PipelineKey, string> = { applied: colors.faint, reviewing: colors.idea, interviewing: colors.ink, accepted: colors.live, declined: colors.danger, expired: colors.faint };
const FILTERS: Filter[] = ['all', 'applied', 'reviewing', 'interviewing', 'accepted', 'declined'];

/** Applications: people who applied to your projects, and the ones you sent — one list. */
export default function Requests() {
  const insets = useSafeAreaInsets();
  // Browser layout (no-ops on phones): centred page width.
  const head = usePage('reading');
  const body = usePage('reading', false);
  usePageTitle('Applications');
  const me = useStore((s) => s.me);
  const apps = useStore((s) => s.applications);
  const projects = useStore((s) => s.projects);
  const users = useStore((s) => s.users);
  const [filter, setFilter] = useState<Filter>('all');
  const [refreshing, setRefreshing] = useState(false);

  const rows = useMemo(() => {
    const mine = new Set(projects.filter((p) => p.ownerId === me.id).map((p) => p.id));
    return apps
      .filter((a) => a.applicantId === me.id || mine.has(a.projectId))
      .map((a) => {
        const project = projects.find((p) => p.id === a.projectId);
        const received = a.applicantId !== me.id;
        return { a, project, received, applicant: users.find((u) => u.id === a.applicantId), role: project?.roles.find((r) => r.id === a.roleId)?.title ?? 'Role' };
      })
      .filter((r) => r.project)
      .filter((r) => filter === 'all' || pipelineKey(r.a) === filter)
      // People who applied to you come first, grouped by project and role, with the ones closest to expiring on top.
      .sort((x, y) => Number(y.received) - Number(x.received) || (x.received ? (x.project!.name.localeCompare(y.project!.name) || x.role.localeCompare(y.role) || x.a.createdAt.localeCompare(y.a.createdAt)) : y.a.createdAt.localeCompare(x.a.createdAt)));
  }, [apps, projects, users, me.id, filter]);

  return (
    <View className="flex-1 bg-bg">
      <View style={[{ paddingTop: insets.top + 8 }, head]} className="px-5 pb-3">
        <BackButton />
        <Text variant="hero" className="mt-4 text-[26px] leading-[31px]">Applications</Text>
        <View className="mt-4 flex-row gap-2">
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20 }} contentContainerStyle={{ paddingHorizontal: 20, gap: 8 }}>
            {FILTERS.map((f) => <Chip key={f} tone="brand" active={filter === f} onPress={() => setFilter(f)} label={f === 'all' ? 'All' : pipelineLabel(f)} />)}
          </ScrollView>
        </View>
      </View>

      <ScrollView showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} tintColor={colors.mute} onRefresh={async () => { setRefreshing(true); await actions.refresh(); setRefreshing(false); }} />}
        contentContainerStyle={[{ paddingHorizontal: 20, paddingBottom: insets.bottom + 30 }, body]}>
        {rows.length === 0 ? (
          <EmptyState icon={Inbox} title="No applications" body={filter === 'all' ? 'People who apply to your projects, and roles you apply to, show up here.' : `Nothing ${filter} right now.`}
            actionLabel={filter === 'all' ? 'Browse projects' : 'Show all'} onAction={() => (filter === 'all' ? router.navigate('/discover') : setFilter('all'))} />
        ) : (
          rows.map(({ a, project, received, applicant, role }, i) => {
            const key = pipelineKey(a);
            const prev = rows[i - 1];
            const header = received && (!prev || !prev.received || prev.project!.id !== project!.id || prev.role !== role) ? `${role} · ${project!.name}` : !received && (!prev || prev.received) && rows.some((r) => r.received) ? 'Sent by you' : null;
            const chip = { label: pipelineLabel(key), color: COLOR[key] };
            return (
              <View key={a.id}>
              {header ? <Text variant="label" className="mb-1 mt-5">{header}</Text> : null}
              <View className="flex-row items-center gap-3.5 border-b border-line py-3.5">
                {received && applicant ? <Avatar user={applicant} size={46} /> : <CoverArt category={project!.category} name={project!.name} size={46} radius={23} />}
                <View className="flex-1">
                  <Text variant="strong" className="text-[15.5px]" numberOfLines={1}>{received ? applicant?.name ?? 'Someone' : project!.name}</Text>
                  <Text variant="meta" className="mt-0.5 text-[13px]" numberOfLines={1}>{received && a.week1Proposal ? `Week 1: ${a.week1Proposal}` : `${role}${received ? ` · ${project!.name}` : ''}`}</Text>
                  <Text variant="caption" className="mt-0.5 text-[12px]">{received ? 'Applied' : 'You applied'} {timeAgo(a.createdAt)}</Text>
                  {answerLabel(a) ? <Text variant="caption" className="mt-0.5 text-[12px] font-semibold text-idea">{answerLabel(a)}</Text> : null}
                  {a.status === 'pending' && a.interviewAt ? <Text variant="caption" className="mt-0.5 text-[12px] font-semibold text-ink">Intro chat · {whenLabel(a.interviewAt)}</Text> : null}
                  {a.status === 'pending' && a.interviewAt && a.interviewNote && !received ? <Text variant="caption" className="mt-0.5 text-[12px]" numberOfLines={2}>“{a.interviewNote}”</Text> : null}
                </View>
                <View className="items-end gap-2">
                  <View style={{ borderColor: `${chip.color}66`, backgroundColor: `${chip.color}1A` }} className="rounded-md border px-2 py-0.5"><Text variant="caption" style={{ color: chip.color }} className="text-[12px] font-semibold">{chip.label}</Text></View>
                  <View className="flex-row items-center gap-3">
                    {!received && a.status === 'pending' ? (
                      <PressableScale hitSlop={8} haptic={false} onPress={() => Alert.alert('Withdraw application?', `Your application to ${project!.name} will be removed.`, [
                        { text: 'Keep it', style: 'cancel' },
                        { text: 'Withdraw', style: 'destructive', onPress: () => actions.withdraw(a.id).then(() => toast.show({ title: 'Application withdrawn', tone: 'info' })).catch((e) => Alert.alert('Couldn’t withdraw', friendlyMessage(e))) },
                      ])}><Text variant="meta" className="text-[12.5px] text-danger">Withdraw</Text></PressableScale>
                    ) : null}
                    <PressableScale onPress={() => router.push(received ? `/applicant/${a.id}` : `/project/${project!.id}`)} hitSlop={6} to={0.94}>
                      <View className="rounded-lg border border-line px-4 py-1.5"><Text variant="strong" className="text-[13px]">View</Text></View>
                    </PressableScale>
                  </View>
                </View>
              </View>
              </View>
            );
          })
        )}
      </ScrollView>
    </View>
  );
}
