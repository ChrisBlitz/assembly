import { ArrowDown, ArrowUp, Plus, RefreshCw, Sparkles, Trash2, X } from 'lucide-react-native';
import { useState } from 'react';
import { TextInput, View } from 'react-native';
import { Stepper } from '@/components/project-form/sections';
import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import { draftKey, KIND_LABEL, move, weeksLabel, type MilestoneDraft, type SoftwareKind } from '@/lib/roadmapPlan';
import { colors } from '@/theme';

const input = 'rounded-xl border border-line bg-bg px-3 text-[14.5px] text-ink';

/**
 * The founder's roadmap before posting. Assembly suggests it; the founder edits, removes, reorders or adds phases and their
 * starter tasks, and sets which weeks each covers. Weeks become dates when work starts; owners are chosen once people join.
 */
export function RoadmapEditor({ drafts, onChange, weeks, kind, onRegenerate, error }: {
  drafts: MilestoneDraft[]; onChange: (d: MilestoneDraft[]) => void; weeks: number; kind?: SoftwareKind; onRegenerate: () => void; error?: string;
}) {
  const [newTask, setNewTask] = useState<Record<string, string>>({});
  const patch = (key: string, p: Partial<MilestoneDraft>) => onChange(drafts.map((d) => (d.key === key ? { ...d, ...p } : d)));
  const addTask = (d: MilestoneDraft) => { const t = (newTask[d.key] ?? '').trim(); if (!t) return; patch(d.key, { tasks: [...d.tasks, t.slice(0, 120)] }); setNewTask((m) => ({ ...m, [d.key]: '' })); };
  const add = () => { const last = drafts[drafts.length - 1]; const s = Math.min(weeks, (last?.endWeek ?? 0) + 1); onChange([...drafts, { key: draftKey(), title: '', details: '', startWeek: s, endWeek: s, tasks: [] }]); };

  return (
    <View className="gap-4">
      <View className="gap-2 rounded-2xl border border-ink/20 bg-ink/5 p-4">
        <View className="flex-row items-center gap-2"><Sparkles size={16} color={colors.accent} /><Text variant="strong" className="flex-1 text-[14.5px]">Suggested by Assembly{kind ? ` for a ${KIND_LABEL[kind]}` : ''}</Text></View>
        <Text variant="caption" className="text-[12.5px]">Based on your description, roles and timeline. It is a starting point: change anything, nothing here is fixed. You approve it by publishing.</Text>
        <PressableScale onPress={onRegenerate} hitSlop={6} haptic={false} accessibilityLabel="Suggest again"><View className="flex-row items-center gap-1.5"><RefreshCw size={13} color={colors.ink} /><Text variant="strong" className="text-[12.5px] text-ink">Suggest again from my description</Text></View></PressableScale>
      </View>

      {drafts.map((d, i) => (
        <View key={d.key} accessibilityLabel={`Phase ${i + 1}`} className="gap-3 rounded-2xl border border-line bg-surface p-4">
          <View className="flex-row items-center gap-2">
            <View className="h-7 w-7 items-center justify-center rounded-lg bg-ink/5"><Text variant="strong" className="text-[13px] text-ink">{i + 1}</Text></View>
            <Text variant="caption" className="flex-1 text-[12.5px]">{weeksLabel(d.startWeek, d.endWeek)}</Text>
            <PressableScale onPress={() => onChange(move(drafts, i, -1))} disabled={i === 0} hitSlop={6} haptic={false} accessibilityLabel={`Move phase ${i + 1} up`}><ArrowUp size={17} color={i === 0 ? colors.faint : colors.mute} /></PressableScale>
            <PressableScale onPress={() => onChange(move(drafts, i, 1))} disabled={i === drafts.length - 1} hitSlop={6} haptic={false} accessibilityLabel={`Move phase ${i + 1} down`}><ArrowDown size={17} color={i === drafts.length - 1 ? colors.faint : colors.mute} /></PressableScale>
            <PressableScale onPress={() => onChange(drafts.filter((x) => x.key !== d.key))} hitSlop={6} haptic={false} accessibilityLabel={`Remove phase ${i + 1}`}><Trash2 size={17} color={colors.danger} /></PressableScale>
          </View>
          <TextInput value={d.title} onChangeText={(v) => patch(d.key, { title: v })} placeholder="Phase title" placeholderTextColor={colors.faint} maxLength={120} accessibilityLabel={`Phase ${i + 1} title`} className={`h-11 ${input} font-semibold`} />
          <Text variant="caption" className="-mb-1">What is this phase for?</Text>
          <TextInput value={d.details} onChangeText={(v) => patch(d.key, { details: v })} placeholderTextColor={colors.faint} multiline maxLength={300} textAlignVertical="top" accessibilityLabel={`Phase ${i + 1} description`} className={`min-h-[56px] py-2.5 ${input}`} />
          <View className="flex-row items-center justify-between"><Text variant="caption">Starts in week</Text><Stepper value={d.startWeek} min={1} max={weeks} suffix="" onChange={(n) => patch(d.key, { startWeek: n, endWeek: Math.max(n, d.endWeek) })} /></View>
          <View className="flex-row items-center justify-between"><Text variant="caption">Ends in week</Text><Stepper value={d.endWeek} min={d.startWeek} max={weeks} suffix="" onChange={(n) => patch(d.key, { endWeek: n })} /></View>
          <View className="gap-2">
            <Text variant="strong" className="text-[13px] text-mute">Tasks</Text>
            <View className="gap-2">{d.tasks.map((t, ti) => (
              <View key={ti} className="flex-row items-center gap-2">
                <TextInput value={t} onChangeText={(v) => patch(d.key, { tasks: d.tasks.map((x, xi) => (xi === ti ? v.slice(0, 120) : x)) })} maxLength={120} accessibilityLabel={`Task ${ti + 1} of phase ${i + 1}`} placeholderTextColor={colors.faint}
                  className="h-9 flex-1 rounded-lg border border-line bg-surface px-3 text-[14px] text-ink" />
                <PressableScale onPress={() => patch(d.key, { tasks: d.tasks.filter((_, x) => x !== ti) })} hitSlop={8} accessibilityLabel={`Remove task: ${t}`}><X size={16} color={colors.mute} /></PressableScale>
              </View>
            ))}</View>
            <View className="h-10 flex-row items-center rounded-xl border border-line bg-bg pl-3 pr-1.5">
              <TextInput value={newTask[d.key] ?? ''} onChangeText={(v) => setNewTask((m) => ({ ...m, [d.key]: v }))} onSubmitEditing={() => addTask(d)} placeholder="Add a task" placeholderTextColor={colors.faint} maxLength={120} accessibilityLabel={`Add a task to phase ${i + 1}`} className="flex-1 text-[14px] text-ink" />
              <PressableScale onPress={() => addTask(d)} hitSlop={6} accessibilityLabel={`Add task to phase ${i + 1}`}><View className="h-7 w-7 items-center justify-center rounded-lg bg-ink"><Plus size={15} color={colors.onInk} /></View></PressableScale>
            </View>
          </View>
        </View>
      ))}

      <PressableScale onPress={add} to={0.985} accessibilityLabel="Add a phase">
        <View className="h-[50px] flex-row items-center justify-center gap-2 rounded-2xl border border-dashed border-line"><Plus size={16} color={colors.ink} /><Text variant="strong" className="text-[14px] text-ink">Add a phase</Text></View>
      </PressableScale>
      {error ? <Text variant="caption" className="text-danger">{error}</Text> : null}
      <Text variant="caption" className="text-[12.5px]">Weeks turn into real dates when you start work. You assign tasks to people once they join.</Text>
    </View>
  );
}
