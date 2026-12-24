import { useState } from 'react';
import { View } from 'react-native';
import { Alert } from '@/lib/alert';
import { Stepper } from '@/components/project-form/sections';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Field } from '@/components/ui/Field';
import { Sheet } from '@/components/ui/Sheet';
import { Text } from '@/components/ui/Text';
import { friendlyMessage } from '@/lib/errors';
import { success, warn } from '@/lib/haptics';
import { addMilestone, isIsoDate, removeMilestone, updateMilestone } from '@/lib/roadmapPlan';
import type { Milestone, User } from '@/types';

export type MilestoneTarget = { kind: 'new'; position: number; startWeek: number } | { kind: 'edit'; milestone: Milestone };

/** The founder's editor for one milestone: what it is, the weeks it covers, its deadline and who owns it. */
export function MilestoneSheet({ projectId, target, team, weeks, onClose, onChanged }: { projectId: string; target: MilestoneTarget | null; team: User[]; weeks: number; onClose: () => void; onChanged: () => Promise<unknown> }) {
  const m = target?.kind === 'edit' ? target.milestone : null;
  // The parent remounts this sheet (key) for each milestone, so the form starts from that milestone's values.
  const s0 = m?.startWeek ?? (target?.kind === 'new' ? target.startWeek : 1);
  const [title, setTitle] = useState(m?.title ?? ''); const [details, setDetails] = useState(m?.details ?? ''); const [start, setStart] = useState(s0); const [end, setEnd] = useState(m?.endWeek ?? s0);
  const [deadline, setDeadline] = useState(m?.targetOn?.slice(0, 10) ?? ''); const [owner, setOwner] = useState<string | null>(m?.assigneeId ?? null);
  const [errors, setErrors] = useState<{ title?: string; deadline?: string }>({}); const [busy, setBusy] = useState(false);
  const run = async (job: () => Promise<unknown>, fail: string) => {
    setBusy(true);
    try { await job(); await onChanged(); success(); onClose(); } catch (e) { warn(); Alert.alert(fail, friendlyMessage(e)); } finally { setBusy(false); }
  };
  const save = () => {
    const e: typeof errors = {};
    if (!title.trim()) e.title = 'Give the milestone a title.';
    if (deadline.trim() && !isIsoDate(deadline.trim())) e.deadline = 'Use the format YYYY-MM-DD.';
    setErrors(e); if (Object.keys(e).length) { warn(); return; }
    const fields = { title, details, startWeek: start, endWeek: end, targetOn: deadline.trim() || null };
    return m ? run(() => updateMilestone(m.id, { ...fields, assigneeId: owner }), 'Couldn’t save the milestone')
      : run(() => addMilestone(projectId, { ...fields, position: target?.kind === 'new' ? target.position : 0 }), 'Couldn’t add the milestone');
  };
  return (
    <Sheet visible={!!target} onClose={onClose} title={m ? 'Edit milestone' : 'New milestone'}>
      <View className="gap-4">
        <Field label="Title *" value={title} onChangeText={(v) => { setTitle(v); setErrors({}); }} placeholder="e.g. Core Development" maxLength={120} counter={120} error={errors.title} />
        <Field label="What does done look like?" help="The result that means this milestone is finished." multiline value={details} onChangeText={setDetails} maxLength={300} counter={300} />
        <View className="flex-row items-center justify-between"><Text variant="caption">From week</Text><Stepper value={start} min={1} max={weeks} suffix="" onChange={(n) => { setStart(n); setEnd((e) => Math.max(n, e)); }} /></View>
        <View className="flex-row items-center justify-between"><Text variant="caption">To week</Text><Stepper value={end} min={start} max={weeks} suffix="" onChange={setEnd} /></View>
        <Field label="Deadline (optional)" value={deadline} onChangeText={(v) => { setDeadline(v); setErrors({}); }} placeholder="YYYY-MM-DD" autoCapitalize="none" autoCorrect={false} error={errors.deadline} hint="Set automatically from the weeks when Sprint 1 starts. Change it here any time." />
        {m && team.length ? (
          <View className="gap-2">
            <Text variant="strong" className="text-[14px] text-mute">Owner</Text>
            <View className="flex-row flex-wrap gap-2">
              <Chip size="sm" tone="brand" label="Nobody" active={owner === null} onPress={() => setOwner(null)} />
              {team.map((u) => <Chip key={u.id} size="sm" tone="brand" label={u.name.split(' ')[0]} active={owner === u.id} onPress={() => setOwner(u.id)} />)}
            </View>
          </View>
        ) : null}
        <Button label={busy ? 'Saving…' : m ? 'Save' : 'Add milestone'} full disabled={busy} onPress={save} />
        {m ? <Button label="Remove milestone" variant="danger" full disabled={busy} onPress={() => Alert.alert('Remove this milestone?', 'Its tasks stay on the board without a milestone.', [{ text: 'Keep it', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: () => run(() => removeMilestone(m.id), 'Couldn’t remove it') }])} /> : null}
      </View>
    </Sheet>
  );
}
