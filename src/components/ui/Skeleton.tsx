import { useEffect } from 'react';
import { View, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { colors } from '@/theme';

/** Softly pulsing placeholder block. */
export function Skeleton({
  height, width = '100%', radius = 12, style,
}: { height: number; width?: DimensionValue; radius?: number; style?: StyleProp<ViewStyle> }) {
  const o = useSharedValue(0.45);
  useEffect(() => {
    o.value = withRepeat(withSequence(withTiming(0.9, { duration: 750 }), withTiming(0.45, { duration: 750 })), -1);
  }, [o]);
  const anim = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View style={[{ height, width, borderRadius: radius, backgroundColor: colors.raised }, anim, style]} />;
}

export function ProjectCardSkeleton() {
  return (
    <View className="overflow-hidden rounded-[18px] border border-line bg-surface">
      <View className="gap-4 p-5">
        <View className="flex-row items-center justify-between">
          <Skeleton height={12} width={90} radius={6} />
          <Skeleton height={28} width={84} radius={14} />
        </View>
        <Skeleton height={26} width="62%" radius={8} style={{ marginTop: 6 }} />
        <View className="gap-2">
          <Skeleton height={14} width="100%" radius={7} />
          <Skeleton height={14} width="70%" radius={7} />
        </View>
      </View>
      <View className="flex-row items-center gap-3 border-t border-line px-5 py-3.5">
        <Skeleton height={26} width={64} radius={13} />
        <Skeleton height={24} width={92} radius={12} />
      </View>
    </View>
  );
}

export function ListSkeleton({ count = 3 }: { count?: number }) {
  return (
    <View className="gap-4">
      {Array.from({ length: count }).map((_, i) => <ProjectCardSkeleton key={i} />)}
    </View>
  );
}
