import { Check } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { Btn, Tx } from '@/components/web/ui';
import { CheckinSheet } from '@/components/workspace/CheckinSheet';
import { PulseCheckCard } from '@/components/workspace/PulseCheckCard';
import { CHECKIN_KINDS, cycleCloses, cycleStart, normalizeKind, usePulseStatus, type CheckinKind, type PulseMember } from '@/lib/sprint';
import { useTasks, weekActivity } from '@/lib/roadmapPlan';
import { colors } from '@/theme';
import type { Project } from '@/types';

/** This week's check-in for one project, wherever it is shown. Nothing renders until the project has started, or once it has shipped. */
function useMyCheckin(project: Project, meId: string) {
  const live = !!project.sprintStartedAt && !project.shippedAt && project.team.some((t) => t.userId === meId);
  const pulse = usePulseStatus(project.id, live); const tasks = useTasks(project.id, live);
  const mine = (pulse.data ?? []).find((r) => r.userId === meId);
  return { live, mine, activity: weekActivity(tasks.data ?? [], meId, cycleStart()) };
}

/** Home: the full check-in card, so it can be done without opening the workspace. A prominent outline while it is still to do. */
export function HomeCheckin({ project, meId }: { project: Project; meId: string }) {
  const { live, mine, activity } = useMyCheckin(project, meId);
  if (!live) return null;
  return (
    <View accessibilityLabel={`Weekly check-in for ${project.name}`} style={{ gap: 6 }}>
      <Tx s={13} tone="ink3">{project.name}</Tx>
      <PulseCheckCard projectId={project.id} me={mine} activity={activity} prominent />
    </View>
  );
}

/**
 * Board: one bar at the top. Dark while the check-in is still to do (with its three answers right there), quiet once it is done.
 * The same sheet as on Home and in the workspace opens when you pick an answer.
 */
export function BoardCheckin({ project, meId }: { project: Project; meId: string }) {
  const { live, mine, activity } = useMyCheckin(project, meId);
  const [kind, setKind] = useState<CheckinKind | null>(null);
  if (!live) return null;
  const done = !!mine?.checkedInNow; const last = done ? normalizeKind((mine as PulseMember).lastStatus) : undefined;
  const initial = done && mine ? { summary: mine.lastSummary, url: mine.lastProofUrl, help: mine.lastHelp, evidenceType: mine.lastEvidenceType, myPart: mine.lastMyPart } : undefined;
  const sheet = <CheckinSheet projectId={project.id} kind={kind ?? 'completed'} visible={kind !== null} onClose={() => setKind(null)} initial={initial && kind === last ? initial : undefined} roleTitle={mine?.roleTitle} activity={activity} />;
  if (done) {
    return (
      <View accessibilityLabel="Weekly check-in" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap', borderWidth: 1, borderColor: colors.line, borderRadius: 14, backgroundColor: colors.surface, paddingVertical: 12, paddingHorizontal: 18 }}>
        <Check size={15} color={colors.live} /><Tx s={13.5} w={600}>You’re checked in this week</Tx>
        {last ? <Tx s={13} tone="ink3">{CHECKIN_KINDS[last].label}</Tx> : null}
        <Pressable accessibilityRole="button" onPress={() => setKind(last ?? 'completed')} style={{ marginLeft: 'auto' }}><Tx s={13} tone="ink2">Change it</Tx></Pressable>
        {sheet}
      </View>
    );
  }
  return (
    <View accessibilityLabel="Weekly check-in" style={{ flexDirection: 'row', alignItems: 'center', gap: 14, flexWrap: 'wrap', borderRadius: 16, backgroundColor: colors.ink, paddingVertical: 16, paddingHorizontal: 22, boxShadow: '0 14px 30px -18px rgba(23,23,26,0.55)' } as never}>
      <View style={{ flex: 1, minWidth: 220, gap: 2 }}>
        <Text variant="strong" style={{ color: colors.onInk }} className="text-[15px]">Weekly check-in</Text>
        <Text variant="caption" style={{ color: colors.onInk, opacity: 0.75 }} className="text-[12.5px]">{cycleCloses()}</Text>
      </View>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        <Btn onPress={() => setKind('completed')}>Completed</Btn>
        <Btn onPress={() => setKind('in_progress')}>In progress</Btn>
        <Btn onPress={() => setKind('blocked')}>Blocked</Btn>
      </View>
      {sheet}
    </View>
  );
}
