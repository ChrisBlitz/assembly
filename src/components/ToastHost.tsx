import { AlertCircle, Check, Info } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import { useShell } from '@/lib/layout';
import { subscribeToasts, type ToastItem } from '@/lib/toast';
import { colors } from '@/theme';

const tones = {
  success: { color: colors.live, Icon: Check },
  error: { color: colors.danger, Icon: AlertCircle },
  info: { color: colors.ink, Icon: Info },
} as const;

/** Drop one in the root layout, and one inside any native-modal screen that needs toasts. */
export function ToastHost() {
  const insets = useSafeAreaInsets();
  const { wide } = useShell(); // browsers ≥768px: a compact toast in the top-right corner (always false on phones)
  const [item, setItem] = useState<ToastItem | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () =>
      subscribeToasts((t) => {
        if (timer.current) clearTimeout(timer.current);
        setItem(t);
        timer.current = setTimeout(() => setItem(null), t.actionLabel ? 5000 : 3200);
      }),
    [],
  );

  if (!item) return null;
  const { color, Icon } = tones[item.tone ?? 'success'];

  return (
    <Animated.View
      key={item.id}
      entering={FadeInUp.duration(260)}
      exiting={FadeOutUp.duration(180)}
      style={wide ? { position: 'absolute', top: 20, right: 24, width: 380, zIndex: 100 } : { position: 'absolute', top: insets.top + 8, left: 16, right: 16, zIndex: 100 }}>
      <View
        accessibilityLiveRegion="polite"
        className={wide ? 'flex-row items-center gap-3 rounded-xl border border-line bg-surface px-3.5 py-3' : 'flex-row items-center gap-3 rounded-2xl border border-line bg-raised px-4 py-3.5'}
        style={wide ? { shadowColor: '#1B1915', shadowOpacity: 0.1, shadowRadius: 24, shadowOffset: { width: 0, height: 8 } } : { shadowColor: '#000', shadowOpacity: 0.4, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 12 }}>
        <View style={{ backgroundColor: `${color}22`, borderRadius: wide ? 8 : 16 }} className="h-8 w-8 items-center justify-center">
          <Icon size={18} color={color} strokeWidth={2.6} />
        </View>
        <View className="flex-1">
          <Text variant="strong" className="text-[15px]" numberOfLines={2}>{item.title}</Text>
          {item.message ? <Text variant="meta" className="mt-0.5" numberOfLines={2}>{item.message}</Text> : null}
        </View>
        {item.actionLabel && item.onAction ? (
          <PressableScale onPress={() => { item.onAction?.(); setItem(null); }} hitSlop={8}>
            <Text variant="strong" className="text-[14px] font-semibold text-ink">{item.actionLabel}</Text>
          </PressableScale>
        ) : null}
      </View>
    </Animated.View>
  );
}
