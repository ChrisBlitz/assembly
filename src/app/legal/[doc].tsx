import { useLocalSearchParams } from 'expo-router';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BackButton } from '@/components/ui/BackButton';
import { Text } from '@/components/ui/Text';
import { LEGAL, type LegalDoc } from '@/lib/legal';
import { usePage } from '@/lib/layout';

/** Privacy Policy and Terms of Service. Reachable signed in or out (the sign-up form links here). */
export default function Legal() {
  const { doc } = useLocalSearchParams<{ doc: string }>();
  const insets = useSafeAreaInsets();
  // Browser layout (no-ops on phones): centred page width.
  const head = usePage('reading');
  const body = usePage('reading', false);
  const d = LEGAL[(doc === 'terms' ? 'terms' : 'privacy') as LegalDoc];
  return (
    <View className="flex-1 bg-bg">
      <View style={[{ paddingTop: insets.top + 8 }, head]} className="px-5 pb-2"><BackButton /></View>
      {/* Focusable and named, so a keyboard user can Tab to the text and scroll it with the arrow keys, Space and PageDown (browser). */}
      <ScrollView tabIndex={0} role="region" accessibilityLabel={d.title} showsVerticalScrollIndicator={false} contentContainerStyle={[{ paddingHorizontal: 20, paddingBottom: insets.bottom + 40 }, body]}>
        <Text variant="hero" className="text-[26px] leading-[31px]">{d.title}</Text>
        <Text variant="soft" className="mb-6 mt-2 text-[15px] leading-[22px]">{d.intro}</Text>
        {d.sections.map((s) => (
          <View key={s.heading} className="mb-6 gap-2.5">
            <Text variant="section" className="text-[17px]">{s.heading}</Text>
            {s.body.map((p) => <Text key={p} variant="soft" className="text-[14.5px] leading-[22px]">{p}</Text>)}
          </View>
        ))}
      </ScrollView>
    </View>
  );
}
