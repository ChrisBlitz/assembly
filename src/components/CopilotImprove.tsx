import { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { callCopilot } from '@/lib/copilotDraft';
import { colors } from '@/theme';
import { WEB_EXTRA } from '@/theme/webTokens';

export type ImprovableField = 'tagline' | 'description' | 'mvp_in' | 'mvp_out';

/** "Improve with Copilot" under one field of a project the owner is editing. The suggestion replaces the text only on "Use this". */
export function CopilotImprove({ projectId, field, text, onUse }: { projectId: string; field: ImprovableField; text: string; onUse: (t: string) => void }) {
  const [open, setOpen] = useState(false); const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null);
  const [suggestion, setSuggestion] = useState<{ text: string; what_changed: string } | null>(null);
  const run = async () => {
    setBusy(true); setError(null);
    const r = await callCopilot<{ suggestion: { text: string; what_changed: string } }>({ mode: 'rewrite', projectId, field, text, instruction: note });
    setBusy(false);
    if (!r.ok || typeof r.data.suggestion?.text !== 'string') { setError(r.ok ? 'The Copilot isn’t available right now. Try again in a moment.' : r.error); return; }
    setSuggestion(r.data.suggestion);
  };
  if (!open) return <Pressable accessibilityRole="button" onPress={() => setOpen(true)} style={{ alignSelf: 'flex-start', marginTop: -10 }}><Text variant="caption" className="text-[12.5px] text-ink underline">Improve with Copilot</Text></Pressable>;
  return (
    <View style={{ marginTop: -8, backgroundColor: WEB_EXTRA.sunken, borderRadius: 12, padding: 12, gap: 8 }}>
      {suggestion ? (
        <>
          <Text variant="label">Suggested</Text>
          <Text variant="body" className="text-[14px] leading-[20px]">{suggestion.text}</Text>
          {suggestion.what_changed ? <Text variant="caption" className="text-[12.5px]">{suggestion.what_changed}</Text> : null}
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            <Button label="Use this" size="sm" onPress={() => { onUse(suggestion.text); setSuggestion(null); setOpen(false); }} />
            <Button label="Try again" size="sm" variant="secondary" disabled={busy} onPress={run} />
            <Button label="Discard" size="sm" variant="secondary" onPress={() => { setSuggestion(null); setOpen(false); }} />
          </View>
          <Text variant="caption" className="text-[12px]">Nothing changes until you press Use this and then save the project.</Text>
        </>
      ) : (
        <>
          <TextInput value={note} onChangeText={setNote} maxLength={300} placeholder="What should be better? (optional, e.g. more appealing to developers)" placeholderTextColor={colors.faint} accessibilityLabel="What should be better"
            style={{ borderWidth: 1, borderColor: WEB_EXTRA.borderStrong, borderRadius: 10, backgroundColor: colors.surface, paddingHorizontal: 12, paddingVertical: 8, fontSize: 13.5, color: colors.ink }} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button label={busy ? 'Improving…' : 'Improve'} size="sm" disabled={busy || text.trim().length < 10} onPress={run} />
            <Button label="Cancel" size="sm" variant="secondary" disabled={busy} onPress={() => setOpen(false)} />
          </View>
        </>
      )}
      {error ? <View accessibilityRole="alert"><Text variant="caption" style={{ color: colors.danger }} className="text-[13px]">{error}</Text></View> : null}
    </View>
  );
}
