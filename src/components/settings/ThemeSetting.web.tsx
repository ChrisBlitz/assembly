import { Check } from 'lucide-react-native';
import { Pressable, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { scheme, setThemeMode, themeMode } from '@/theme/scheme';
import type { ThemeMode } from '@/theme/themeResolve';
import { colors } from '@/theme';
import { WEB_EXTRA } from '@/theme/webTokens';

const OPTIONS: { mode: ThemeMode; label: string; hint: string }[] = [
  { mode: 'light', label: 'Light', hint: 'Warm off-white' },
  { mode: 'dark', label: 'Dark', hint: 'Easy on the eyes at night' },
  { mode: 'system', label: 'Match my device', hint: 'Follows your computer' },
];

/** Light, Dark, or follow the device. The page reloads on choosing so every screen starts with the right colours. */
export function ThemeSetting() {
  return (
    <View style={{ gap: 10 }}>
      <View className="mt-2 gap-0.5">
        <Text variant="section">Appearance</Text>
        <Text variant="meta">{themeMode === 'system' ? `Following your device (currently ${scheme}).` : 'Applies to the website. Your choice is remembered on this device.'}</Text>
      </View>
      <View accessibilityRole={'radiogroup' as never} accessibilityLabel="Appearance" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {OPTIONS.map((o) => {
          const on = themeMode === o.mode;
          return (
            <Pressable key={o.mode} accessibilityRole="radio" aria-checked={on} accessibilityLabel={`${o.label}. ${o.hint}`}
              onPress={() => { if (!on) setThemeMode(o.mode); }}
              style={(st) => ({ flexGrow: 1, flexBasis: 150, minHeight: 64, paddingHorizontal: 16, paddingVertical: 12, borderRadius: 12, borderWidth: 1, justifyContent: 'center', gap: 2,
                borderColor: on ? colors.ink : WEB_EXTRA.borderStrong, backgroundColor: on ? colors.ink : (st as { hovered?: boolean }).hovered ? WEB_EXTRA.sunken : colors.surface })}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                {on ? <Check size={15} color={colors.onInk} strokeWidth={3} /> : null}
                <Text variant="strong" style={{ color: on ? colors.onInk : colors.ink, fontSize: 15 }}>{o.label}</Text>
              </View>
              <Text variant="caption" style={{ color: on ? colors.onInk : colors.faint, opacity: on ? 0.8 : 1, fontSize: 12.5 }}>{o.hint}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
