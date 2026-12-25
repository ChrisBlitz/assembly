import { releasedTasks } from '@/lib/sprintBoard';
import { router } from 'expo-router';
import { AlertTriangle, Clock, ShieldCheck } from 'lucide-react-native';
import { View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { Avatar } from '@/components/ui/Avatar';
import { Bar, Btn, Card, Chip, Dot, Meta, Tx, Up } from '@/components/web/ui';
import { TASK_STATUS, focusMilestone, useTasks } from '@/lib/roadmapPlan';
import { HEALTH, sprintClock, usePulseStatus } from '@/lib/sprint';
import { useStore } from '@/lib/store';
import { colors } from '@/theme';
import { WEB_EXTRA } from '@/theme/webTokens';
import type { Project, User } from '@/types';

const short = (iso: string) => new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const dotOf = (h: keyof typeof HEALTH) => (h === 'active' ? 'shp' : h === 'warning' ? 'bld' : 'idea') as 'shp' | 'bld' | 'idea';

/** The 132px sprint ring: the sprint day over the sprint length. */
function DayRing({ day, total }: { day: number; total: number }) {
  const size = 132, r = 58, c = 2 * Math.PI * r;
  return (
    <View accessibilityRole="image" accessibilityLabel={`Phase day ${day} of ${total}`} style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        <Circle cx={66} cy={66} r={r} stroke={colors.raised} strokeWidth={10} fill="none" />
        <Circle cx={66} cy={66} r={r} stroke={colors.ink} strokeWidth={10} fill="none" strokeLinecap="round" strokeDasharray={`${(c * day) / total} ${c}`} transform="rotate(-90 66 66)" />
      </Svg>
      <Tx s={28} w={600} lh={1.15}>{day}</Tx>
      <Tx s={12} tone="ink3">of {total} days</Tx>
    </View>
  );
}

/**
 * Home, web design: the sprint ring, team consistency (from the weekly check-ins), your next tasks, and the strip of
 * things that need you. Real data: sprintClock, usePulseStatus, useTasks, focusMilestone.
 */
export function SprintOverview({ project, me }: { project: Project; me: User }) {
  const users = useStore((s) => s.users);
  const { data: allT = [] } = useTasks(project.id);
  const tasks = releasedTasks(allT, project);
  const member = project.team.some((t) => t.userId === me.id);
  const pulse = usePulseStatus(project.id, member);
  const clock = sprintClock(project);
  const owner = users.find((u) => u.id === project.ownerId);
  const myRole = project.team.find((t) => t.userId === me.id)?.role;
  const focus = focusMilestone(project);
  const mine = tasks.filter((t) => t.assigneeId === me.id && t.status !== 'done').sort((a, b) => (a.dueOn ?? '9').localeCompare(b.dueOn ?? '9')).slice(0, 2);
  const blocked = tasks.filter((t) => t.blocked && t.status !== 'done').length;
  const rows = pulse.data ?? [];
  const counts = { active: 0, warning: 0, flagged: 0 };
  rows.forEach((m) => { counts[m.health] += 1; });
  const myRow = rows.find((m) => m.userId === me.id);
  const needsReview = rows.filter((m) => m.userId !== me.id && (m.pendingCount ?? 0) > 0 && m.canReview).length;
  const open = () => router.push(`/workspace/${project.id}`);
  const stageTone = project.shippedAt ? 'shp' : project.stage === 'idea' ? 'idea' : 'bld';
  const stageLabel = project.shippedAt ? 'Shipped' : project.stage === 'idea' ? 'Idea' : 'Building';
  const strip = [
    myRow && !myRow.checkedInNow ? { Icon: Clock, text: 'Weekly check-in due Sunday 12:00 UTC', red: false } : null,
    needsReview > 0 ? { Icon: ShieldCheck, text: `${needsReview} ${needsReview === 1 ? 'teammate has' : 'teammates have'} work waiting for your review`, red: false } : null,
    blocked > 0 ? { Icon: AlertTriangle, text: `${blocked} blocked ${blocked === 1 ? 'task' : 'tasks'}`, red: true } : null,
  ].filter((x): x is { Icon: typeof Clock; text: string; red: boolean } => !!x);

  return (
    <Card style={{ flex: 1, minWidth: 0, overflow: 'hidden' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 20, borderBottomWidth: 1, borderBottomColor: colors.line }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1, minWidth: 0 }}>
          <View style={{ width: 40, height: 40, borderRadius: 8, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' }}><Tx s={14} w={600} tone="white">{(project.name.trim()[0] ?? '?').toUpperCase()}</Tx></View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Tx s={16} w={600} numberOfLines={1}>{project.name}</Tx>
            <Tx s={13} tone="ink3" numberOfLines={1}>{myRole ? `You are the ${myRole.toLowerCase()}` : 'Your project'}{owner && owner.id !== me.id ? ` · founder ${owner.name}` : ''}</Tx>
          </View>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Chip tone={stageTone} dot>{stageLabel}</Chip>
          <Btn size="sm" onPress={open}>Open workspace</Btn>
        </View>
      </View>

      <View style={{ flexDirection: 'row', gap: 24, paddingVertical: 24, paddingHorizontal: 20 }}>
        <View style={{ width: 150, alignItems: 'center', gap: 8 }}>
          {clock ? (
            <>
              <DayRing day={clock.day} total={clock.total} />
              <Tx s={13} w={500}>Sprint {project.sprintNumber ?? 1}</Tx>
              <Meta>{clock.over ? 'Ended' : `Ends ${short(clock.endsOn)}`}</Meta>
            </>
          ) : <View style={{ height: 132, justifyContent: 'center' }}><Tx s={13} tone="ink3" style={{ textAlign: 'center' }}>Phase not started</Tx></View>}
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 16 }}>
          {rows.length > 0 ? (
            <View style={{ gap: 8 }}>
              <Up>Team consistency</Up>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
                {rows.map((m) => {
                  const u = users.find((x) => x.id === m.userId);
                  return u ? (
                    <View key={m.userId} accessibilityLabel={`${u.name}: ${HEALTH[m.health].label}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <View><Avatar user={u} size={32} /><Dot tone={dotOf(m.health)} size={11} style={{ position: 'absolute', right: -2, bottom: -2, borderWidth: 2, borderColor: colors.surface, width: 11, height: 11 }} /></View>
                      <Tx s={13} tone="ink2">{m.userId === me.id ? 'You' : u.name.split(' ')[0]}</Tx>
                    </View>
                  ) : null;
                })}
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
                {(['active', 'warning', 'flagged'] as const).map((h) => (
                  <View key={h} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Dot tone={dotOf(h)} /><Tx s={13} tone="ink3">{HEALTH[h].label} {counts[h]}</Tx></View>
                ))}
              </View>
            </View>
          ) : null}
          {focus && !project.shippedAt ? <Tx s={13} tone={focus.overdue ? 'orx' : 'ink3'} numberOfLines={1}>Focus: {focus.milestone.title}{focus.overdue ? ' · overdue' : ''}</Tx> : null}
          <View style={{ gap: 8 }}>
            <Up>Your next</Up>
            {mine.length ? mine.map((t) => (
              <Card sm key={t.id} pad={12} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <Tx s={13} w={500} style={{ flex: 1 }} numberOfLines={1}>{t.title}</Tx>
                {t.dueOn ? <Meta>{short(t.dueOn.slice(0, 10))}</Meta> : null}
                <Chip tone={t.blocked ? 'red' : t.status === 'doing' ? 'bld' : t.status === 'done' ? 'shp' : 'idea'}>{t.blocked ? 'Blocked' : TASK_STATUS[t.status].label}</Chip>
              </Card>
            )) : <Tx s={13} tone="ink3">Nothing assigned to you right now.</Tx>}
          </View>
        </View>
      </View>

      {strip.length > 0 ? (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, paddingVertical: 12, paddingHorizontal: 20, backgroundColor: WEB_EXTRA.sunken }}>
          {strip.map(({ Icon, text, red }) => (
            <View key={text} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Icon size={15} color={red ? colors.danger : colors.mute} /><Tx s={13} tone={red ? 'red' : 'ink'}>{text}</Tx></View>
          ))}
        </View>
      ) : null}
    </Card>
  );
}

export { Bar };
