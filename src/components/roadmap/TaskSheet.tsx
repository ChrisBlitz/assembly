import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { X } from 'lucide-react-native';
import { colors } from '@/theme';
import { Alert } from '@/lib/alert';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Field } from '@/components/ui/Field';
import { Sheet } from '@/components/ui/Sheet';
import { Text } from '@/components/ui/Text';
import { TaskComments } from '@/components/discussion/TaskComments';
import { CopilotTaskHelp } from '@/components/workspace/CopilotTaskHelp';
import { addTaskComment } from '@/lib/discussion';
import { HANDOFF_NOTE_MAX, checkHandoff } from '@/lib/reviewHandoff';
import { friendlyMessage } from '@/lib/errors';
import { success, warn } from '@/lib/haptics';
import {
  MOVE_LABEL, TASK_STATUS, canFlagBlocked, createTask, deleteTask, isIsoDate, setTaskBlocked, setTaskStatus, taskMoves, updateTask, type TaskCtx,
} from '@/lib/roadmapPlan';
import type { Milestone, Task, TaskStatus, User } from '@/types';

export type TaskTarget = { kind: 'new'; milestoneId: string } | { kind: 'open'; task: Task };

/**
 * One task. The founder writes and assigns it (title, owner, due date, milestone). The person assigned moves it
 * To Do → In Progress → In Review; the founder, or an established teammate, marks it Done or sends it back. Either can flag a blocker.
 */
