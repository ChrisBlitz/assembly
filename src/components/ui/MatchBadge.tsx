import { View } from 'react-native';
import { Text } from './Text';
import { colors } from '@/theme';

/** The match % with your profile — the headline number, and one of the only two places orange is used. */
export function MatchBadge({ score, size = 'md' }: { score: number; size?: 'sm' | 'md' }) {
  return (
    <View accessibilityLabel={`${score}% match with your profile`} style={{ backgroundColor: colors.accentSoft }}
      className={`items-center justify-center self-start rounded-lg ${size === 'md' ? 'h-[30px] min-w-[52px] px-2.5' : 'h-[24px] min-w-[44px] px-2'}`}>
      <Text variant="strong" style={{ color: colors.accentInk }} className={`${size === 'md' ? 'text-[16px] leading-[20px]' : 'text-[13px] leading-[16px]'} font-bold`}>{score}%</Text>
    </View>
  );
}

/** A role chip; `fits` (the role uses one of your skills) is the other place orange appears. */
export function RoleChip({ title, fits }: { title: string; fits: boolean }) {
  return (
    <View accessibilityLabel={fits ? `${title}, fits your skills` : title} style={{ backgroundColor: fits ? colors.accentSoft : colors.neutralSoft }} className="rounded-[7px] px-[9px] py-[5px]">
      <Text variant="strong" style={{ color: fits ? colors.accentInk : colors.neutralInk }} className="text-[12.5px] font-medium" numberOfLines={1}>{title}</Text>
    </View>
  );
}
