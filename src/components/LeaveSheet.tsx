import { useState } from 'react';
import { TextInput, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { Text } from '@/components/ui/Text';
import { friendlyMessage } from '@/lib/errors';
import { leaveWithHandover } from '@/lib/trustCare';
import { colors } from '@/theme';

/** Leaving a team the kind way: your open tasks are un-assigned, and a handover note goes to the team chat and the founder. */
export function LeaveSheet({ visible, onClose, projectId, projectName, onLeft }: { visible: boolean; onClose: () => void; projectId: string; projectName: string; onLeft: () => void }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const go = async () => {
    setBusy(true); setErr(null);
    try { await leaveWithHandover(projectId, note); setNote(''); onClose(); onLeft(); } catch (e) { setErr(friendlyMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Sheet visible={visible} onClose={onClose} title={`Leave ${projectName}?`}>
      <View style={{ gap: 10 }}>
        <Text variant="body" className="text-[14px] leading-[20px]">Your role reopens for someone else, and your unfinished tasks are un-assigned so the team can pick them up. Leave a short note so they know where things stand: what is done, what is half-done, where things live.</Text>
        <TextInput value={note} onChangeText={setNote} multiline maxLength={500} placeholder="Handover note (optional, shown to the team)" placeholderTextColor={colors.faint} accessibilityLabel="Handover note"
          style={{ minHeight: 90, borderWidth: 1, borderColor: colors.line, borderRadius: 12, padding: 12, fontSize: 14.5, color: colors.ink, backgroundColor: colors.surface, textAlignVertical: 'top' }} />
        {err ? <Text variant="caption" style={{ color: colors.danger }} className="text-[13px]">{err}</Text> : null}
        <Button label={busy ? 'Leaving…' : 'Leave the project'} variant="secondary" disabled={busy} onPress={go} />
      </View>
    </Sheet>
  );
}
