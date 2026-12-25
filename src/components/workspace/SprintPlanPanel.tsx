import { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { Avatar } from '@/components/ui/Avatar';
import { Btn, Card, Chip, Meta, Tx } from '@/components/web/ui';
import { friendlyMessage } from '@/lib/errors';
import { createTask, saveSprintPlan, updateTask, useSprintPlans } from '@/lib/roadmapPlan';
import { currentSprint, nextPlannedSprint, plannedTasks, sprintState } from '@/lib/sprintBoard';
import { colors } from '@/theme';
import { WEB_EXTRA } from '@/theme/webTokens';
import type { Project, Task, User } from '@/types';

const field = { borderWidth: 1, borderColor: WEB_EXTRA.borderStrong, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 9, fontSize: 14, color: colors.ink, backgroundColor: colors.surface } as const;
const isDate = (s: string) => s === '' || (/^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)));

/**
 * Founder only. Plan sprints ahead of time: give each a name, a goal and dates, and write its tasks. Nothing here is visible to the team
 * until the sprint is released; this is also where you assign each task before you do.
 */
export function SprintPlanPanel({ project, allTasks, team, onChanged, onOpen, onRelease }: { project: Project; allTasks: Task[]; team: User[]; onChanged: () => Promise<unknown>; onOpen: (t: Task) => void; onRelease: () => void }) {
  const first = nextPlannedSprint(project); const state = sprintState(project);
  const plans = useSprintPlans(project.id);
  // Every sprint that has tasks or a written plan, plus one empty one to start the next.
  const known = [...new Set([first, ...allTasks.map((t) => t.sprintNo ?? first), ...(plans.data ?? []).map((p) => p.sprintNo)].filter((k) => k >= first))].sort((a, b) => a - b);
  const top = Math.max(first, currentSprint(project)) + 5;
  const options = known[known.length - 1] < top ? [...known, known[known.length - 1] + 1] : known;
  const [n, setN] = useState(first);
  const plan = (plans.data ?? []).find((p) => p.sprintNo === n);
  const [name, setName] = useState(plan?.name ?? ''); const [objective, setObjective] = useState(plan?.objective ?? ''); const [starts, setStarts] = useState(plan?.startsOn ?? ''); const [ends, setEnds] = useState(plan?.endsOn ?? '');
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const key = `${n}:${plan ? 'p' : 'n'}`;
  if (loadedFor !== key && !plans.isLoading) { setLoadedFor(key); setName(plan?.name ?? ''); setObjective(plan?.objective ?? ''); setStarts(plan?.startsOn ?? ''); setEnds(plan?.endsOn ?? ''); }
  const list = plannedTasks(allTasks, n, project);
  const [title, setTitle] = useState(''); const [desc, setDesc] = useState(''); const [accept, setAccept] = useState(''); const [prio, setPrio] = useState<'low' | 'normal' | 'high'>('normal'); const [who, setWho] = useState<string | null>(null); const [dueOn, setDueOn] = useState('');
  const [msg, setMsg] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const run = async (job: () => Promise<unknown>, ok?: string) => { setBusy(true); setMsg(null); try { await job(); await onChanged(); if (ok) setMsg(ok); } catch (e) { setMsg(friendlyMessage(e)); } finally { setBusy(false); } };
  const savePlan = () => (!isDate(starts) || !isDate(ends) ? setMsg('Use the format YYYY-MM-DD for dates.') : run(async () => { await saveSprintPlan(project.id, { sprintNo: n, name, objective, startsOn: starts || undefined, endsOn: ends || undefined }); await plans.refetch(); }, 'Saved.'));
  const add = () => (!isDate(dueOn) ? setMsg('Use the format YYYY-MM-DD for the due date.') : run(async () => { await createTask(project.id, { title, description: desc, acceptance: accept, priority: prio, assigneeId: who, dueOn: dueOn || null, sprintNo: n }); setDueOn(''); setTitle(''); setDesc(''); setAccept(''); setPrio('normal'); setWho(null); }, 'Task added.'));
  const releasable = (state === 'not_started' && n === 1) || (state === 'completed' && n === currentSprint(project) + 1);
  const unassigned = list.filter((t) => !t.assigneeId).length;
  return (
    <View style={{ gap: 14 }}>
      <View style={{ gap: 4 }}><Tx s={22} w={600}>Plan phases</Tx><Tx s={13.5} tone="ink2">Write each phase’s tasks and assign them here. The team only sees a phase once you release it.</Tx></View>
      <View accessibilityRole={'tablist' as never} style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        {options.map((o) => { const cnt = plannedTasks(allTasks, o, project).length; const nm = (plans.data ?? []).find((p) => p.sprintNo === o)?.name;
          return <Pressable key={o} accessibilityRole="tab" aria-selected={n === o} accessibilityLabel={`Phase ${o}${nm ? `, ${nm}` : ''}, ${cnt} ${cnt === 1 ? 'task' : 'tasks'}`} onPress={() => setN(o)}
            style={{ borderWidth: 1, borderColor: n === o ? colors.ink : colors.line, backgroundColor: n === o ? colors.ink : colors.surface, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 7, minWidth: 96 }}>
            <Tx s={12.5} w={600} tone={n === o ? 'white' : 'ink'}>{`Phase ${o}`}</Tx>
            <Tx s={11.5} tone={n === o ? 'white' : 'ink3'} numberOfLines={1}>{cnt ? `${cnt} ${cnt === 1 ? 'task' : 'tasks'}` : 'Empty'}{nm ? ` · ${nm.slice(0, 18)}` : ''}</Tx>
          </Pressable>; })}
      </View>

      <Card pad={16} gap={8}>
        <Tx s={14} w={600}>About Sprint {String(n).padStart(2, '0')}</Tx>
        <TextInput value={name} onChangeText={setName} maxLength={60} placeholder="Name, e.g. Foundation" placeholderTextColor={colors.faint} accessibilityLabel="Phase name" style={field} />
        <TextInput value={objective} onChangeText={setObjective} maxLength={300} multiline placeholder="Objective: what should be true when this phase is done?" placeholderTextColor={colors.faint} accessibilityLabel="Phase objective" style={[field, { minHeight: 56, textAlignVertical: 'top' }]} />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <TextInput value={starts} onChangeText={setStarts} maxLength={10} placeholder="Start YYYY-MM-DD" placeholderTextColor={colors.faint} accessibilityLabel="Start date" style={[field, { flex: 1 }]} />
          <TextInput value={ends} onChangeText={setEnds} maxLength={10} placeholder="End YYYY-MM-DD" placeholderTextColor={colors.faint} accessibilityLabel="End date" style={[field, { flex: 1 }]} />
        </View>
        <View style={{ flexDirection: 'row' }}><Btn size="sm" disabled={busy} onPress={savePlan}>Save phase details</Btn></View>
      </Card>

      <Card pad={16} gap={10}>
        <Tx s={14} w={600}>Tasks in Sprint {String(n).padStart(2, '0')} · {list.length}</Tx>
        {list.length === 0 ? <Meta>No tasks yet. Add the first one below.</Meta> : list.map((t) => {
          const u = team.find((x) => x.id === t.assigneeId);
          return (
            <View key={t.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 }}>
              <Pressable accessibilityRole="button" accessibilityLabel={`Open task ${t.title}`} onPress={() => onOpen(t)} style={{ flex: 1 }}><Tx s={13.5} w={500} numberOfLines={1}>{t.title}</Tx></Pressable>
              {u ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Avatar user={u} size={20} /><Meta>{u.name.split(' ')[0]}</Meta></View> : <Meta>Unassigned</Meta>}
              {t.status === 'todo' ? <View style={{ flexDirection: 'row', gap: 4 }}>{options.filter((o) => o !== n).map((o) => <Chip key={o} onPress={() => { void run(() => updateTask(t.id, { sprintNo: o })); }}>{`→ ${String(o).padStart(2, '0')}`}</Chip>)}</View> : null}
              <View style={{ flexDirection: 'row', gap: 4 }}>{team.slice(0, 6).map((m) => <Chip key={m.id} tone={t.assigneeId === m.id ? 'or' : 'default'} onPress={() => { void run(() => updateTask(t.id, { assigneeId: t.assigneeId === m.id ? null : m.id })); }}>{m.name.split(' ')[0].slice(0, 8)}</Chip>)}</View>
            </View>
          );
        })}
      </Card>

      <Card pad={16} gap={8}>
        <Tx s={14} w={600}>Add a task</Tx>
        <TextInput value={title} onChangeText={setTitle} maxLength={120} placeholder="Title" placeholderTextColor={colors.faint} accessibilityLabel="Task title" style={field} />
        <TextInput value={desc} onChangeText={setDesc} maxLength={500} multiline placeholder="Short description and instructions" placeholderTextColor={colors.faint} accessibilityLabel="Task description" style={[field, { minHeight: 56, textAlignVertical: 'top' }]} />
        <TextInput value={accept} onChangeText={setAccept} maxLength={600} multiline placeholder="Acceptance criteria: how will you know it is done?" placeholderTextColor={colors.faint} accessibilityLabel="Acceptance criteria" style={[field, { minHeight: 48, textAlignVertical: 'top' }]} />
        <TextInput value={dueOn} onChangeText={setDueOn} maxLength={10} placeholder="Due date (optional) YYYY-MM-DD" placeholderTextColor={colors.faint} accessibilityLabel="Due date" style={field} />
        <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <Meta>Priority</Meta>{(['low', 'normal', 'high'] as const).map((p) => <Chip key={p} tone={prio === p ? 'or' : 'default'} onPress={() => setPrio(p)}>{p}</Chip>)}
        </View>
        <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <Meta>Assign to</Meta><Chip tone={who === null ? 'or' : 'default'} onPress={() => setWho(null)}>Nobody yet</Chip>
          {team.map((m) => <Chip key={m.id} tone={who === m.id ? 'or' : 'default'} onPress={() => setWho(m.id)}>{m.id === project.ownerId ? 'Me' : m.name.split(' ')[0]}</Chip>)}
        </View>
        <View style={{ flexDirection: 'row' }}><Btn size="sm" kind="primary" disabled={busy || title.trim().length < 2} onPress={add}>Add task</Btn></View>
      </Card>

      {msg ? <Tx s={13} tone="ink2">{msg}</Tx> : null}
      {releasable ? (
        <Card pad={16} gap={6}>
          <Tx s={14} w={600}>Ready to release Sprint {String(n).padStart(2, '0')}?</Tx>
          <Tx s={13} tone="ink2">{unassigned ? `${unassigned} of ${list.length} ${list.length === 1 ? 'task has' : 'tasks have'} no owner yet. ` : ''}Releasing shows these tasks to the team.</Tx>
          <View style={{ flexDirection: 'row' }}><Btn size="sm" kind="primary" onPress={onRelease}>{`Release Phase ${n}`}</Btn></View>
        </Card>
      ) : n > first ? <Meta>Sprint {n} can be released after Sprint {n - 1}.</Meta> : null}
    </View>
  );
}
