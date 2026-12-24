import type { ReactNode } from 'react';
import { Platform, View } from 'react-native';
import { PressableScale } from './PressableScale';
import { Text } from './Text';

interface Props {
  label: string;
  onPress?: () => void;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'md' | 'sm';
  icon?: ReactNode;
  disabled?: boolean;
  full?: boolean;
}

export function Button({
  label, onPress, variant = 'primary', size = 'md', icon, disabled, full,
}: Props) {
  // Browsers (web design): lg 40px / radius 10 / 14px, sm 28px / radius 7 / 12px. Phones keep 52px / 36px.
  const web = Platform.OS === 'web';
  const h = web ? (size === 'md' ? 'h-[40px]' : 'h-[28px]') : size === 'md' ? 'h-[52px]' : 'h-[36px]';
  const px = web ? (size === 'md' ? 'px-4' : 'px-2.5') : size === 'md' ? 'px-6' : 'px-3';
  const textClass = web ? (size === 'md' ? 'text-[14px]' : 'text-[12px]') : size === 'md' ? 'text-[16px]' : 'text-[13px]';
  const radius = web ? (size === 'md' ? 'rounded-[10px]' : 'rounded-[7px]') : size === 'md' ? 'rounded-[14px]' : 'rounded-xl';

  const inner = (color: string) => (
    <View className="flex-row items-center justify-center gap-2">
      {icon}
      <Text variant="strong" numberOfLines={1} className={`${textClass} font-semibold ${color}`}>
        {label}
      </Text>
    </View>
  );

  return (
    <PressableScale onPress={onPress} disabled={disabled} to={0.97} hitSlop={size === 'sm' ? 4 : undefined} style={{ opacity: disabled ? 0.4 : 1, alignSelf: full ? 'stretch' : 'auto' }}>
      {variant === 'primary' ? (
        <View className={`${h} ${px} items-center justify-center ${radius} bg-ink`}>{inner('text-white')}</View>
      ) : (
        <View
          className={`${h} ${px} items-center justify-center ${radius} ${
            variant === 'secondary' ? 'bg-surface border border-line' : variant === 'danger' ? 'bg-danger/10 border border-danger/20' : ''
          }`}>
          {inner(variant === 'danger' ? 'text-danger' : variant === 'ghost' ? 'text-ink' : 'text-ink')}
        </View>
      )}
    </PressableScale>
  );
}
