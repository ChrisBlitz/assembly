import { useState } from 'react';
import { TextInput, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Sheet } from '@/components/ui/Sheet';
import { Text } from '@/components/ui/Text';
import { friendlyMessage } from '@/lib/errors';
import { updateTask } from '@/lib/roadmapPlan';
import { colors } from '@/theme';
import type { Milestone, Task, User } from '@/types';

const iso = (d: Date) => d.toISOString().slice(0, 10);
const inDays = (n: number) => iso(new Date(Date.now() + n * 86_400_000));
const isIso = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

/** Shown after a task is dropped on a teammate: two quick questions (when, and which milestone), then it is assigned and they are told. */
export function AssignDialog({ task, person, milestones, onClose, onDone }: { task: Task | null; person: User | null; milestones: Milestone[]; onClose: () => void; onDone: () => Promise<unknown> | void }) {
  const [due, setDue] = useState(task?.dueOn?.slice(0, 10) ?? '');
  const [milestone, setMilestone] = useState<string | null>(task?.milestoneId ?? null);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  if (!task || !person) return null;
  const first = person.name.split(' ')[0];
  const go = async () => {
    if (due.trim() && !isIso(due.trim())) { setErr('Use the format YYYY-MM-DD, or pick one of the quick dates.'); return; }
    setBusy(true); setErr(null);
    try { await updateTask(task.id, { assigneeId: person.id, dueOn: due.trim() || null, milestoneId: milestone }); await onDone(); onClose(); } catch (e) { setErr(friendlyMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Sheet visible onClose={onClose} title={`Assign to ${first}`}>
      <View style={{ gap: 14 }}>
        <Text variant="strong" className="text-[15px] leading-[21px]">{task.title}</Text>
        <View style={{ gap: 8 }}>
          <Text variant="label">When should {first} finish it?</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Chip size="sm" label="No date" active={!due.trim()} onPress={() => setDue('')} />
            <Chip size="sm" label="In 3 days" active={due === inDays(3)} onPress={() => setDue(inDays(3))} />
            <Chip size="sm" label="In a week" active={due === inDays(7)} onPress={() => setDue(inDays(7))} />
            <Chip size="sm" label="In 2 weeks" active={due === inDays(14)} onPress={() => setDue(inDays(14))} />
          </View>
          <TextInput value={due} onChangeText={setDue} placeholder="or type a date: YYYY-MM-DD" placeholderTextColor={colors.faint} maxLength={10} accessibilityLabel="Due date"
            style={{ borderWidth: 1, borderColor: colors.line, borderRadius: 12, paddingHorizontal: 12, height: 44, fontSize: 14.5, color: colors.ink, backgroundColor: colors.surface }} />
        </View>
        {milestones.length ? (
          <View style={{ gap: 8 }}>
            <Text variant="label">Which phase is it part of?</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{milestones.map((m) => <Chip key={m.id} size="sm" label={m.title} active={milestone === m.id} onPress={() => setMilestone(m.id)} />)}</View>
          </View>
        ) : null}
        {err ? <Text variant="caption" style={{ color: colors.danger }} className="text-[13px]">{err}</Text> : null}
        <Button label={busy ? 'Assigning…' : `Assign to ${first}`} disabled={busy} onPress={go} />
        <Text variant="caption" className="text-[12px]">{first} gets a notification. You can change any of this later by opening the task.</Text>
      </View>
    </Sheet>
  );
}
