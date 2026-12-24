import { router, type Href } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BackButton } from '@/components/ui/BackButton';
import { EmptyState } from '@/components/ui/EmptyState';
import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import { endLabel } from '@/lib/blueprint';
import { usePage, usePageTitle, useShell } from '@/lib/layout';
import { useBuilderProgress } from '@/lib/useBuilderProgress';
import { useStore } from '@/lib/store';
import { Rocket } from 'lucide-react-native';
import { colors } from '@/theme';

function Section({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <View className="gap-2.5">
      <View className="flex-row items-center justify-between px-1"><Text variant="label">{title}</Text>{right}</View>
      {children}
    </View>
  );
}
const Card = ({ children }: { children: ReactNode }) => <View className="overflow-hidden rounded-2xl border border-line bg-surface">{children}</View>;
const Row = ({ children, first, onPress, label }: { children: ReactNode; first?: boolean; onPress?: () => void; label?: string }) => (
  <PressableScale onPress={onPress} disabled={!onPress} to={0.99} haptic={false} accessibilityLabel={label}>
    <View className={`flex-row items-center gap-3 px-4 py-3 ${first ? '' : 'border-t border-hairline'}`}>{children}</View>
  </PressableScale>
);
const Stat = ({ value, label }: { value: number; label: string }) => (
  <View className="min-w-[110px] flex-1 gap-0.5 rounded-2xl border border-line bg-surface px-4 py-3"><Text variant="display" className="text-[26px] leading-[30px]">{value}</Text><Text variant="caption" className="text-[12.5px]">{label}</Text></View>
);

/**
 * My progress: one place for a builder's whole journey, summarised from their real records. Counts and lists, no points:
 * what is on your plate, what's due, where your applications stand, what you finished, what you've worked with, and what to do next.
 */
