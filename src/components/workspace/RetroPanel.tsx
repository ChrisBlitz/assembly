import { Check, Plus, X } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { Alert } from '@/lib/alert';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Field } from '@/components/ui/Field';
import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import { friendlyMessage } from '@/lib/errors';
import { success, warn } from '@/lib/haptics';
import { RETRO_QUESTIONS, addRetroAction, removeRetroAction, saveRetro, setRetroActionDone, useRetros, type RetroKey } from '@/lib/retro';
import { toast } from '@/lib/toast';
import { colors } from '@/theme';
import type { Project, User } from '@/types';

const EMPTY: Record<RetroKey, string> = { wentWell: '', wentBadly: '', learned: '', change: '', nextPriority: '' };

/**
 * End-of-sprint retrospective. Everyone on the team answers five short questions about the sprint, sees what the rest
 * of the team wrote, and the team keeps a shared list of actions for the next sprint. The database decides who may
 * read and write (members only; your answers are yours to edit; actions can be ticked by whoever they're for).
 */
export function RetroPanel({ project, me, team }: { project: Project; me: User; team: User[] }) {
  const current = Math.max(1, project.sprintNumber ?? 1);
  const { retros, actions, isLoading, error, refresh } = useRetros(project.id, true);
  const sprints = useMemo(() => [...new Set([current, ...retros.map((r) => r.sprint), ...actions.map((a) => Math.max(1, a.sprint - 1))])].filter((n) => n >= 1 && n <= current).sort((a, b) => b - a), [current, retros, actions]);
  const [sprint, setSprint] = useState(current);
  const mine = retros.find((r) => r.sprint === sprint && r.authorId === me.id);
  const others = retros.filter((r) => r.sprint === sprint && r.authorId !== me.id);
  const [draft, setDraft] = useState<Record<RetroKey, string>>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState('');
  const [owner, setOwner] = useState<string | undefined>(undefined);
  // Load my saved answers into the form when the sprint (or the saved copy) changes.
  const savedKey = `${sprint}:${mine?.updatedAt ?? ''}`;
  const [loadedKey, setLoadedKey] = useState('');
  if (loadedKey !== savedKey) { setLoadedKey(savedKey); setDraft(mine ? mine.answers : EMPTY); }
  const dirty = RETRO_QUESTIONS.some((q) => draft[q.key].trim() !== (mine?.answers[q.key] ?? ''));
  const filled = RETRO_QUESTIONS.some((q) => draft[q.key].trim());
  const forNext = actions.filter((a) => a.sprint === sprint + 1);
  const name = (id?: string) => (id === me.id ? 'You' : team.find((u) => u.id === id)?.name.split(' ')[0] ?? 'Someone');

  const run = async (job: Promise<unknown>, ok?: string) => { try { await job; if (ok) toast.show({ title: ok }); } catch (e) { warn(); Alert.alert('Couldn’t do that', friendlyMessage(e)); } };
  const save = async () => { setBusy(true); await run(saveRetro(project.id, sprint, me.id, draft).then(() => { success(); refresh(); }), 'Reflection saved'); setBusy(false); };
  const add = async () => { if (!text.trim()) return; await run(addRetroAction(project.id, sprint + 1, text, owner, me.id).then(() => { setText(''); setOwner(undefined); refresh(); })); };

  if (!project.sprintStartedAt) return <View className="rounded-2xl border border-dashed border-line p-5"><Text variant="caption">Retrospectives open once the first sprint starts.</Text></View>;
  if (error) return <View className="rounded-2xl border border-dashed border-line p-5"><Text variant="caption">Retrospectives aren’t switched on for this project yet.</Text></View>;

  return (
    <View className="gap-4">
      <View className="gap-1">
        <Text variant="section">Sprint retrospective</Text>
        <Text variant="caption" className="text-[13px]">What happened, what we learned, and what changes next. Everyone writes their own; the team sees all of it.</Text>
      </View>
      {sprints.length > 1 ? <View className="flex-row flex-wrap gap-2">{sprints.map((n) => <Chip key={n} size="sm" label={`Sprint ${n}${n === current ? ' (now)' : ''}`} active={sprint === n} onPress={() => setSprint(n)} />)}</View> : null}

      <View className="gap-3.5 rounded-2xl border border-line bg-surface p-4">
        <Text variant="label">Your reflection · Sprint {sprint}</Text>
        {RETRO_QUESTIONS.map((q) => (
          <Field key={q.key} label={q.label} multiline value={draft[q.key]} onChangeText={(v) => setDraft((d) => ({ ...d, [q.key]: v }))} maxLength={800} />
        ))}
        <Button label={busy ? 'Saving…' : mine ? 'Update reflection' : 'Save reflection'} size="sm" disabled={busy || !dirty || !filled} onPress={save} />
      </View>

      <View className="gap-2.5">
        <Text variant="label">Team reflections · {others.length + (mine ? 1 : 0)} of {team.length}</Text>
        {isLoading ? <Text variant="caption">Loading…</Text> : others.length === 0 ? <Text variant="caption" className="text-[13px]">Nobody else has written theirs yet.</Text> : others.map((r) => {
          const u = team.find((x) => x.id === r.authorId);
          return (
            <View key={r.id} className="gap-2 rounded-2xl border border-line bg-surface p-4">
              <View className="flex-row items-center gap-2.5">{u ? <Avatar user={u} size={28} /> : null}<Text variant="strong" className="text-[14px] font-semibold">{u?.name ?? 'Teammate'}</Text></View>
              {RETRO_QUESTIONS.filter((q) => r.answers[q.key]).map((q) => (
                <View key={q.key} className="gap-0.5"><Text variant="caption" className="text-[12px]">{q.label}</Text><Text variant="body" className="text-[14px] leading-[20px] text-ink">{r.answers[q.key]}</Text></View>
              ))}
            </View>
          );
        })}
      </View>

      <View className="gap-2.5">
        <Text variant="label">Action items for Sprint {sprint + 1}</Text>
        <View className="rounded-2xl border border-line bg-surface">
          {forNext.length === 0 ? <View className="p-4"><Text variant="caption" className="text-[13px]">No actions yet. Add the one or two changes the team agreed to try.</Text></View> : forNext.map((a, i) => (
            <View key={a.id} className={`flex-row items-center gap-3 px-4 py-3 ${i ? 'border-t border-hairline' : ''}`}>
              <PressableScale onPress={() => run(setRetroActionDone(a.id, !a.done).then(refresh))} hitSlop={8} haptic={false} to={0.9} accessibilityLabel={`${a.done ? 'Untick' : 'Tick'} ${a.body}`}>
                <View className={`h-6 w-6 items-center justify-center rounded-md border ${a.done ? 'border-live bg-live' : 'border-line'}`}>{a.done ? <Check size={14} color={colors.onInk} strokeWidth={3} /> : null}</View>
              </PressableScale>
              <View className="flex-1 gap-0.5"><Text variant="body" className={`text-[14px] ${a.done ? 'text-faint line-through' : 'text-ink'}`}>{a.body}</Text>{a.ownerId ? <Text variant="caption" className="text-[12px]">For {name(a.ownerId)}</Text> : null}</View>
              {a.createdBy === me.id || project.ownerId === me.id ? <PressableScale onPress={() => run(removeRetroAction(a.id).then(refresh))} hitSlop={8} haptic={false} accessibilityLabel={`Remove ${a.body}`}><X size={16} color={colors.faint} /></PressableScale> : null}
            </View>
          ))}
          <View className={`gap-2.5 p-4 ${forNext.length ? 'border-t border-hairline' : ''}`}>
            <Field label="New action" value={text} onChangeText={setText} maxLength={300} placeholder="e.g. Review pull requests within a day" />
            <View className="flex-row flex-wrap items-center gap-2">
              <Text variant="caption" className="text-[12px]">For</Text>
              <Chip size="sm" label="Anyone" active={!owner} onPress={() => setOwner(undefined)} />
              {team.map((u) => <Chip key={u.id} size="sm" label={u.id === me.id ? 'Me' : u.name.split(' ')[0]} active={owner === u.id} onPress={() => setOwner(u.id)} />)}
            </View>
            <Button label="Add action" size="sm" variant="secondary" icon={<Plus size={14} color={colors.ink} />} disabled={!text.trim()} onPress={add} />
          </View>
        </View>
      </View>
    </View>
  );
}
