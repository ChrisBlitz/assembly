import { useState } from 'react';
import { View } from 'react-native';
import { Alert } from '@/lib/alert';
import { Stepper } from '@/components/project-form/sections';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Sheet } from '@/components/ui/Sheet';
import { Text } from '@/components/ui/Text';
import { SPRINT_MAX_DAYS, SPRINT_MIN_DAYS } from '@/lib/blueprint';
import { askAssist } from '@/lib/copilotAssist';
import { friendlyMessage } from '@/lib/errors';
import { success, warn } from '@/lib/haptics';
import { completeProjectSprint, releaseNextSprint } from '@/lib/roadmapPlan';
import { completionBlock, currentSprint, sprintProgress, sprintState } from '@/lib/sprintBoard';
import type { Project, Task } from '@/types';

/**
 * Ending a sprint is two deliberate steps. "Complete Phase N" is allowed only when every task has been approved, and records a short review.
 * Then "Release Phase N+1" makes the next sprint (and its tasks) visible to the team. `tasks` are this sprint's; `nextTasks` are the planned ones.
 */
export function NextSprintSheet({ project, tasks, nextTasks = [], visible, onClose, onChanged }: { project: Project; tasks: Task[]; nextTasks?: Task[]; visible: boolean; onClose: () => void; onChanged: () => Promise<unknown> }) {
  const n = currentSprint(project); const completed = sprintState(project) === 'completed';
  const g = sprintProgress(tasks); const block = completionBlock(tasks); const nextUnassigned = nextTasks.filter((t) => !t.assigneeId).length;
  const [review, setReview] = useState(''); const [focus, setFocus] = useState(''); const [days, setDays] = useState(Math.min(SPRINT_MAX_DAYS, Math.max(SPRINT_MIN_DAYS, project.sprintDays ?? SPRINT_MAX_DAYS)));
  const [error, setError] = useState<string>(); const [busy, setBusy] = useState(false);
  const [drafting, setDrafting] = useState(false); const [draftNote, setDraftNote] = useState<string | null>(null);
  const draftWithCopilot = async () => {
    setDrafting(true); setDraftNote(null); setError(undefined);
    const r = await askAssist({ kind: 'sprint_review', projectId: project.id });
    setDrafting(false);
    if (!r.ok) { setError(r.error); return; }
    const text = r.result.suggested_text.slice(0, 1000);
    if (!text) { setError('Copilot had nothing to suggest. Write the summary yourself.'); return; }
    setReview(text); setDraftNote('Drafted from your tasks. Read it and fix anything that is not right.');
  };
  const complete = async () => {
    setBusy(true);
    try { await completeProjectSprint(project.id, review.trim() || null); await onChanged(); success(); onClose(); }
    catch (e) { warn(); Alert.alert('Couldn’t complete the phase', friendlyMessage(e)); } finally { setBusy(false); }
  };
  const release = async () => {
    setBusy(true);
    try { await releaseNextSprint(project.id, days, focus.trim() || null); await onChanged(); success(); onClose(); }
    catch (e) { warn(); Alert.alert('Couldn’t release the next phase', friendlyMessage(e)); } finally { setBusy(false); }
  };
  const confirmRelease = () => (nextUnassigned
    ? Alert.alert(`${nextUnassigned} ${nextUnassigned === 1 ? 'task has' : 'tasks have'} no owner`, 'Nobody can start an unassigned task. Release anyway, or go back and assign them first.', [{ text: 'Go back', style: 'cancel' }, { text: 'Release anyway', onPress: () => { void release(); } }])
    : release());

  if (!completed) {
    return (
      <Sheet visible={visible} onClose={onClose} title={`Complete Phase ${n}`}>
        <View className="gap-4">
          <Text variant="body" className="text-[14px] leading-[20px]">{g.done} of {g.total} tasks approved{g.total ? ` (${g.pct}%)` : ''}.</Text>
          {block ? <View accessibilityRole="alert" style={{ borderWidth: 1, borderColor: '#E3B5AE', borderRadius: 10, padding: 10 }}><Text variant="caption" className="text-[13px] leading-[18px]">{block}</Text></View> : null}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <Button label={drafting ? 'Drafting…' : 'Draft the summary with Copilot'} size="sm" variant="secondary" disabled={drafting || busy || !!block} onPress={() => (review.trim() ? Alert.alert('Replace what you wrote?', 'Copilot’s draft replaces the summary in the box.', [{ text: 'Keep mine', style: 'cancel' }, { text: 'Replace', onPress: () => { void draftWithCopilot(); } }]) : void draftWithCopilot())} />
            {draftNote ? <Text variant="caption" className="flex-1 text-[12.5px]">{draftNote}</Text> : null}
          </View>
          <Field label="How did this phase go? (optional)" help="A short summary kept in the phase history." multiline value={review} onChangeText={(v) => { setReview(v); setError(undefined); }} maxLength={1000} counter={1000} error={error} />
          <Text variant="caption" className="text-[12.5px]">Completing keeps every task and submission as history. The next phase stays hidden until you release it.</Text>
          <Button label={busy ? 'Completing…' : `Complete Phase ${n}`} full disabled={busy || !!block} onPress={complete} />
        </View>
      </Sheet>
    );
  }
  return (
    <Sheet visible={visible} onClose={onClose} title={`Release Phase ${n + 1}`}>
      <View className="gap-4">
        <Text variant="body" className="text-[14px] leading-[20px]">Sprint {n} is completed. Releasing Sprint {n + 1} shows its {nextTasks.length} {nextTasks.length === 1 ? 'task' : 'tasks'} to the team and starts the clock.</Text>
        {nextTasks.length === 0 ? <Text variant="caption" className="text-[13px]">Sprint {n + 1} has no tasks yet. You can add them from “Plan next sprint” first.</Text> : null}
        <Field label={`Focus for Phase ${n + 1} (optional)`} multiline value={focus} onChangeText={setFocus} maxLength={500} />
        <View className="flex-row items-center justify-between"><Text variant="caption">Sprint {n + 1} length</Text><Stepper value={days} min={SPRINT_MIN_DAYS} max={SPRINT_MAX_DAYS} suffix="days" onChange={setDays} /></View>
        <Text variant="caption" className="text-[12.5px]">The team is told. Weekly check-ins carry on as before.</Text>
        <Button label={busy ? 'Releasing…' : `Release Phase ${n + 1}`} full disabled={busy} onPress={confirmRelease} />
      </View>
    </Sheet>
  );
}
