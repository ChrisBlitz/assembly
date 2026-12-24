import { createContext, useContext, type ReactNode } from 'react';
import { Platform, Pressable, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { tap } from '@/lib/haptics';

const WEB = Platform.OS === 'web';
/**
 * Browsers: react-native-web draws a button role as a real <button>, and a <button> can't contain another one. So a
 * pressable inside another pressable (an "Apply" inside a card) uses the link role there. Phones are unaffected.
 */
export const InsidePress = createContext(false);

interface Props {
  children: ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
  disabled?: boolean;
  /** Scale while pressed. Convention: 0.985 cards/rows · 0.97 buttons · 0.96 chips · 0.9 icon buttons. */
  to?: number;
  haptic?: boolean;
  className?: string;
  style?: StyleProp<ViewStyle>;
  hitSlop?: number;
  /** Browsers: dim slightly on hover (default). Cards turn it off and darken their border instead. */
  hoverDim?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  /** Toggle buttons (save, filters): announced as pressed / not pressed. */
  pressed?: boolean;
  /** Use 'tab' for a tab in a tablist; the default is a button. */
  role?: 'button' | 'tab';
  selected?: boolean;
}

/**
 * The one press behaviour for the whole app: a quick spring-scale plus a slight dim
 * (so the press reads even on large, low-contrast surfaces), and a light haptic.
 */
export function PressableScale({
  children, onPress, onLongPress, disabled, to = 0.985, haptic = true, className, style, hitSlop, hoverDim = true, accessibilityLabel, accessibilityHint, pressed, role, selected,
}: Props) {
  const nested = useContext(InsidePress);
  const scale = useSharedValue(1);
  const dim = useSharedValue(1);
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }], opacity: dim.value }));
  return (
    <Animated.View style={[anim, style]}>
      <Pressable
        disabled={disabled}
        hitSlop={hitSlop}
        className={className}
        accessibilityRole={role ?? (WEB && nested ? 'link' : 'button')}
        aria-pressed={pressed}
        aria-selected={selected}
        accessibilityLabel={accessibilityLabel}
        accessibilityHint={accessibilityHint}
        onLongPress={onLongPress}
        // Browsers: a light dim on mouse hover (phones never get hover events; guarded anyway).
        onHoverIn={WEB && hoverDim && !disabled ? () => dim.set(withTiming(0.86, { duration: 90 })) : undefined}
        onHoverOut={WEB && hoverDim ? () => dim.set(withTiming(1, { duration: 140 })) : undefined}
        accessibilityState={{ disabled: !!disabled }}
        onPressIn={() => {
          scale.value = withSpring(to, { damping: 20, stiffness: 420 });
          dim.value = withTiming(0.82, { duration: 70 });
        }}
        onPressOut={() => {
          scale.value = withSpring(1, { damping: 16, stiffness: 320 });
          dim.value = withTiming(1, { duration: 160 });
        }}
        onPress={() => {
          if (haptic) tap();
          onPress?.();
        }}>
        <InsidePress.Provider value>{children}</InsidePress.Provider>
      </Pressable>
    </Animated.View>
  );
}
