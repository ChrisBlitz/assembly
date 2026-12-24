import { useState } from 'react';
import { View } from 'react-native';
import { Alert } from '@/lib/alert';
import { Stepper } from '@/components/project-form/sections';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Sheet } from '@/components/ui/Sheet';
import { Text } from '@/components/ui/Text';
import { SPRINT_MAX_DAYS, SPRINT_MIN_DAYS } from '@/lib/blueprint';
import { friendlyMessage } from '@/lib/errors';
import { success, warn } from '@/lib/haptics';
import { startNextSprint } from '@/lib/roadmapPlan';
import type { Project, Task } from '@/types';

/** End of a sprint: a short review of what happened, what to focus on next, and the next sprint's length (7–30 days). */
export function NextSprintSheet({ project, tasks, visible, onClose, onChanged }: { project: Project; tasks: Task[]; visible: boolean; onClose: () => void; onChanged: () => Promise<unknown> }) {
  const n = Math.max(1, project.sprintNumber ?? 1);
  const since = project.sprintStartedAt ? new Date(project.sprintStartedAt).getTime() : 0;
  const finished = tasks.filter((t) => t.status === 'done' && t.completedAt && new Date(t.completedAt).getTime() >= since);
  const open = tasks.filter((t) => t.status !== 'done');
  // The workspace remounts this sheet (key) each time it opens, so it always starts empty.
  const [review, setReview] = useState(''); const [focus, setFocus] = useState(''); const [days, setDays] = useState(Math.min(SPRINT_MAX_DAYS, Math.max(SPRINT_MIN_DAYS, project.sprintDays ?? SPRINT_MAX_DAYS)));
  const [error, setError] = useState<string>(); const [busy, setBusy] = useState(false);
  const go = async () => {
    if (!review.trim()) { warn(); setError('Write a short review first: what got done, what slipped.'); return; }
    setBusy(true);
    try { await startNextSprint(project.id, review.trim(), days, focus.trim() || null); await onChanged(); success(); onClose(); }
    catch (e) { warn(); Alert.alert('Couldn’t start the next sprint', friendlyMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Sheet visible={visible} onClose={onClose} title={`Review Sprint ${n}`}>
      <View className="gap-4">
        <Text variant="caption">{finished.length} task{finished.length === 1 ? '' : 's'} finished this sprint · {open.length} still open. Adjust the roadmap after this if the plan changed.</Text>
        <Field label="How did this sprint go? *" help="What got done, what slipped, and why." multiline value={review} onChangeText={(v) => { setReview(v); setError(undefined); }} maxLength={1000} counter={1000} error={error} />
        <Field label={`Focus for Sprint ${n + 1} (optional)`} help="What the next sprint should concentrate on." multiline value={focus} onChangeText={setFocus} maxLength={500} />
        <View className="flex-row items-center justify-between"><Text variant="caption">Sprint {n + 1} length</Text><Stepper value={days} min={SPRINT_MIN_DAYS} max={SPRINT_MAX_DAYS} suffix="days" onChange={setDays} /></View>
        <Text variant="caption" className="text-[12.5px]">The team is told. Weekly check-ins carry on as before.</Text>
        <Button label={busy ? 'Starting…' : `Start Sprint ${n + 1}`} full disabled={busy} onPress={go} />
      </View>
    </Sheet>
  );
}
