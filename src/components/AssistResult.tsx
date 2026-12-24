import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import type { AssistResult } from '@/lib/copilotAssist';
import { friendlyMessage } from '@/lib/errors';
import { useStore } from '@/lib/store';
import { colors } from '@/theme';
import { WEB_EXTRA } from '@/theme/webTokens';

/**
 * How a page-aware Copilot answer is shown: the answer, real projects (links), a list, a draft to copy, tasks to tick, questions.
 * Nothing here saves anything. Tasks are added only when `onAddTasks` is given (the founder) and they press the button.
 */
export function AssistResultView({ result, onAddTasks, addNote, onCopy, copied, onNavigate, showAnswer = true }: {
  result: AssistResult; onAddTasks?: (titles: string[]) => Promise<void>; addNote?: string; onCopy: (t: string) => void; copied: boolean; onNavigate?: () => void; showAnswer?: boolean;
}) {
  const projects = useStore((s) => s.projects);
  const [picked, setPicked] = useState<Set<number>>(new Set(result.tasks.map((_, i) => i)));
  const [adding, setAdding] = useState(false); const [added, setAdded] = useState(false); const [err, setErr] = useState<string | null>(null);
  const add = async () => {
    if (!onAddTasks) return;
    setAdding(true); setErr(null);
    try { await onAddTasks([...picked].sort((a, b) => a - b).map((i) => result.tasks[i].title)); setAdded(true); }
    catch (e) { setErr(friendlyMessage(e)); } finally { setAdding(false); }
  };
  const canAdd = !!onAddTasks;
  return (
    <View style={{ gap: 14 }}>
      {showAnswer && result.answer ? <Text variant="body" className="text-[14.5px] leading-[21px]">{result.answer}</Text> : null}
      {result.projects.map((rp) => { const p = projects.find((x) => x.id === rp.id); if (!p) return null; return (
        <View key={rp.id} style={{ borderWidth: 1, borderColor: colors.line, borderRadius: 14, backgroundColor: colors.surface, padding: 14, gap: 6 }}>
          <Text variant="strong" className="text-[15px]">{p.name}</Text>
          {p.tagline ? <Text variant="caption" className="text-[13px]">{p.tagline}</Text> : null}
          <Text variant="body" className="text-[13.5px] leading-[19px]">{rp.why}</Text>
          {rp.gaps ? <Text variant="caption" className="text-[13px] leading-[18px]">Gaps: {rp.gaps}</Text> : null}
          <View style={{ flexDirection: 'row' }}><Button label="View project" size="sm" variant="secondary" onPress={() => { onNavigate?.(); router.push(`/project/${p.id}` as never); }} /></View>
        </View>); })}
      {result.items.length ? <View style={{ gap: 8 }}>{result.items.map((it, i) => <View key={i} style={{ gap: 1 }}><Text variant="strong" className="text-[14px]">{it.title}</Text>{it.detail ? <Text variant="caption" className="text-[13px] leading-[18px]">{it.detail}</Text> : null}</View>)}</View> : null}
      {result.suggested_text ? (
        <View style={{ backgroundColor: WEB_EXTRA.sunken, borderRadius: 12, padding: 12, gap: 8 }}>
          <Text variant="label">Draft to edit</Text>
          <Text variant="body" selectable className="text-[14px] leading-[20px]">{result.suggested_text}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}><Button label={copied ? 'Copied' : 'Copy'} size="sm" variant="secondary" onPress={() => onCopy(result.suggested_text)} /><Text variant="caption" className="flex-1 text-[12px]">Nothing is sent or saved. Paste it where you want it and edit first.</Text></View>
        </View>
      ) : null}
      {result.tasks.length ? (
        <View style={{ gap: 8 }}>
          <Text variant="label">{canAdd ? 'Suggested tasks' : 'Possible tasks'}</Text>
          {result.tasks.map((t, i) => { const on = picked.has(i); return (
            <Pressable key={i} accessibilityRole={canAdd ? 'checkbox' : 'text'} aria-checked={canAdd ? on : undefined} disabled={!canAdd} onPress={() => setPicked((s) => { const n = new Set(s); if (n.has(i)) n.delete(i); else n.add(i); return n; })} style={{ flexDirection: 'row', gap: 10 }}>
              {canAdd ? <View style={{ width: 18, height: 18, borderRadius: 5, borderWidth: 1.5, borderColor: colors.ink, backgroundColor: on ? colors.ink : 'transparent', marginTop: 2 }} /> : <Text variant="body">•</Text>}
              <View style={{ flex: 1 }}><Text variant="body" className="text-[13.5px]">{t.title}</Text>{t.done_when ? <Text variant="caption" className="text-[12px]">Done when: {t.done_when}</Text> : null}</View>
            </Pressable>); })}
          {canAdd ? <View style={{ flexDirection: 'row' }}><Button label={added ? 'Added to the board' : adding ? 'Adding…' : `Add ${picked.size} to the board`} size="sm" disabled={adding || added || picked.size === 0} onPress={add} /></View> : null}
          {canAdd && addNote ? <Text variant="caption" className="text-[12px]">{addNote}</Text> : null}
          {err ? <Text variant="caption" style={{ color: colors.danger }} className="text-[13px]">{err}</Text> : null}
        </View>
      ) : null}
      {result.questions.length ? <View style={{ gap: 3 }}><Text variant="label">To answer this better</Text>{result.questions.map((q, i) => <Text key={i} variant="body" className="text-[13.5px]">• {q}</Text>)}</View> : null}
      <Text variant="caption" className="text-[12px]">Written by AI from the data on this page. It can be wrong: check it before you rely on it.</Text>
    </View>
  );
}
