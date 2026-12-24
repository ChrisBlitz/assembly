import { Check, ChevronDown } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { Platform } from 'react-native';
import { PressableScale } from './PressableScale';

const WEB = Platform.OS === 'web';
import { Sheet } from './Sheet';
import { Text } from './Text';
import { select } from '@/lib/haptics';
import { colors } from '@/theme';

/** A labelled "dropdown" row that opens a bottom sheet of single-choice options. */
export function DropdownField<T extends string>({ label, value, options, onChange, icon, error, placeholder = 'Select', big }: {
  label: string; value: T | null; options: { value: T; label: string; hint?: string }[]; onChange: (v: T) => void;
  icon?: ReactNode; error?: string; placeholder?: string; /** Browser only, opt-in: matches the roomier Create project fields. */ big?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.value === value);
  return (
    <View className="gap-2">
      <Text variant="strong" className={WEB && big ? 'text-[15px] font-semibold' : 'text-[13px]'}>{label}</Text>
      <PressableScale onPress={() => setOpen(true)} to={0.99} accessibilityLabel={`${label}: ${current?.label ?? placeholder}`}>
        <View
          className={`${WEB ? (big ? 'h-[54px] rounded-xl bg-surface px-[18px]' : 'h-[36px] rounded-lg bg-surface px-3') : 'h-[54px] rounded-xl bg-[#FAF9F6] px-3.5'} flex-row items-center gap-3 border ${error ? 'border-danger/60' : WEB ? 'border-[#D3CEC1]' : 'border-line'}`}>
          {icon ? <View className="h-8 w-8 items-center justify-center rounded-lg bg-ink/5">{icon}</View> : null}
          <Text variant="strong" className={`flex-1 ${WEB && big ? 'text-[17px] font-medium' : 'text-[16px]'} ${current ? '' : 'text-faint'}`}>{current?.label ?? placeholder}</Text>
          <ChevronDown size={18} color={colors.faint} />
        </View>
      </PressableScale>
      {error ? <Text variant="caption" className="text-danger">{error}</Text> : null}

      <Sheet visible={open} onClose={() => setOpen(false)} title={label}>
        <ScrollView style={{ maxHeight: 420 }} showsVerticalScrollIndicator={false}>
          {options.map((o) => {
            const on = o.value === value;
            return (
              <PressableScale key={o.value} onPress={() => { select(); onChange(o.value); setOpen(false); }} to={0.99} haptic={false}>
                <View className={`flex-row items-center gap-3 rounded-2xl px-4 py-3.5 ${on ? 'bg-ink/5' : ''}`}>
                  <View className="flex-1">
                    <Text variant="strong" className={`text-[16px] ${on ? 'text-ink' : ''}`}>{o.label}</Text>
                    {o.hint ? <Text variant="caption" className="mt-0.5">{o.hint}</Text> : null}
                  </View>
                  {on ? <Check size={20} color={colors.ink} /> : null}
                </View>
              </PressableScale>
            );
          })}
        </ScrollView>
      </Sheet>
    </View>
  );
}
