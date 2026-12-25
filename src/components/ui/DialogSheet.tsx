import { pageZoom } from '@/lib/pageZoom';
import { X } from 'lucide-react-native';
import { useEffect, useState, type ReactNode } from 'react';
import { Animated, Easing, Modal, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { colors } from '@/theme';
import { WEB_EXTRA } from '@/theme/webTokens';
import { useDialogLabel } from '@/lib/dialogLabel';
import { Text } from './Text';

/**
 * The desktop form of a sheet: a centred dialog (wide browser windows only; phones use the bottom sheet).
 * Fades and lifts in, closes with Escape, the close button or a click outside, and scrolls inside when tall.
 */
export function DialogSheet({ visible, onClose, title, children }: { visible: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const { height: winH } = useWindowDimensions();
  const height = winH / pageZoom(); // as laid out once the browser's page zoom is applied
  const reduce = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const [mounted, setMounted] = useState(visible);
  const [t] = useState(() => new Animated.Value(0));
  const labelRef = useDialogLabel(title, mounted);
  // Mount as soon as it's asked to open (state derived during render); unmount after the closing fade.
  if (visible && !mounted) setMounted(true);

  useEffect(() => {
    if (visible) {
      Animated.timing(t, { toValue: 1, duration: reduce ? 0 : 180, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
    } else if (mounted) {
      Animated.timing(t, { toValue: 0, duration: reduce ? 0 : 140, easing: Easing.in(Easing.cubic), useNativeDriver: false }).start(({ finished }) => { if (finished) setMounted(false); });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  return (
    <Modal visible={mounted} transparent animationType="none" onRequestClose={onClose}>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        <Animated.View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(27,25,21,0.32)', opacity: t }}>
          <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel="Close" />
        </Animated.View>
        <Animated.View
          ref={labelRef as never}
          accessibilityViewIsModal
          style={{
            width: '100%', maxWidth: 640, maxHeight: Math.max(360, height - 64), opacity: t,
            transform: [{ translateY: t.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }, { scale: t.interpolate({ inputRange: [0, 1], outputRange: [0.98, 1] }) }],
            shadowColor: '#000', shadowOpacity: 0.14, shadowRadius: 40, shadowOffset: { width: 0, height: 16 },
            // Plain styles: className isn't applied to React Native's Animated.View.
            backgroundColor: WEB_EXTRA.sunken, borderRadius: 14, borderWidth: 1, borderColor: WEB_EXTRA.borderStrong, overflow: 'hidden',
          }}>
          <View className="flex-row items-center justify-between gap-3 border-b border-line px-5 pb-4 pt-5" style={{ backgroundColor: WEB_EXTRA.sunken }}>
            <Text variant="title" className="flex-1 text-[17px] font-semibold">{title}</Text>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close"
              style={(s) => ({ width: 32, height: 32, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: (s as { hovered?: boolean }).hovered ? colors.raised : 'transparent' })}>
              <X size={18} color={colors.mute} />
            </Pressable>
          </View>
          <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ padding: 20, paddingTop: 18 }} keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}
