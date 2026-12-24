import { useState } from 'react';
import { View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Text } from '@/components/ui/Text';
import { suggestTag } from '@/lib/suggestTag';
import type { TagKind } from '@/lib/tagCheck';

/** Under a skill or interest box (phone and settings): matching entries from the approved list, the reason when what was typed is not on it, and a way to suggest it. */
export function TagSuggest({ kind, hits, error, typed, onPick, route }: { kind: TagKind; hits: string[]; error?: { reason: string; suggestable?: boolean } | null; typed: string; onPick: (n: string) => void; route: string }) {
  const [sent, setSent] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const send = async () => { try { await suggestTag(kind, typed, route); setSent(typed.trim()); setFailed(false); } catch { setFailed(true); } };
  if (!hits.length && !error) return null;
  return (
    <View className="gap-2">
      {hits.length ? <View className="flex-row flex-wrap gap-2">{hits.map((n) => <Chip key={n} size="sm" label={n} onPress={() => onPick(n)} />)}</View> : null}
      {error ? (
        <View accessibilityRole="alert" className="gap-2">
          <Text variant="caption" className="text-[13px] text-idea">{error.reason}</Text>
          {error.suggestable && typed.trim() ? (sent === typed.trim()
            ? <Text variant="caption" className="text-[13px]">Thanks, we’ll review “{sent}”.</Text>
            : <View className="flex-row items-center gap-3 self-start"><Button size="sm" variant="secondary" label={`Suggest “${typed.trim().slice(0, 30)}”`} onPress={send} />{failed ? <Text variant="caption" className="text-[12.5px] text-idea">Couldn’t send that. Try again later.</Text> : null}</View>) : null}
        </View>
      ) : null}
    </View>
  );
}