export default function MyProgress() {
  const insets = useSafeAreaInsets();
  const head = usePage('wide');
  const { desktop } = useShell();
  usePageTitle('My progress');
  const me = useStore((s) => s.me);
  const [now] = useState(() => Date.now());
  const projectsAll = useStore((s) => s.projects);
  const { progress: p, isLoading } = useBuilderProgress();
  const pname = (id: string) => projectsAll.find((x) => x.id === id)?.name ?? '';
  const go = (href: string) => router.push(href as Href);
  const empty = !p.current.length && !p.shipped.length && !p.applications.pending.length && !p.applications.accepted.length;

  const next = p.nextActions.length > 0 ? (
    <Section title="Next up">
      <Card>{p.nextActions.map((a, i) => (
        <Row key={a.key} first={i === 0} onPress={() => go(a.href)} label={a.label}>
          <View className="flex-1"><Text variant="strong" className="text-[14.5px] font-semibold">{a.label}</Text><Text variant="caption" className="text-[12.5px]" numberOfLines={1}>{a.detail}</Text></View>
          <ChevronRight size={16} color={colors.faint} />
        </Row>
      ))}</Card>
    </Section>
  ) : null;

  const body = (
    <>
      <View className="flex-row flex-wrap gap-2.5">
        <Stat value={p.current.length} label="Current projects" />
        <Stat value={p.responsibilities.length} label="Open tasks for you" />
        <Stat value={p.weekly.tasksDone} label="Tasks done this week" />
        <Stat value={p.shipped.length} label="Shipped" />
      </View>
      {next}

      <Section title="Current projects">
        {p.current.length ? <Card>{p.current.map((pr, i) => (
          <Row key={pr.id} first={i === 0} onPress={() => go(`/workspace/${pr.id}`)} label={pr.name}>
            <View className="flex-1"><Text variant="strong" className="text-[14.5px] font-semibold">{pr.name}</Text><Text variant="caption" className="text-[12.5px]">{pr.team.find((t) => t.userId === me.id)?.role ?? 'Founder'}{pr.sprintStartedAt ? ` · sprint ${pr.sprintNumber ?? 1}` : ''}</Text></View>
            <ChevronRight size={16} color={colors.faint} />
          </Row>))}</Card> : <Text variant="caption" className="px-1 text-[13px]">You’re not on a team right now. Your matched seats are on Discover.</Text>}
      </Section>

      <Section title="Upcoming deadlines">
        {p.deadlines.length ? <Card>{p.deadlines.map((t, i) => (
          <Row key={t.id} first={i === 0} onPress={() => go(`/workspace/${t.projectId}`)} label={t.title}>
            <View className="flex-1"><Text variant="strong" className="text-[14px]" numberOfLines={1}>{t.title}</Text><Text variant="caption" className="text-[12.5px]">{pname(t.projectId)}</Text></View>
            <Text variant="caption" className="font-mono text-[12.5px]" style={t.dueOn && new Date(`${t.dueOn.slice(0, 10)}T23:59:59`).getTime() < now ? { color: colors.danger } : undefined}>{endLabel(t.dueOn!.slice(0, 10))}</Text>
          </Row>))}</Card> : <Text variant="caption" className="px-1 text-[13px]">Nothing with a due date.</Text>}
      </Section>

      <Section title="Applications">
        {p.applications.pending.length + p.applications.accepted.length + p.applications.declined.length ? (
          <Card>{[...p.applications.pending.map((a) => ({ a, s: 'Waiting for a reply' })), ...p.applications.accepted.map((a) => ({ a, s: 'Accepted' })), ...p.applications.declined.map((a) => ({ a, s: 'Not this time' }))].slice(0, 6).map(({ a, s }, i) => (
            <Row key={a.id} first={i === 0} onPress={() => go('/requests')} label={pname(a.projectId)}>
              <View className="flex-1"><Text variant="strong" className="text-[14px]">{pname(a.projectId)}</Text><Text variant="caption" className="text-[12.5px]">{projectsAll.find((x) => x.id === a.projectId)?.roles.find((r) => r.id === a.roleId)?.title ?? 'Role'}</Text></View>
              <Text variant="caption" className="text-[12.5px]">{s}</Text>
            </Row>))}</Card>) : <Text variant="caption" className="px-1 text-[13px]">You haven’t applied to anything yet.</Text>}
      </Section>

      <Section title="Recent accomplishments">
        {p.accomplishments.length ? <Card>{p.accomplishments.map((a, i) => (
          <Row key={`${a.title}${i}`} first={i === 0}><View className="flex-1"><Text variant="strong" className="text-[14px]">{a.title}</Text>{a.detail ? <Text variant="caption" className="text-[12.5px]" numberOfLines={1}>{a.detail}</Text> : null}</View><Text variant="caption" className="font-mono text-[12px]">{endLabel(a.at.slice(0, 10))}</Text></Row>))}</Card>
          : <Text variant="caption" className="px-1 text-[13px]">Finished tasks, milestones and launches will show up here.</Text>}
      </Section>

      <Section title="Skills you’ve worked with">
        {p.skills.length ? <View className="flex-row flex-wrap gap-2">{p.skills.map((s) => <View key={s.skill} className="rounded-lg border border-line bg-surface px-3 py-1.5"><Text variant="strong" className="text-[13px]">{s.skill}<Text variant="caption" className="text-[12px]">  {s.projects} {s.projects === 1 ? 'project' : 'projects'}</Text></Text></View>)}</View>
          : <Text variant="caption" className="px-1 text-[13px]">Counted from the stacks and roles of projects you’ve been on.</Text>}
      </Section>

      <Section title="This week">
        <Card>
          <Row first><Text variant="body" className="flex-1 text-[14px] text-ink">Tasks you finished</Text><Text variant="strong" className="font-mono text-[14px]">{p.weekly.tasksDone}</Text></Row>
          <Row><Text variant="body" className="flex-1 text-[14px] text-ink">Updates you posted</Text><Text variant="strong" className="font-mono text-[14px]">{p.weekly.updatesPosted}</Text></Row>
        </Card>
      </Section>
    </>
  );

  return (
    <View className="flex-1 bg-bg">
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[{ paddingTop: insets.top + 8, paddingHorizontal: 16, paddingBottom: insets.bottom + 40, gap: 24 }, head, desktop ? { maxWidth: 940 } : null]}>
        <View className="gap-3">
          {desktop ? null : <BackButton />}
          <Text variant="display" className="tracking-tight" style={desktop ? { fontSize: 22, lineHeight: 29 } : undefined}>My progress</Text>
          <Text variant="caption" className="-mt-1 text-[13px]">Your building journey, from your real projects, tasks and check-ins.</Text>
        </View>
        {isLoading && empty ? <Text variant="caption">Loading…</Text> : empty && !p.nextActions.length ? <EmptyState icon={Rocket} title="Your journey starts here" body="Join a team or start your own. Your projects, deadlines and finished work will collect on this page." actionLabel="Find a project" onAction={() => router.navigate('/discover')} /> : body}
      </ScrollView>
    </View>
  );
}
