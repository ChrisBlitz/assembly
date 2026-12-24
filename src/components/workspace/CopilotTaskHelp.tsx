import { useState } from 'react';
import { TextInput, View } from 'react-native';
import { AssistResultView } from '@/components/AssistResult';
import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { askAssist, copyText, type AssistResult } from '@/lib/copilotAssist';
import { createTask } from '@/lib/roadmapPlan';
import { colors } from '@/theme';
import { WEB_EXTRA } from '@/theme/webTokens';

const ASKS = [
  { label: 'Explain this task', q: 'Explain what this task involves and what “done” should look like.' },
  { label: 'Break it into steps', q: 'Break this task into smaller steps I can do one at a time.' },
  { label: 'How should I approach it?', q: 'Suggest an approach for implementing this, with the main tradeoffs and what to watch out for.' },
];

/**
 * Inside a task: ask Copilot to explain it, break it down, or suggest an approach, using the task and its project. Anyone on the team
 * can ask. Only the founder gets "Add the steps as tasks", and only for the ones they tick. Nothing changes without a press.
 */
export function CopilotTaskHelp({ projectId, taskId, milestoneId, isOwner, onChanged }: { projectId: string; taskId: string; milestoneId?: string | null; isOwner: boolean; onChanged: () => Promise<unknown> }) {
  const [open, setOpen] = useState(false); const [busy, setBusy] = useState(false); const [live, setLive] = useState('');
  const [result, setResult] = useState<AssistResult | null>(null); const [error, setError] = useState<string | null>(null);
  const [own, setOwn] = useState(''); const [copied, setCopied] = useState(false);
  const run = async (q: string) => {
    setBusy(true); setError(null); setResult(null); setLive('');
    const r = await askAssist({ kind: 'task_help', projectId, taskId, question: q }, setLive);
    setBusy(false); setLive('');
    if (!r.ok) { setError(r.error); return; }
    setResult(r.result);
  };
  if (!open) return <Button label="Help with this task" size="sm" variant="secondary" onPress={() => setOpen(true)} />;
  return (
    <View accessibilityLabel="Copilot help with this task" style={{ backgroundColor: WEB_EXTRA.sunken, borderRadius: 12, padding: 12, gap: 10 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {ASKS.map((a) => <Button key={a.label} label={a.label} size="sm" variant="secondary" disabled={busy} onPress={() => run(a.q)} />)}
      </View>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        <TextInput value={own} onChangeText={setOwn} maxLength={600} placeholder="Or ask your own question about this task" placeholderTextColor={colors.faint} accessibilityLabel="Your question about this task"
          style={{ flex: 1, borderWidth: 1, borderColor: WEB_EXTRA.borderStrong, borderRadius: 10, backgroundColor: colors.surface, paddingHorizontal: 12, paddingVertical: 8, fontSize: 13.5, color: colors.ink }} />
        <Button label="Ask" size="sm" disabled={busy || own.trim().length < 5} onPress={() => run(own.trim())} />
      </View>
      {busy && live ? <Text variant="body" accessibilityLiveRegion="polite" className="text-[14px] leading-[20px]">{live}</Text> : null}
      {busy ? <Text variant="caption" className="text-[12.5px]">{live ? 'Finishing the details…' : 'Copilot is reading the task…'}</Text> : null}
      {error ? <View accessibilityRole="alert"><Text variant="caption" style={{ color: colors.danger }} className="text-[13px]">{error}</Text></View> : null}
      {result ? (
        <AssistResultView result={result} copied={copied} onCopy={async (t) => setCopied(await copyText(t))}
          onAddTasks={isOwner ? async (titles) => { for (const title of titles) await createTask(projectId, { title, milestoneId: milestoneId ?? null }); await onChanged(); } : undefined}
          addNote="Added to this task’s milestone." />
      ) : null}
      <View style={{ flexDirection: 'row' }}><Button label="Close" size="sm" variant="secondary" disabled={busy} onPress={() => { setOpen(false); setResult(null); setError(null); }} /></View>
    </View>
  );
}
