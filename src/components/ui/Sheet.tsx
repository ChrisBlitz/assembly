import { pageZoom } from '@/lib/pageZoom';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Animated, Easing, KeyboardAvoidingView, Modal, PanResponder, Platform, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useShell } from '@/lib/layout';
import { useDialogLabel } from '@/lib/dialogLabel';
import { DialogSheet } from './DialogSheet';
import { Text } from './Text';

/**
 * The one bottom sheet. Handles what every sheet needs so callers don't have to:
 *  - slides up, and slides back down when closed (the modal stays mounted until the exit finishes),
 *  - drag the handle/title down to dismiss, or tap the dimmed area / Android Back,
 *  - the keyboard (content moves up instead of hiding behind it),
 *  - small phones (height is capped and the content scrolls instead of clipping).
 */
type SheetProps = { visible: boolean; onClose: () => void; title: string; children: ReactNode };

/** Phones (and small browser windows): the bottom sheet. Wide browser windows: a centred dialog with the same content. */
export function Sheet(props: SheetProps) {
  const { wide } = useShell(); // always false on phones
  return wide ? <DialogSheet {...props} /> : <BottomSheet {...props} />;
}

function BottomSheet({
  visible, onClose, title, children,
}: SheetProps) {
  const insets = useSafeAreaInsets();
  const { height: winH } = useWindowDimensions();
  const height = winH / pageZoom(); // as laid out once the browser's page zoom is applied
  const [mounted, setMounted] = useState(visible);
  const ty = useRef(new Animated.Value(height)).current; // 0 = fully open
  const fade = useRef(new Animated.Value(0)).current;
  const labelRef = useDialogLabel(title, mounted);
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; }); // keep the latest handler for the drag gesture without writing to a ref during render

  useEffect(() => {
    if (visible) {
      setMounted(true);
      ty.setValue(height);
      Animated.parallel([
        Animated.timing(ty, { toValue: 0, duration: 280, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
        Animated.timing(fade, { toValue: 1, duration: 220, useNativeDriver: true }),
      ]).start();
    } else if (mounted) {
      Animated.parallel([
        Animated.timing(ty, { toValue: height, duration: 220, easing: Easing.in(Easing.cubic), useNativeDriver: true }),
        Animated.timing(fade, { toValue: 0, duration: 200, useNativeDriver: true }),
      ]).start(({ finished }) => { if (finished) setMounted(false); });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  // Dragging the header down follows the finger; letting go past a threshold (or flicking) closes, otherwise it springs back.
  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => g.dy > 4 && Math.abs(g.dy) > Math.abs(g.dx),
    onPanResponderMove: (_, g) => { if (g.dy > 0) { ty.setValue(g.dy); fade.setValue(Math.max(0, 1 - g.dy / 400)); } },
    onPanResponderRelease: (_, g) => {
      if (g.dy > 100 || g.vy > 0.9) closeRef.current();
      else Animated.parallel([
        Animated.spring(ty, { toValue: 0, useNativeDriver: true, bounciness: 0 }),
        Animated.timing(fade, { toValue: 1, duration: 150, useNativeDriver: true }),
      ]).start();
    },
    onPanResponderTerminate: () => { Animated.spring(ty, { toValue: 0, useNativeDriver: true, bounciness: 0 }).start(); fade.setValue(1); },
  }), [ty, fade]);

  return (
    <Modal visible={mounted} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Animated.View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(23,23,26,0.38)', opacity: fade }}>
          <Pressable className="flex-1" onPress={onClose} accessibilityLabel="Close" accessibilityRole="button" />
        </Animated.View>
        <Animated.View
          ref={labelRef as never}
          accessibilityViewIsModal
          style={{ transform: [{ translateY: ty }], paddingBottom: insets.bottom + 16, maxHeight: Math.max(320, height - insets.top - 24) }}
          className="rounded-t-[24px] bg-surface px-5 pt-2.5">
          <View {...pan.panHandlers} accessibilityLabel="Drag down to close">
            <View className="mb-4 h-[5px] w-9 self-center rounded-full bg-[#D6D3CB]" />
            <Text variant="title" className="mb-4 tracking-tight">{title}</Text>
          </View>
          <ScrollView style={{ flexShrink: 1 }} bounces={false} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            {children}
          </ScrollView>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
