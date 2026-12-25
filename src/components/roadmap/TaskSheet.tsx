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
import { TaskDetails } from '@/components/workspace/TaskDetails';
import { ReviewDialog, StartDialog, SubmitDialog, TaskHistory } from '@/components/workspace/BoardDialogs';
import { decideMove, type MoveAction, type SprintState } from '@/lib/sprintBoard';
import { friendlyMessage } from '@/lib/errors';
import { success, warn } from '@/lib/haptics';
import {
  TASK_STATUS, canFlagBlocked, createTask, deleteTask, isIsoDate, setTaskBlocked, updateTask, type TaskCtx,
} from '@/lib/roadmapPlan';
import type { Milestone, Task, TaskStatus, User } from '@/types';

const ACTION_LABEL: Record<MoveAction, string> = { start: 'Start task', submit: 'Submit for review', approve: 'Approve…', changes: 'Request changes…' };

export type TaskTarget = { kind: 'new'; milestoneId: string } | { kind: 'open'; task: Task };

/**
 * One task. The founder writes and assigns it. The person assigned starts it and submits it for review (each asks for a note); only the
 * founder approves it or sends it back. Either can flag a blocker.
 */
export function TaskSheet({ projectId, target, team, milestones, ctx, onClose, onChanged, docked, sprintState = 'active', currentSprintNo }: { docked?: boolean; sprintState?: SprintState; /** The running sprint, so the founder can pick which sprint a task belongs to. */ currentSprintNo?: number; projectId: string; target: TaskTarget | null; team: User[]; milestones: Milestone[]; ctx: TaskCtx; onClose: () => void; onChanged: () => Promise<unknown> }) {
  const owner = ctx.meId === ctx.ownerId;
  const t = target?.kind === 'open' ? target.task : null;
  // The parent remounts this sheet (key) for each task, so the form starts from that task's values.
  const [title, setTitle] = useState(t?.title ?? ''); const [assignee, setAssignee] = useState<string | null>(t?.assigneeId ?? null); const [due, setDue] = useState(t?.dueOn?.slice(0, 10) ?? '');
  const [milestone, setMilestone] = useState<string | null>(t ? t.milestoneId ?? null : target?.kind === 'new' ? target.milestoneId : null);
  const [reason, setReason] = useState(t?.blockedReason ?? ''); const [errors, setErrors] = useState<{ title?: string; due?: string; reason?: string }>({}); const [busy, setBusy] = useState(false);

  // Moving a task (start, submit, approve, send back) always asks for a note first; see BoardDialogs.
  const [dlg, setDlg] = useState<MoveAction | null>(null);
  // A task opens as a read view (sections); the founder edits it on request. A new task opens straight in the form.
  const [editing, setEditing] = useState(!t); const [sprintNo, setSprintNo] = useState<number | undefined>(t?.sprintNo);
  const [description, setDescription] = useState(t?.description ?? ''); const [acceptance, setAcceptance] = useState(t?.acceptance ?? ''); const [priority, setPriority] = useState<'low' | 'normal' | 'high'>(t?.priority ?? 'normal');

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
    const fields = { title, assigneeId: assignee, dueOn: due.trim() || null, milestoneId: milestone, description, acceptance, priority, ...(sprintNo && sprintNo !== t?.sprintNo ? { sprintNo } : {}) };
    return t ? run(() => updateTask(t.id, fields), 'Couldn’t save the task') : run(() => createTask(projectId, fields), 'Couldn’t add the task');
  };
  const actions = t ? (['todo', 'doing', 'review', 'done'] as TaskStatus[]).map((to) => decideMove(t, to, { id: ctx.meId, isOwner: owner }, sprintState)).flatMap((d) => (d.ok ? [d.action] : [])) : [];
  const flag = () => { if (!reason.trim()) { warn(); setErrors({ reason: 'Say what is blocking it.' }); return; } run(() => setTaskBlocked(t!.id, true, reason.trim()), 'Couldn’t flag it', false); };

  const body = (
      <View className="gap-4">
        {owner && editing ? (
          <>
            <Field label="Title *" value={title} onChangeText={(v) => { setTitle(v); setErrors({}); }} placeholder="e.g. Build the dashboard" maxLength={120} counter={120} error={errors.title} />
            <Field label="Short description" value={description} onChangeText={setDescription} multiline maxLength={500} counter={500} />
            <Field label="Acceptance criteria" help="How will you know it is done?" value={acceptance} onChangeText={setAcceptance} multiline maxLength={600} />
            <View className="gap-2">
              <Text variant="strong" className="text-[14px] text-mute">Priority</Text>
              <View className="flex-row flex-wrap gap-2">{(['low', 'normal', 'high'] as const).map((p) => <Chip key={p} size="sm" tone="brand" label={p[0].toUpperCase() + p.slice(1)} active={priority === p} onPress={() => setPriority(p)} />)}</View>
            </View>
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
                <Text variant="strong" className="text-[14px] text-mute">Phase</Text>
                <View className="flex-row flex-wrap gap-2">{milestones.map((m) => <Chip key={m.id} size="sm" tone="brand" label={m.title} active={milestone === m.id} onPress={() => setMilestone(m.id)} />)}</View>
              </View>
            ) : null}
            {currentSprintNo && (!t || t.status === 'todo') ? (
              <View className="gap-2">
                <Text variant="strong" className="text-[14px] text-mute">Phase</Text>
                <View className="flex-row flex-wrap gap-2">{[0, 1, 2, 3].map((d) => currentSprintNo + d).map((k) => <Chip key={k} size="sm" tone="brand" label={`Phase ${k}`} active={(sprintNo ?? currentSprintNo) === k} onPress={() => setSprintNo(k)} />)}</View>
              </View>
            ) : null}
          </>
        ) : t ? <TaskDetails task={t} team={team} milestones={milestones} meId={ctx.meId} /> : null}

        {t ? (
          <View className="gap-2">
            {actions.length ? <View className="flex-row flex-wrap gap-2">{actions.map((a) => <Button key={a} label={ACTION_LABEL[a]} size="sm" variant={a === 'submit' || a === 'start' || a === 'approve' ? 'primary' : 'secondary'} disabled={busy} onPress={() => setDlg(a)} />)}</View>
              : !owner && t.assigneeId === ctx.meId && t.status === 'done' ? <Text variant="caption" className="text-[12.5px]">Approved by the founder.</Text>
              : !owner && t.assigneeId === ctx.meId && t.status === 'review' ? <Text variant="caption" className="text-[12.5px]">Waiting for the founder to review it.</Text>
              : !owner ? <Text variant="caption" className="text-[12.5px]">Only the person it’s assigned to can start or submit this task. The founder approves it.</Text> : null}
            {t.assigneeId === ctx.meId && t.status === 'todo' && sprintState === 'active' ? <Text variant="caption" className="text-[12px]">You can also drag its card to In Progress on the board.</Text> : null}
          </View>
        ) : null}
        {t && (t.startNote || t.submittedSummary || t.acceptance) ? (
          <View style={{ gap: 6 }}>
            {!owner && t.description ? <Text variant="body" className="text-[13.5px] leading-[19px]">{t.description}</Text> : null}
            {!owner && t.acceptance ? <View style={{ gap: 2 }}><Text variant="label">Acceptance criteria</Text><Text variant="body" className="text-[13.5px] leading-[19px]">{t.acceptance}</Text></View> : null}
          </View>
        ) : !owner && t?.description ? <Text variant="body" className="text-[13.5px] leading-[19px]">{t.description}</Text> : null}
        {t ? <TaskHistory taskId={t.id} /> : null}
        {t && dlg === 'start' ? <StartDialog task={t} onClose={() => setDlg(null)} onDone={async () => { await onChanged(); onClose(); }} /> : null}
        {t && dlg === 'submit' ? <SubmitDialog task={t} onClose={() => setDlg(null)} onDone={async () => { await onChanged(); onClose(); }} /> : null}
        {t && (dlg === 'approve' || dlg === 'changes') ? <ReviewDialog task={t} start={dlg} assigneeName={team.find((u) => u.id === t.assigneeId)?.name ?? 'A teammate'} onClose={() => setDlg(null)} onDone={async () => { await onChanged(); onClose(); }} /> : null}

        {t && canFlagBlocked(t, ctx) ? (
          t.blocked
            ? <Button label="Clear the blocker" size="sm" variant="secondary" disabled={busy} onPress={() => run(() => setTaskBlocked(t.id, false, null), 'Couldn’t clear it', false)} />
            : <View className="gap-2"><Field label="Blocked? Say why" value={reason} onChangeText={(v) => { setReason(v); setErrors({}); }} placeholder="Waiting on the API keys" maxLength={200} error={errors.reason} /><View className="self-start"><Button label="Flag as blocked" size="sm" variant="secondary" disabled={busy} onPress={flag} /></View></View>
        ) : null}

        {owner && t && editing ? <View className="flex-row gap-2"><View style={{ flex: 1 }}><Button label="Cancel" variant="secondary" full disabled={busy} onPress={() => setEditing(false)} /></View><View style={{ flex: 1 }}><Button label={busy ? 'Saving…' : 'Save'} full disabled={busy} onPress={save} /></View></View> : null}
        {owner && t && !editing ? <Button label="Edit task" variant="secondary" full disabled={busy} onPress={() => setEditing(true)} /> : null}
        {owner && !t && target?.kind === 'new' ? <Button label={busy ? 'Adding…' : 'Add task'} full disabled={busy} onPress={save} /> : null}
        {owner && t && editing ? <Button label="Delete task" variant="danger" full disabled={busy} onPress={() => Alert.alert('Delete this task?', 'It disappears for everyone.', [{ text: 'Keep it', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => run(() => deleteTask(t.id), 'Couldn’t delete it') }])} /> : null}
        {t ? <CopilotTaskHelp projectId={projectId} taskId={t.id} milestoneId={t.milestoneId} isOwner={owner} onChanged={onChanged} /> : null}
        {t ? <TaskComments task={t} team={team} meId={ctx.meId} ownerId={ctx.ownerId} /> : null}
      </View>
  );
  if (docked) {
    if (!target) return null;
    return (
      <View accessibilityLabel={t ? 'Task panel' : 'New task panel'} style={{ width: 400, borderWidth: 1, borderColor: colors.line, borderRadius: 14, backgroundColor: colors.surface, padding: 16, gap: 12 }}>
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
