import { useState } from 'react';
import { View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { CheckinSheet } from '@/components/workspace/CheckinSheet';
import { CHECKIN_KINDS, cycleCloses, normalizeKind, type CheckinKind, type PulseMember } from '@/lib/sprint';
import { activityCount, type WeekActivity } from '@/lib/roadmapPlan';

/** A small coloured tag for a check-in kind: "Completed", "In progress", "Blocked". */
export function KindTag({ kind }: { kind: CheckinKind }) {
  const k = CHECKIN_KINDS[kind];
  return (
    <View style={{ backgroundColor: `${k.color}14` }} className="flex-row items-center gap-1.5 self-start rounded-md px-2 py-1">
      <View style={{ backgroundColor: k.color }} className="h-1.5 w-1.5 rounded-full" />
      <Text variant="strong" style={{ color: k.color }} className="text-[12.5px] font-semibold">{k.label}</Text>
    </View>
  );
}

/**
 * This week's check-in for the signed-in person. One clear state (checked in or not), when it closes,
 * and the three choices. What you wrote is in your history, not repeated here.
 */
export function PulseCheckCard({ projectId, me, activity, prominent = false }: { projectId: string; me?: PulseMember; activity?: WeekActivity; prominent?: boolean }) {
  const moved = activity ? activityCount(activity) : 0;
  const [kind, setKind] = useState<CheckinKind | null>(null);
  const done = !!me?.checkedInNow;
  const last = done ? normalizeKind(me?.lastStatus) : undefined;
  const initial = done ? { summary: me?.lastSummary, url: me?.lastProofUrl, help: me?.lastHelp, evidenceType: me?.lastEvidenceType, myPart: me?.lastMyPart } : undefined;
  const locked = done && last === 'completed' && (me?.lastReviewStatus === 'acknowledged' || me?.lastReviewStatus === 'disputed');
  return (
    <View className={`gap-3.5 rounded-2xl border bg-surface p-4 ${prominent && !done ? 'border-ink' : 'border-line'}`} style={prominent && !done ? { borderWidth: 2 } : undefined}>
      <View className="flex-row items-start justify-between gap-3">
        <View className="flex-1 gap-1">
          <Text variant="label">Weekly check-in</Text>
          <Text variant="strong" className="text-[17px] font-semibold">{done ? 'You’re checked in' : 'Not checked in yet'}</Text>
        </View>
        {done && last ? <KindTag kind={last} /> : null}
      </View>

      <Text variant="body" className="text-[13.5px] leading-[19px]">
        {cycleCloses()}.{' '}
        {locked ? 'It’s been reviewed, so this week is on the record.' : done ? 'You can still change it.' : 'Miss two in a row and the founder can re-open your role.'}
      </Text>
      {moved && !done ? <Text variant="body" className="text-[13.5px] leading-[19px]">Your task updates this week are already filled in.</Text> : null}

      {locked ? null : (
        <View className="flex-row gap-2">
          <View className="flex-1"><Button label="Completed" size="sm" variant={done && last === 'completed' ? 'secondary' : 'primary'} onPress={() => setKind('completed')} /></View>
          <View className="flex-1"><Button label="In progress" size="sm" variant="secondary" onPress={() => setKind('in_progress')} /></View>
          <View className="flex-1"><Button label="Blocked" size="sm" variant="secondary" onPress={() => setKind('blocked')} /></View>
        </View>
      )}
      <CheckinSheet projectId={projectId} kind={kind ?? 'completed'} visible={kind !== null} onClose={() => setKind(null)} initial={initial && kind === last ? initial : undefined} roleTitle={me?.roleTitle} activity={activity} />
    </View>
  );
}
