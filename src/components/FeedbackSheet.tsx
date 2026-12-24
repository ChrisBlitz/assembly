import { usePathname } from 'expo-router';
import { useState } from 'react';
import { TextInput, View } from 'react-native';
import { Alert } from '@/lib/alert';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Sheet } from '@/components/ui/Sheet';
import { Text } from '@/components/ui/Text';
import { friendlyMessage } from '@/lib/errors';
import { FEEDBACK_CATEGORIES, FEEDBACK_MAX, FEEDBACK_MIN, FEEDBACK_SEVERITIES, FeedbackUnavailable, sendFeedback, type FeedbackCategory, type FeedbackSeverity } from '@/lib/feedback';
import { select, success, warn } from '@/lib/haptics';
import { toast } from '@/lib/toast';
import { colors } from '@/theme';

/** Tell us what was hard, confusing or missing. Private; read by the team, never shown to other members. */
export function FeedbackSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const path = usePathname();
  const [category, setCategory] = useState<FeedbackCategory | null>(null);
  const [severity, setSeverity] = useState<FeedbackSeverity | null>(null);
  const [message, setMessage] = useState('');
  const [contactOk, setContactOk] = useState(false);
  const [busy, setBusy] = useState(false);
  // Start blank next time: cleared when the sheet closes (not in an effect, which would re-render it for nothing).
  const close = () => { setCategory(null); setSeverity(null); setMessage(''); setContactOk(false); onClose(); };

  const ready = !!category && message.trim().length >= FEEDBACK_MIN;
  const send = async () => {
    if (!category || !ready || busy) return;
    setBusy(true);
    try {
      await sendFeedback({ category, severity, message, route: path, contactOk });
      success(); close();
      toast.show({ title: 'Thank you', message: 'We read every message. Recurring problems decide what we fix first.' });
    } catch (e) {
      warn();
      if (e instanceof FeedbackUnavailable) Alert.alert('Feedback isn’t open yet', 'We’re still setting it up. Please try again in a little while.');
      else Alert.alert('Couldn’t send your feedback', friendlyMessage(e));
    } finally { setBusy(false); }
  };

  return (
    <Sheet visible={visible} onClose={close} title="Send feedback">
      <View className="gap-4">
        <Text variant="caption">What is it about? Feedback is private. It goes to the team that builds Assembly, not to other members.</Text>
        <View className="flex-row flex-wrap gap-2">
          {FEEDBACK_CATEGORIES.map((c) => <Chip key={c.key} size="sm" tone="brand" label={c.label} active={category === c.key} onPress={() => { select(); setCategory(c.key); }} />)}
        </View>
        <Text variant="strong" className="text-[13px]">How much did it get in your way? (optional)</Text>
        <View className="flex-row flex-wrap gap-2">
          {FEEDBACK_SEVERITIES.map((s) => <Chip key={s.key} size="sm" tone="brand" label={s.label} active={severity === s.key} onPress={() => { select(); setSeverity(severity === s.key ? null : s.key); }} />)}
        </View>
        <View className="gap-1">
          <Text variant="strong" className="text-[13px]">What happened?</Text>
          <Text variant="caption">What you did, and what you expected instead. The more specific, the better.</Text>
        </View>
        <TextInput value={message} onChangeText={setMessage} multiline maxLength={FEEDBACK_MAX} accessibilityLabel="Your feedback"
          placeholderTextColor={colors.faint} selectionColor={colors.ink} textAlignVertical="top"
          className="min-h-[120px] rounded-xl border border-line bg-bg p-3 text-[14.5px] leading-[20px] text-ink" />
        <View className="flex-row"><Chip size="sm" tone="brand" label="You may email me about this" active={contactOk} onPress={() => { select(); setContactOk(!contactOk); }} /></View>
        <Button label={busy ? 'Sending…' : 'Send feedback'} full disabled={!ready || busy} onPress={send} />
        {!ready && message.length > 0 && message.trim().length < FEEDBACK_MIN ? <Text variant="caption" className="-mt-2">Write at least {FEEDBACK_MIN} characters.</Text> : null}
      </View>
    </Sheet>
  );
}
