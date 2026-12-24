import { useState } from 'react';
import type { ReactNode } from 'react';
import { Platform, TextInput, View, type TextInputProps } from 'react-native';
import { Text } from './Text';
import { colors } from '@/theme';
import { textScale as T } from '@/lib/textScale';

import { WEB_EXTRA } from '@/theme/webTokens';
interface Props extends TextInputProps {
  label: string;
  error?: string;
  hint?: string;
  /** Permanent explanation shown right under the question (not inside the box), so the box itself can stay empty. */
  help?: string;
  /** Show a live `n/max` counter. */
  counter?: number;
  /** Icon shown inside the field, left. */
  leftIcon?: ReactNode;
  /** Browser only, opt-in: roomier box, larger and bolder text (used by the Create project form). */
  big?: boolean;
}

const WEB = Platform.OS === 'web';

export function Field({ label, error, hint, help, counter, multiline, leftIcon, big, ...props }: Props) {
  const [focused, setFocused] = useState(false);
  if (WEB) {
    // Browsers (web design): 36px input / textarea with a strong border, 8px radius, 13.5px text; label 13/500; hint 12.5.
    return (
      <View style={{ gap: 6 }}>
        <Text variant="strong" style={{ fontSize: (big ? 15 : 13) * T, lineHeight: (big ? 21 : 18) * T, fontFamily: big ? 'Geist_600SemiBold' : 'Geist_500Medium' }}>{label}</Text>
        {help ? <FieldHelp text={help} big={big} /> : null}
        <View style={{ flexDirection: 'row', alignItems: multiline ? 'flex-start' : 'center', gap: 8, borderWidth: 1, borderRadius: big ? 12 : 8, backgroundColor: colors.surface, paddingHorizontal: big ? 18 : 12, minHeight: multiline ? (big ? 150 : 84) : big ? 54 : 36, paddingVertical: multiline ? (big ? 16 : 10) : 0, borderColor: error ? colors.danger : focused ? colors.ink : WEB_EXTRA.borderStrong }}>
          {leftIcon}
          <TextInput
            accessibilityLabel={label.replace(/\s*\*$/, '').trim() + (label.trim().endsWith('*') ? ', required' : '')}
            aria-invalid={error ? true : undefined}
            {...props}
            multiline={multiline}
            placeholderTextColor={colors.faint}
            selectionColor={colors.ink}
            onFocus={(e) => { setFocused(true); props.onFocus?.(e); }}
            onBlur={(e) => { setFocused(false); props.onBlur?.(e); }}
            style={[{ flex: 1, fontFamily: big ? 'Geist_500Medium' : 'Geist_400Regular', fontSize: (big ? 17 : 13.5) * T, lineHeight: (big ? 25 : 20) * T, color: big ? colors.ink : colors.mute, outlineStyle: 'none' as never, minHeight: multiline ? (big ? 116 : 64) : big ? 52 : 34 }, props.style]}
          />
        </View>
        {error || hint || counter ? (
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
            <View style={{ flex: 1 }}>{error ? <Text role="alert" variant="caption" style={{ fontSize: 12.5 * T, color: colors.danger }}>{error}</Text> : hint ? <Text variant="caption" style={{ fontSize: 12.5 * T }}>{hint}</Text> : null}</View>
            {counter ? <Text variant="caption" style={{ fontSize: 12.5 * T }}>{(props.value ?? '').length}/{counter}</Text> : null}
          </View>
        ) : null}
      </View>
    );
  }
  return (
    <View className="gap-2">
      <Text variant="strong" className="text-[13px]">{label}</Text>
      {help ? <FieldHelp text={help} /> : null}
      <View className={`flex-row items-center gap-3 rounded-xl border bg-[#FAF9F6] px-3.5 ${multiline ? 'min-h-[120px] items-start pt-3.5' : 'h-[54px]'} ${error ? 'border-danger/60' : focused ? 'border-ink/60' : 'border-line'}`}>
        {leftIcon}
        <TextInput
          accessibilityLabel={label.replace(/\s*\*$/, '').trim() + (label.trim().endsWith('*') ? ', required' : '')}
          {...props}
          multiline={multiline}
          maxFontSizeMultiplier={1.25}
          placeholderTextColor={colors.faint}
          selectionColor={colors.ink}
          onFocus={(e) => { setFocused(true); props.onFocus?.(e); }}
          onBlur={(e) => { setFocused(false); props.onBlur?.(e); }}
          textAlignVertical={multiline ? 'top' : 'center'}
          className={`flex-1 text-[16px] text-ink ${multiline ? 'min-h-[100px] pb-3' : 'h-full'}`}
        />
      </View>
      <View className="flex-row justify-between gap-3">
        <View className="flex-1">
          {error ? <Text role="alert" variant="caption" className="text-danger">{error}</Text> : hint ? <Text variant="caption">{hint}</Text> : null}
        </View>
        {counter ? <Text variant="caption">{(props.value ?? '').length}/{counter}</Text> : null}
      </View>
    </View>
  );
}

/** The explanation under a question: muted, a touch smaller than the label, never inside the box. */
export function FieldHelp({ text, big }: { text: string; big?: boolean }) {
  return <Text variant="caption" style={{ fontSize: (big ? 14 : 12.5) * T, lineHeight: (big ? 20 : 18) * T, marginTop: -2 }}>{text}</Text>;
}
