import { View } from 'react-native';
import { Text } from './Text';
import { colors } from '@/theme';

/**
 * A small, soft status pill. Tones carry meaning, so they're used consistently:
 *  - live:    Shipped / Active / done (green)
 *  - warn:    Building / At risk (amber)
 *  - neutral: Idea, Paused, anything without a state of its own (gray)
 * Orange is never a status: it belongs to matching (see MatchBadge).
 */
export type PillTone = 'live' | 'warn' | 'neutral';
const TONE: Record<PillTone, { bg: string; fg: string; dot: string }> = {
  live: { bg: colors.liveSoft, fg: colors.liveInk, dot: colors.live },
  warn: { bg: colors.warnSoft, fg: colors.warnInk, dot: colors.idea },
  neutral: { bg: colors.neutralSoft, fg: colors.neutralInk, dot: colors.faint },
};

export function StatusPill({ label, tone, dot = false, accessibilityLabel }: { label: string; tone: PillTone; dot?: boolean; accessibilityLabel?: string }) {
  const t = TONE[tone];
  return (
    <View accessibilityLabel={accessibilityLabel ?? label} style={{ backgroundColor: t.bg }} className="h-[22px] flex-row items-center gap-1.5 self-start rounded-md px-2">
      {dot ? <View style={{ backgroundColor: t.dot }} className="h-1.5 w-1.5 rounded-full" /> : null}
      <Text variant="strong" style={{ color: t.fg }} className="text-[12px] font-semibold leading-[15px]">{label}</Text>
    </View>
  );
}