export function TaskSheet({ projectId, target, team, milestones, ctx, onClose, onChanged, docked }: { docked?: boolean; projectId: string; target: TaskTarget | null; team: User[]; milestones: Milestone[]; ctx: TaskCtx; onClose: () => void; onChanged: () => Promise<unknown> }) {
  const owner = ctx.meId === ctx.ownerId;
  const t = target?.kind === 'open' ? target.task : null;
  // The parent remounts this sheet (key) for each task, so the form starts from that task's values.
  const [title, setTitle] = useState(t?.title ?? ''); const [assignee, setAssignee] = useState<string | null>(t?.assigneeId ?? null); const [due, setDue] = useState(t?.dueOn?.slice(0, 10) ?? '');
  const [milestone, setMilestone] = useState<string | null>(t ? t.milestoneId ?? null : target?.kind === 'new' ? target.milestoneId : null);
  const [reason, setReason] = useState(t?.blockedReason ?? ''); const [errors, setErrors] = useState<{ title?: string; due?: string; reason?: string }>({}); const [busy, setBusy] = useState(false);

  // Sending a task for review asks what was done and for a link to the work; it is posted as a comment on the task.
  const [handoff, setHandoff] = useState(false); const [hNote, setHNote] = useState(''); const [hLink, setHLink] = useState(''); const [hNoLink, setHNoLink] = useState(false); const [hErr, setHErr] = useState<{ note?: string; link?: string }>({});
  const sendForReview = async () => {
    const r = checkHandoff({ note: hNote, link: hLink, noLink: hNoLink });
    if (!r.ok) { warn(); setHErr(r.errors); return; }
    setBusy(true);
    try {
      await setTaskStatus(t!.id, 'review', hNote.trim());
      try { await addTaskComment(t!.id, projectId, ctx.meId, r.comment); } catch { Alert.alert('Sent for review, but your note didn’t save', 'The task moved to In Review. Add your note as a comment so the reviewer can see it.'); }
      await onChanged(); success(); onClose();
    } catch (e) { warn(); Alert.alert('Couldn’t send it for review', friendlyMessage(e)); } finally { setBusy(false); }
  };

  const run = async (job: () => Promise<unknown>, fail: string, close = true) => {
    setBusy(true);
    try { await job(); await onChanged(); success(); if (close) onClose(); } catch (e) { warn(); Alert.alert(fail, friendlyMessage(e)); } finally { setBusy(false); }
  };
  /** Saves an edit, or adds the new task. */
  const save = () => {
    const e: typeof errors = {};
    if (!title.trim()) e.title = 'Give the task a title.';
    if (due.trim() && !isIsoDate(due.trim())) e.due = 'Use the format YYYY-MM-DD.';
    setErrors(e); if (Object.keys(e).length) { warn(); return; }
    const fields = { title, assigneeId: assignee, dueOn: due.trim() || null, milestoneId: milestone };
    return t ? run(() => updateTask(t.id, fields), 'Couldn’t save the task') : run(() => createTask(projectId, fields), 'Couldn’t add the task');
  };
  const moves = t ? taskMoves(t, ctx) : [];
  const flag = () => { if (!reason.trim()) { warn(); setErrors({ reason: 'Say what is blocking it.' }); return; } run(() => setTaskBlocked(t!.id, true, reason.trim()), 'Couldn’t flag it', false); };

  const body = (
      <View className="gap-4">
        {t ? (
          <View className="flex-row flex-wrap items-center gap-2">
            <View style={{ borderColor: `${TASK_STATUS[t.status].color}66`, backgroundColor: `${TASK_STATUS[t.status].color}1A` }} className="rounded-full border px-2.5 py-0.5"><Text variant="caption" style={{ color: TASK_STATUS[t.status].color }} className="text-[12px] font-semibold">{TASK_STATUS[t.status].label}</Text></View>
            {t.blocked ? <Text variant="caption" className="text-[12px] font-semibold text-idea">Blocked: {t.blockedReason}</Text> : null}
          </View>
        ) : null}
        {owner ? (
          <>
            <Field label="Title *" value={title} onChangeText={(v) => { setTitle(v); setErrors({}); }} placeholder="e.g. Build the dashboard" maxLength={120} counter={120} error={errors.title} />
            <View className="gap-2">
              <Text variant="strong" className="text-[14px] text-mute">Assigned to</Text>
              <View className="flex-row flex-wrap gap-2">
                <Chip size="sm" tone="brand" label="Nobody yet" active={assignee === null} onPress={() => setAssignee(null)} />
                {team.map((u) => <Chip key={u.id} size="sm" tone="brand" label={u.id === ctx.meId ? 'Me' : u.name.split(' ')[0]} active={assignee === u.id} onPress={() => setAssignee(u.id)} />)}
              </View>
            </View>
            <Field label="Due date (optional)" value={due} onChangeText={(v) => { setDue(v); setErrors({}); }} placeholder="YYYY-MM-DD" autoCapitalize="none" autoCorrect={false} error={errors.due} />
            {milestones.length > 1 ? (
              <View className="gap-2">
                <Text variant="strong" className="text-[14px] text-mute">Milestone</Text>
                <View className="flex-row flex-wrap gap-2">{milestones.map((m) => <Chip key={m.id} size="sm" tone="brand" label={m.title} active={milestone === m.id} onPress={() => setMilestone(m.id)} />)}</View>
              </View>
            ) : null}
          </>
        ) : t ? (
          <View className="gap-1">
            <Text variant="strong" className="text-[16px]">{t.title}</Text>
            <Text variant="caption">{t.assigneeId ? `Assigned to ${t.assigneeId === ctx.meId ? 'you' : team.find((u) => u.id === t.assigneeId)?.name ?? 'a teammate'}` : 'Not assigned yet'}{t.dueOn ? ` · due ${t.dueOn.slice(0, 10)}` : ''}</Text>
          </View>
        ) : null}

        {moves.length ? (
          <View className="gap-2">
            <Text variant="strong" className="text-[14px] text-mute">Move it</Text>
            <View className="flex-row flex-wrap gap-2">{moves.map((s: TaskStatus) => <Button key={s} label={s === 'doing' && t?.status === 'review' && !owner && t.assigneeId !== ctx.meId ? 'Send back' : MOVE_LABEL[s]} size="sm" variant={s === 'done' || s === 'review' ? 'primary' : 'secondary'} disabled={busy} onPress={() => (s === 'review' ? (setHandoff((v) => !v), setHErr({})) : run(() => setTaskStatus(t!.id, s), 'Couldn’t move the task'))} />)}</View>
            {handoff && t && moves.includes('review') ? (
              <View className="gap-3 rounded-xl border border-line bg-bg p-3">
                <Text variant="strong" className="text-[14px]">Send “{t.title}” for review</Text>
                <Field label="What did you do? *" help="Be specific: what you built or changed, how you tested it, and anything the reviewer should look at." value={hNote} onChangeText={(v) => { setHNote(v); setHErr((e) => ({ ...e, note: undefined })); }} multiline maxLength={HANDOFF_NOTE_MAX} counter={HANDOFF_NOTE_MAX} error={hErr.note} />
                {hNoLink ? null : <Field label="Link to the work *" help="A GitHub pull request or commit, a Figma file, a document or a live page." value={hLink} onChangeText={(v) => { setHLink(v); setHErr((e) => ({ ...e, link: undefined })); }} placeholder="https://github.com/…" autoCapitalize="none" autoCorrect={false} keyboardType="url" maxLength={300} error={hErr.link} />}
                <View className="flex-row"><Chip size="sm" tone="brand" label="There is no link for this task" active={hNoLink} onPress={() => { setHNoLink((v) => !v); setHErr((e) => ({ ...e, link: undefined })); }} /></View>
                <Button label={busy ? 'Sending…' : 'Send for review'} full disabled={busy} onPress={sendForReview} />
              </View>
            ) : null}
            {t && t.assigneeId === ctx.meId && !owner ? <Text variant="caption" className="text-[12px]">When it’s finished, send it for review. The founder or a teammate marks it Done.</Text> : null}
          </View>
        ) : t && !owner ? <Text variant="caption">Only the person it’s assigned to, or the founder, can move this task.</Text> : null}

        {t && canFlagBlocked(t, ctx) ? (
          t.blocked
            ? <Button label="Clear the blocker" size="sm" variant="secondary" disabled={busy} onPress={() => run(() => setTaskBlocked(t.id, false, null), 'Couldn’t clear it', false)} />
            : <View className="gap-2"><Field label="Blocked? Say why" value={reason} onChangeText={(v) => { setReason(v); setErrors({}); }} placeholder="Waiting on the API keys" maxLength={200} error={errors.reason} /><View className="self-start"><Button label="Flag as blocked" size="sm" variant="secondary" disabled={busy} onPress={flag} /></View></View>
        ) : null}

        {owner && t ? <Button label={busy ? 'Saving…' : 'Save'} full disabled={busy} onPress={save} /> : null}
        {owner && !t && target?.kind === 'new' ? <Button label={busy ? 'Adding…' : 'Add task'} full disabled={busy} onPress={save} /> : null}
        {owner && t ? <Button label="Delete task" variant="danger" full disabled={busy} onPress={() => Alert.alert('Delete this task?', 'It disappears for everyone.', [{ text: 'Keep it', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => run(() => deleteTask(t.id), 'Couldn’t delete it') }])} /> : null}
        {t ? <CopilotTaskHelp projectId={projectId} taskId={t.id} milestoneId={t.milestoneId} isOwner={owner} onChanged={onChanged} /> : null}
        {t ? <TaskComments task={t} team={team} meId={ctx.meId} ownerId={ctx.ownerId} /> : null}
      </View>
  );
  if (docked) {
    if (!target) return null;
    return (
      <View accessibilityLabel={t ? 'Task panel' : 'New task panel'} style={{ width: 340, borderWidth: 1, borderColor: colors.line, borderRadius: 14, backgroundColor: colors.surface, padding: 16, gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text variant="strong" className="text-[16px]">{t ? 'Task' : 'New task'}</Text>
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close task" hitSlop={8}><X size={18} color={colors.mute} /></Pressable>
        </View>
        {body}
      </View>
    );
  }
  return <Sheet visible={!!target} onClose={onClose} title={t ? 'Task' : 'New task'}>{body}</Sheet>;
}
