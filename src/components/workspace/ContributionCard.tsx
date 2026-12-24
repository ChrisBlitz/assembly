import { Pencil } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Alert } from '@/lib/alert';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import { friendlyMessage } from '@/lib/errors';
import { success, warn } from '@/lib/haptics';
import { actions } from '@/lib/store';
import { colors } from '@/theme';
import { CheckinHistorySheet } from '@/components/workspace/CheckinHistorySheet';
import type { PulseMember } from '@/lib/sprint';
import type { User } from '@/types';

export const SHOWCASE_LINE_MAX = 160;

/**
 * Your contributions on this project: how many teammates have acknowledged, how many wait for review, any questions to answer,
 * and (in your own words) what you built, for the showcase. Everything here is self-reported until a teammate acknowledges it.
 */
export function ContributionCard({ projectId, summary, me, meId = '', ownerId = '', users = [] }: { projectId: string; summary: string; me?: PulseMember; meId?: string; ownerId?: string; users?: User[] }) {
  const [historyOpen, setHistoryOpen] = useState(false);
  const ack = me?.acknowledgedCount ?? 0, pending = me?.pendingCount ?? 0, disputed = me?.disputedCount ?? 0;
  const [editing, setEditing] = useState(!summary.trim()); const [text, setText] = useState(summary); const [busy, setBusy] = useState(false);
  useEffect(() => { setText(summary); setEditing(!summary.trim()); }, [summary]);
  const save = async () => {
    if (!text.trim()) { warn(); return; }
    setBusy(true);
    try { await actions.setContributionSummary(projectId, text.trim()); success(); setEditing(false); }
    catch (e) { warn(); Alert.alert('Couldn’t save', friendlyMessage(e)); } finally { setBusy(false); }
  };
  const stat = (n: number, label: string, tone?: string) => (
    <View className="flex-1 gap-0.5 rounded-xl bg-bg px-3 py-2.5">
      <Text variant="strong" className={`text-[20px] font-semibold ${tone ?? ''}`}>{n}</Text>
      <Text variant="body" className="text-[13px]">{label}</Text>
    </View>
  );
  return (
    <View className="gap-3.5 rounded-2xl border border-line bg-surface p-4">
      <View className="flex-row items-center justify-between">
        <Text variant="strong" className="text-[17px] font-semibold">Your contributions</Text>
        <Button label="My contributions" size="sm" variant="secondary" onPress={() => setHistoryOpen(true)} />
      </View>
      <View accessibilityLabel={`Contribution review counts: ${ack} acknowledged, ${pending} pending review${disputed ? `, ${disputed} not accepted` : ''}`} className="flex-row gap-2">
        {stat(ack, 'Acknowledged', ack ? 'text-live' : undefined)}
        {stat(pending, 'Pending review')}
        {disputed ? stat(disputed, 'Not accepted', 'text-idea') : null}
      </View>

      <View className="gap-2 border-t border-line pt-3.5">
        <View className="flex-row items-center justify-between">
          <Text variant="label">What you built, for the showcase</Text>
          {!editing ? <PressableScale onPress={() => setEditing(true)} hitSlop={8} haptic={false} accessibilityLabel="Edit what you built"><View className="flex-row items-center gap-1"><Pencil size={13} color={colors.ink} /><Text variant="strong" className="text-[13px] text-ink">Edit</Text></View></PressableScale> : null}
        </View>
        {editing ? (
          <>
            <Field label="In your words" help="One line, shown on the showcase exactly as you write it." value={text} onChangeText={setText} maxLength={SHOWCASE_LINE_MAX} counter={SHOWCASE_LINE_MAX} />
            <Button label={busy ? 'Saving…' : 'Save'} size="sm" disabled={busy || !text.trim()} onPress={save} />
          </>
        ) : <Text variant="body" className="text-[14.5px] leading-[21px] text-ink">{summary}</Text>}
      </View>
      {historyOpen ? <CheckinHistorySheet projectId={projectId} userId={meId} name="Your" visible onClose={() => setHistoryOpen(false)} review={{ meId, ownerId, canReview: false, users }} /> : null}
    </View>
  );
}
