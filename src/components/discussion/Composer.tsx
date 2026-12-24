import { ArrowUp } from 'lucide-react-native';
import { useState } from 'react';
import { Platform, TextInput, View } from 'react-native';
import { Alert } from '@/lib/alert';
import { Avatar } from '@/components/ui/Avatar';
import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import { BODY_MAX, insertMention, mentionQuery, mentionSuggestions, splitMentions } from '@/lib/discussion';
import { friendlyMessage } from '@/lib/errors';
import { linkify } from '@/lib/linkify';
import { openUrl } from '@/lib/links';
import { success, warn } from '@/lib/haptics';
import { colors } from '@/theme';
import type { User } from '@/types';

/** A message box with @mention suggestions from the team. Sends on the arrow; keeps the text if sending fails. */
export function Composer({ members, meId, placeholder, onSend, label }: { members: User[]; meId: string; placeholder: string; onSend: (body: string) => Promise<void>; label: string }) {
  const [text, setText] = useState(''); const [busy, setBusy] = useState(false);
  const q = mentionQuery(text);
  const picks = q === null ? [] : mentionSuggestions(q, members, meId);
  const ready = !!text.trim() && !busy;
  const send = async () => {
    if (!ready) return;
    setBusy(true);
    try { await onSend(text); setText(''); success(); }
    catch (e) { warn(); Alert.alert('Couldn’t send', friendlyMessage(e)); } finally { setBusy(false); }
  };
  return (
    <View className="gap-2">
      {picks.length > 0 ? (
        <View className="flex-row flex-wrap gap-1.5">
          {picks.map((u) => (
            <PressableScale key={u.id} onPress={() => setText((t) => insertMention(t, u.handle))} haptic={false} accessibilityLabel={`Mention ${u.name}`}>
              <View className="flex-row items-center gap-1.5 rounded-full border border-line bg-surface py-1 pl-1 pr-2.5"><Avatar user={u} size={20} /><Text variant="strong" className="text-[12.5px]">@{u.handle}</Text></View>
            </PressableScale>
          ))}
        </View>
      ) : null}
      <View className="flex-row items-end gap-2 rounded-xl border border-line bg-[#FAF9F6] py-1.5 pl-3.5 pr-1.5">
        <TextInput value={text} onChangeText={setText} placeholder={placeholder} placeholderTextColor={colors.faint} multiline maxLength={BODY_MAX}
          accessibilityLabel={label} style={{ fontFamily: 'Geist_400Regular', maxHeight: 120 }} className="min-h-[34px] flex-1 py-1.5 text-[14.5px] text-ink" />
        <PressableScale onPress={send} disabled={!ready} accessibilityLabel="Send">
          <View className={`h-[34px] w-[34px] items-center justify-center rounded-[10px] ${ready ? 'bg-ink' : 'bg-raised'}`}><ArrowUp size={17} color={ready ? colors.onInk : colors.faint} /></View>
        </PressableScale>
      </View>
    </View>
  );
}

/** Message text with teammates' @handles in bold accent. */
export function MessageText({ body, handles }: { body: string; handles: string[] }) {
  return (
    <Text variant="body" className="text-[14px] leading-[20px] text-ink">
      {splitMentions(body, handles).map((p, i) => (p.mention ? <Text key={i} variant="body" className="text-[14px] font-semibold text-ink">{p.text}</Text> : linkify(p.text).map((l, j) => (l.url
        ? <Text key={`${i}-${j}`} variant="body" accessibilityRole="link" onPress={Platform.OS === 'web' ? undefined : () => { void openUrl(l.url); }} style={{ textDecorationLine: 'underline' }} className="text-[14px] font-medium text-ink"
            {...(Platform.OS === 'web' ? ({ href: l.url, hrefAttrs: { target: '_blank', rel: 'noopener noreferrer' } } as object) : {})}>{l.text}</Text>
        : l.text))))}
    </Text>
  );
}
