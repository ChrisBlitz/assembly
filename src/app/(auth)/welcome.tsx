import { router } from 'expo-router';
import { ArrowRight } from 'lucide-react-native';
import { View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '@/components/ui/Button';
import { LogoMark } from '@/components/ui/LogoMark';
import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import { colors } from '@/theme';
import { usePage, usePageTitle } from '@/lib/layout';

import { pick } from '@/theme/scheme';
/** Decorative block grid: 1 = ink, 2 = accent, 0 = outline. */
const GRID = Array.from({ length: 24 }, (_, i) => (i === 9 ? 2 : [1, 2, 7, 8, 14, 15, 20].includes(i) ? 1 : 0));

/** Splash: logo, two lines, one button. */
export default function Welcome() {
  const insets = useSafeAreaInsets();
  // Browser layout (no-ops on phones): centred page width.
  const head = usePage('form');
  usePageTitle('Welcome');
  return (
    <View className="flex-1 bg-bg px-6" style={[{ paddingTop: insets.top + 12, paddingBottom: Math.max(insets.bottom, 20) }, head]}>
      <Animated.View entering={FadeIn.duration(500)}>
        <View className="mt-5 flex-row items-center gap-2.5">
          <LogoMark size={23} />
          <Text variant="strong" className="text-[17px] font-semibold tracking-tight">Assembly</Text>
        </View>
      </Animated.View>

      <View className="flex-1 justify-center gap-7 py-6">
        <Animated.View entering={FadeIn.delay(100).duration(600)} style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -3 }}>
          {GRID.map((g, i) => (
            <View key={i} style={{ width: `${100 / 6}%`, padding: 3 }}>
              <View style={{ aspectRatio: 1, borderRadius: 6, borderWidth: 1, backgroundColor: g === 2 ? colors.ink : g === 1 ? colors.ink : 'transparent', borderColor: g === 2 ? colors.ink : g === 1 ? colors.ink : pick('#D9D6CE', '#4A4741') }} />
            </View>
          ))}
        </Animated.View>
        <Animated.View entering={FadeInDown.delay(150).duration(500)} style={{ gap: 20 }}>
          <Text variant="hero" className="text-[38px] leading-[40px]">Real projects.{'\n'}Real teammates.</Text>
          <View className="gap-3">
            {[
              ['1', 'Find a project that fits your skills'],
              ['2', 'Join the team and build it together'],
              ['3', 'Ship it and keep proof of what you built'],
            ].map(([n, t]) => (
              <View key={n} className="flex-row items-center gap-3">
                <Text variant="strong" className="w-5 font-mono text-[12px] text-ink">0{n}</Text>
                <Text variant="soft" className="flex-1 text-[15px] leading-[21px]">{t}</Text>
              </View>
            ))}
          </View>
          <Text variant="caption" className="text-[12.5px]">New to building with others? That’s fine — many teams welcome beginners.</Text>
        </Animated.View>
      </View>

      <Animated.View entering={FadeInDown.delay(300).duration(500)}>
        <Button label="Get Started" full icon={<ArrowRight size={18} color={colors.onInk} />} onPress={() => router.push('/sign-in?mode=up')} />
        <View className="mt-4 h-11 flex-row items-center justify-center gap-1.5">
          <Text variant="meta" className="text-[14px]">Already have an account?</Text>
          <PressableScale onPress={() => router.push('/sign-in?mode=in')} hitSlop={10} haptic={false}><Text variant="strong" className="text-[14px] font-semibold">Log in</Text></PressableScale>
        </View>
      </Animated.View>
    </View>
  );
}
