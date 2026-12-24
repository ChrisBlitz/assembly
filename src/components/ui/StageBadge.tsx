import { View } from 'react-native';
import { StatusPill, type PillTone } from './StatusPill';
import { Text } from './Text';
import { colors } from '@/theme';
import type { Stage } from '@/types';

/** Stage tones: Idea neutral gray, Building amber, Shipped (a launched product, stage "live") green. */
const tone: Record<Stage, PillTone> = { idea: 'neutral', building: 'warn', live: 'live' };
export const stageColor: Record<Stage, string> = { idea: colors.faint, building: colors.idea, live: colors.live };
// "Shipped", not "Live": next to "Inactive" a bare "Live" read like its opposite.
const label: Record<Stage, string> = { idea: 'Idea', building: 'Building', live: 'Shipped' };

export const stageLabel = (s: Stage) => label[s];

export function StageBadge({ stage, compact }: { stage: Stage; compact?: boolean }) {
  if (compact) {
    // On top of a cover image: a white backing so it reads over any picture.
    const c = stageColor[stage];
    return (
      <View style={{ backgroundColor: 'rgba(255,255,255,0.94)' }} className="h-[22px] flex-row items-center gap-1.5 self-start rounded-md px-2">
        <View style={{ backgroundColor: c }} className="h-1.5 w-1.5 rounded-full" />
        <Text variant="strong" style={{ color: colors.ink }} className="text-[12px] font-semibold leading-[15px]">{label[stage]}</Text>
      </View>
    );
  }
  return <StatusPill label={label[stage]} tone={tone[stage]} dot />;
}
