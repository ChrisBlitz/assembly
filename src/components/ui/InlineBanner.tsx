import { AlertCircle } from 'lucide-react-native';
import { View } from 'react-native';
import { PressableScale } from './PressableScale';
import { Text } from './Text';
import { colors } from '@/theme';

export function InlineBanner({
  message, actionLabel, onAction,
}: { message: string; actionLabel?: string; onAction?: () => void }) {
  return (
    <View accessibilityRole="alert" className="flex-row items-center gap-3 rounded-2xl border border-danger/30 bg-danger/10 px-4 py-3.5">
      <AlertCircle size={18} color={colors.danger} />
      <Text variant="strong" className="flex-1 text-[14px] leading-[19px] text-danger">{message}</Text>
      {actionLabel && onAction ? (
        <PressableScale to={0.92} onPress={onAction} hitSlop={8}>
          <Text variant="strong" className="text-[14px] font-semibold text-ink">{actionLabel}</Text>
        </PressableScale>
      ) : null}
    </View>
  );
}
