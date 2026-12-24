import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { callCopilot } from '@/lib/copilotDraft';
import { friendlyMessage } from '@/lib/errors';
import { createTask } from '@/lib/roadmapPlan';
import { colors } from '@/theme';
import { WEB_EXTRA } from '@/theme/webTokens';

type Suggested = { title: string; done_when: string; why: string };

/**
 * Founder only, on a milestone: "Suggest tasks with Copilot". Copilot reads the project, the milestone and its existing tasks
 * (as the founder) and proposes new ones; the founder ticks the ones to add. Nothing is created until "Add".
 */
export function CopilotTasks({ projectId, milestoneId, onChanged }: { projectId: string; milestoneId: string; onChanged: () => Promise<unknown> }) {
  const [open, setOpen] = useState(false); const [busy, setBusy] = useState(false); const [adding, setAdding] = useState(false);
  const [tasks, setTasks] = useState<Suggested[] | null>(null); const [question, setQuestion] = useState('');
  const [picked, setPicked] = useState<Set<number>>(new Set()); const [error, setError] = useState<string | null>(null);
  const run = async () => {
    setOpen(true); setBusy(true); setError(null);
    const r = await callCopilot<{ tasks: Suggested[]; question: string }>({ mode: 'tasks', projectId, milestoneId });
    setBusy(false);
    if (!r.ok || !Array.isArray(r.data.tasks)) { setError(r.ok ? 'The Copilot isn’t available right now. Try again in a moment.' : r.error); return; }
    setTasks(r.data.tasks); setQuestion(r.data.question); setPicked(new Set(r.data.tasks.map((_, i) => i)));
  };
  const add = async () => {
    if (!tasks) return;
    setAdding(true); setError(null);
    try {
      for (const i of [...picked].sort((a, b) => a - b)) await createTask(projectId, { title: tasks[i].title, milestoneId });
      await onChanged(); setTasks(null); setOpen(false);
    } catch (e) { setError(friendlyMessage(e)); } finally { setAdding(false); }
  };
  if (!open) return <Pressable accessibilityRole="button" accessibilityLabel="Suggest tasks with Copilot" onPress={run} style={{ marginTop: 4 }}><Text variant="caption" className="text-[13px] text-ink underline">Suggest tasks with Copilot</Text></Pressable>;
  return (
    <View style={{ backgroundColor: WEB_EXTRA.sunken, borderRadius: 12, padding: 12, gap: 8, marginTop: 6 }}>
      {busy ? <Text variant="caption" className="text-[13px]">Reading the milestone and suggesting tasks…</Text> : null}
      {tasks && tasks.length === 0 ? <Text variant="body" className="text-[13.5px]">{question || 'Copilot has no new tasks to suggest for this milestone.'}</Text> : null}
      {tasks?.map((t, i) => { const on = picked.has(i); return (
        <Pressable key={i} accessibilityRole="checkbox" aria-checked={on} accessibilityLabel={t.title} onPress={() => setPicked((p) => { const n = new Set(p); if (n.has(i)) n.delete(i); else n.add(i); return n; })} style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
          <View style={{ width: 18, height: 18, borderRadius: 5, borderWidth: 1.5, borderColor: colors.ink, backgroundColor: on ? colors.ink : 'transparent', marginTop: 2 }} />
          <View style={{ flex: 1, gap: 1 }}>
            <Text variant="body" className="text-[13.5px]">{t.title}</Text>
            {t.done_when ? <Text variant="caption" className="text-[12px]">Done when: {t.done_when}</Text> : null}
          </View>
        </Pressable>); })}
      {error ? <View accessibilityRole="alert"><Text variant="caption" style={{ color: colors.danger }} className="text-[13px]">{error}</Text></View> : null}
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        {tasks?.length ? <Button label={adding ? 'Adding…' : `Add ${picked.size} ${picked.size === 1 ? 'task' : 'tasks'}`} size="sm" disabled={adding || picked.size === 0} onPress={add} /> : null}
        {!busy ? <Button label="Suggest again" size="sm" variant="secondary" disabled={adding} onPress={run} /> : null}
        <Button label="Close" size="sm" variant="secondary" disabled={adding} onPress={() => { setOpen(false); setTasks(null); }} />
      </View>
    </View>
  );
}
