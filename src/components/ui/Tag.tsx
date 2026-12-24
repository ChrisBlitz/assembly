import { View } from 'react-native';
import { Text } from './Text';

/** Small square-ish label (category, tech) — the quiet chip used on cards. */
export function Tag({ label, tone = 'default' }: { label: string; tone?: 'default' | 'accent' | 'live' }) {
  const box = tone === 'accent' ? 'border-ink/20 bg-ink/5' : tone === 'live' ? 'border-live/30 bg-live/10' : 'border-transparent bg-neutralSoft';
  const text = tone === 'accent' ? 'text-ink' : tone === 'live' ? 'text-live' : 'text-mute';
  return (
    <View className={`rounded-md border px-2 py-[3px] ${box}`}>
      <Text variant="meta" className={`font-mono text-[12px] font-normal ${text}`} numberOfLines={1}>{label}</Text>
    </View>
  );
}
