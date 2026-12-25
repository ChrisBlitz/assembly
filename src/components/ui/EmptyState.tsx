import type { LucideIcon } from 'lucide-react-native';
import { View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { Button } from './Button';
import { Text } from './Text';
import { colors } from '@/theme';

export function EmptyState({
  icon: Icon, title, body, actionLabel, onAction,
}: { icon?: LucideIcon; title: string; body?: string; actionLabel?: string; onAction?: () => void }) {
  return (
    <Animated.View entering={FadeIn.duration(350)} className="items-center px-8 py-14">
      {Icon ? (
        <View className="h-14 w-14 items-center justify-center rounded-2xl border border-line bg-surface">
          <Icon size={26} color={colors.mute} />
        </View>
      ) : null}
      <Text variant="heading" className={`${Icon ? 'mt-4' : ''} text-center text-[16px]`}>{title}</Text>
      {body ? <Text variant="soft" className="mt-1.5 text-center text-[14px]">{body}</Text> : null}
      {actionLabel && onAction ? (
        <View className="mt-6"><Button label={actionLabel} variant="secondary" onPress={onAction} /></View>
      ) : null}
    </Animated.View>
  );
}
