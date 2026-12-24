import { View } from 'react-native';
import { PressableScale } from './PressableScale';
import { Text } from './Text';
import { select } from '@/lib/haptics';
import { colors } from '@/theme';

const SHADOW = { shadowColor: colors.ink, shadowOpacity: 0.1, shadowRadius: 2, shadowOffset: { width: 0, height: 1 }, elevation: 1 };

/** Equal-width segmented tabs: the active one sits raised on a white pill. */
export function UnderlineTabs<T extends string>({ tabs, value, onChange }: {
  tabs: { key: T; label: string; badge?: number }[]; value: T; onChange: (k: T) => void;
}) {
  return (
    <View accessibilityRole="tablist" className="flex-row gap-1 rounded-xl bg-raised p-1">
      {tabs.map((t) => {
        const on = t.key === value;
        return (
          <PressableScale key={t.key} onPress={() => { select(); onChange(t.key); }} haptic={false} to={0.98} style={{ flex: 1 }} role="tab" selected={on} accessibilityLabel={t.badge ? `${t.label}, ${t.badge}` : t.label}>
            <View className={`h-[38px] items-center justify-center rounded-[9px] ${on ? 'bg-surface' : ''}`} style={on ? SHADOW : undefined}>
              <View className="flex-row items-center gap-1.5">
                <Text variant="strong" className={`${tabs.length > 3 ? 'text-[12.5px]' : 'text-[13.5px]'} ${on ? 'text-ink' : 'text-faint'}`}>{t.label}</Text>
                {t.badge ? <View className="min-w-[18px] items-center rounded-full bg-ink px-1.5"><Text variant="caption" className="text-[12px] font-bold text-white">{t.badge}</Text></View> : null}
              </View>
            </View>
          </PressableScale>
        );
      })}
    </View>
  );
}
