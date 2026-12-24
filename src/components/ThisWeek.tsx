import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { Tx } from '@/components/web/ui';
import { useMyModeration, useMyWeek, weekLines } from '@/lib/trustCare';
import { colors } from '@/theme';
import { WEB_EXTRA } from '@/theme/webTokens';

/** One quiet line under the greeting: what happened this week. Also tells you, plainly, if your account is limited. */
export function ThisWeek() {
  const w = useMyWeek(); const m = useMyModeration();
  const lines = w.data ? weekLines(w.data) : [];
  const until = m.data?.restrictedUntil;
  if (!lines.length && !until) return null;
  return (
    <View style={{ gap: 6 }}>
      {until ? (
        <Pressable accessibilityRole="link" onPress={() => router.push('/moderation' as never)} style={{ borderWidth: 1, borderColor: colors.danger, borderRadius: 10, padding: 12 }}>
          <Tx s={13.5} w={600}>Your account is limited until {new Date(until).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}.</Tx>
          <Tx s={13} tone="ink2">You can read everything. Open this to see why, and to appeal.</Tx>
        </Pressable>
      ) : null}
      {lines.length ? <View accessibilityLabel="This week" style={{ borderWidth: 1, borderColor: WEB_EXTRA.borderStrong, borderRadius: 10, paddingVertical: 10, paddingHorizontal: 14 }}><Tx s={13.5} tone="ink2"><Tx s={13.5} w={600}>This week: </Tx>{lines.join(' · ')}</Tx></View> : null}
    </View>
  );
}
