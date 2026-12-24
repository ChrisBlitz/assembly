import type { ReactNode } from 'react';
import { View } from 'react-native';
import { PressableScale } from './PressableScale';
import { Text } from './Text';

interface Props {
  label: string;
  active?: boolean;
  onPress?: () => void;
  icon?: ReactNode;
  size?: 'md' | 'sm';
  /** Every tone selects the same way (ink fill, white text) so chips read consistently; `accent` is kept as an alias. */
  tone?: 'solid' | 'accent' | 'brand';
}

export function Chip({ label, active, onPress, icon, size = 'md', tone = 'solid' }: Props) {
  // One selected look everywhere. (Orange is reserved for matching, so no chip is orange.)
  const on = !!active;
  void tone;
  const body = (
    <View
      className={`flex-row items-center gap-1.5 rounded-full border ${
        size === 'md' ? 'h-[40px] px-4' : 'h-[32px] px-3.5'
      } ${on ? 'border-ink bg-ink' : 'border-line bg-surface'}`}>
      {icon}
      <Text
        variant="strong"
        className={`${size === 'md' ? 'text-[14px]' : 'text-[13px]'} ${on ? 'font-semibold text-white' : 'text-ink'}`}>
        {label}
      </Text>
    </View>
  );
  return onPress ? (
    // 44pt touch target: 32 + 6 + 6 for small chips, 40 + 2 + 2 for regular ones.
    <PressableScale onPress={onPress} to={0.96} hitSlop={size === 'sm' ? 6 : 2} accessibilityLabel={active ? `${label}, selected` : label}>{body}</PressableScale>
  ) : body;
}
