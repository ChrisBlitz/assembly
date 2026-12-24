import { useEffect, useState } from 'react';
import { TextInput, View } from 'react-native';
import { Alert } from '@/lib/alert';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Sheet } from '@/components/ui/Sheet';
import { Text } from '@/components/ui/Text';
import { friendlyMessage } from '@/lib/errors';
import { select, success, warn } from '@/lib/haptics';
import { REPORT_REASONS, reportContent, useBlocks, type ReportKind, type ReportReason } from '@/lib/safety';
import { toast } from '@/lib/toast';
import { colors } from '@/theme';

/** Report a person, project, message or update. For people, you can also block them in the same step. */
export function ReportSheet({ visible, onClose, kind, targetId, personId, label }: {
  visible: boolean; onClose: () => void; kind: ReportKind; targetId: string;
  /** The person behind it, so the sheet can offer to block them too. */
  personId?: string; label: string;
}) {
  const { block, isBlocked } = useBlocks();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [detail, setDetail] = useState('');
  const [alsoBlock, setAlsoBlock] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (visible) { setReason(null); setDetail(''); setAlsoBlock(false); } }, [visible]);

  const send = async () => {
    if (!reason || busy) return;
    setBusy(true);
    try {
      await reportContent(kind, targetId, reason, detail);
      if (alsoBlock && personId) await block(personId);
      success(); onClose();
      toast.show({ title: 'Thanks for telling us', message: alsoBlock ? 'We’ll review it, and you won’t see them any more.' : 'We’ll review it. The person isn’t told it was you.' });
    } catch (e) { warn(); Alert.alert('Couldn’t send the report', friendlyMessage(e)); } finally { setBusy(false); }
  };

  return (
    <Sheet visible={visible} onClose={onClose} title={`Report ${label}`}>
      <View className="gap-4">
        <Text variant="caption">What’s wrong? Reports are private. The person isn’t told it was you.</Text>
        <View className="flex-row flex-wrap gap-2">
          {REPORT_REASONS.map((r) => <Chip key={r.key} size="sm" tone="brand" label={r.label} active={reason === r.key} onPress={() => { select(); setReason(r.key); }} />)}
        </View>
        <Text variant="strong" className="text-[13px]">Anything else we should know? (optional)</Text>
        <TextInput value={detail} onChangeText={setDetail} multiline maxLength={500} accessibilityLabel="Anything else we should know (optional)" placeholderTextColor={colors.faint} selectionColor={colors.ink}
          textAlignVertical="top" className="min-h-[84px] rounded-xl border border-line bg-bg p-3 text-[14.5px] leading-[20px] text-ink" />
        {personId && !isBlocked(personId) ? (
          <View className="flex-row"><Chip size="sm" tone="brand" label="Also block this person" active={alsoBlock} onPress={() => { select(); setAlsoBlock(!alsoBlock); }} /></View>
        ) : null}
        <Button label={busy ? 'Sending…' : 'Send report'} full disabled={!reason || busy} onPress={send} />
      </View>
    </Sheet>
  );
}
