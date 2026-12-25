import { useState } from 'react';
import { View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Sheet } from '@/components/ui/Sheet';
import { Text } from '@/components/ui/Text';
import { friendlyMessage } from '@/lib/errors';
import { timeAgo } from '@/lib/format';
import { reviewTask, startTask, submitTask, useTaskEvents } from '@/lib/roadmapPlan';
import { isGitLink } from '@/lib/sprintBoard';
import { colors } from '@/theme';
import type { Task } from '@/types';

type Common = { task: Task; onClose: () => void; onDone: () => Promise<unknown> | void };

/** Runs a move. The card only changes place when this succeeds: closing or failing leaves it exactly where it was. */
function useMove(onDone: Common['onDone'], onClose: () => void) {
  const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null);
  const run = async (job: () => Promise<unknown>) => { setBusy(true); setError(null); try { await job(); await onDone(); onClose(); } catch (e) { setError(friendlyMessage(e)); } finally { setBusy(false); } };
  return { busy, error, setError, run };
}
const Err = ({ text }: { text: string | null }) => (text ? <Text variant="caption" accessibilityRole="alert" style={{ color: colors.danger }} className="text-[13px]">{text}</Text> : null);

export function StartDialog({ task, onClose, onDone }: Common) {
  const [note, setNote] = useState(''); const m = useMove(onDone, onClose);
  const short = note.trim().length < 10;
  return (
    <Sheet visible onClose={onClose} title="Start working on this task">
      <View style={{ gap: 14 }}>
        <Text variant="strong" className="text-[15px] leading-[21px]">{task.title}</Text>
        <Text variant="caption" className="text-[13px] leading-[18px]">Before you begin, tell your team what you plan to work on.</Text>
        <Field label="What are you planning to accomplish? *" help="For example: build the login screen, connect it to the sign-in endpoint, and add validation." multiline value={note} onChangeText={(v) => { setNote(v); m.setError(null); }} maxLength={600} counter={600} />
        <Err text={m.error} />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}><Button label="Cancel" variant="secondary" full disabled={m.busy} onPress={onClose} /></View>
          <View style={{ flex: 1 }}><Button label={m.busy ? 'Starting…' : 'Start task'} full disabled={m.busy || short} onPress={() => m.run(() => startTask(task.id, note.trim()))} /></View>
        </View>
      </View>
    </Sheet>
  );
}

export function SubmitDialog({ task, onClose, onDone }: Common) {
  const [summary, setSummary] = useState(''); const [link, setLink] = useState(''); const [shot, setShot] = useState(''); const [notes, setNotes] = useState(''); const m = useMove(onDone, onClose);
  const badLink = link.trim() !== '' && !isGitLink(link);
  const badShot = shot.trim() !== '' && !/^https:\/\/\S+$/i.test(shot.trim());
  return (
    <Sheet visible onClose={onClose} title="Submit task for review">
      <View style={{ gap: 14 }}>
        <Text variant="strong" className="text-[15px] leading-[21px]">{task.title}</Text>
        {task.startNote ? <View style={{ backgroundColor: colors.bg, borderRadius: 10, padding: 10, gap: 2 }}><Text variant="caption" className="text-[12px]">You planned</Text><Text variant="body" className="text-[13.5px] leading-[19px]">{task.startNote}</Text></View> : null}
        <Text variant="caption" className="text-[13px] leading-[18px]">Tell your founder what you completed so they can review your work.</Text>
        <Field label="What did you accomplish? *" help="What you built or changed, and how you checked it works." multiline value={summary} onChangeText={(v) => { setSummary(v); m.setError(null); }} maxLength={600} counter={600} />
        <Field label="Link to your work on GitHub *" help="A pull request, a commit or the repository. Your founder uses it to check the work." value={link} onChangeText={(v) => { setLink(v); m.setError(null); }} placeholder="https://github.com/…" autoCapitalize="none" autoCorrect={false} keyboardType="url" error={badLink ? 'Use a GitHub, GitLab or Bitbucket link, like https://github.com/you/app/pull/7' : undefined} />
        <Field label="Screenshot of the finished work (optional)" help="A link to an image or a page that shows it working." value={shot} onChangeText={(v) => { setShot(v); m.setError(null); }} placeholder="https://…" autoCapitalize="none" autoCorrect={false} keyboardType="url" error={badShot ? 'The link must start with https://' : undefined} />
        <Field label="Anything else? (optional)" multiline value={notes} onChangeText={setNotes} maxLength={600} />
        <Err text={m.error} />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}><Button label="Cancel" variant="secondary" full disabled={m.busy} onPress={onClose} /></View>
          <View style={{ flex: 1 }}><Button label={m.busy ? 'Submitting…' : 'Submit for review'} full disabled={m.busy || summary.trim().length < 20 || !isGitLink(link) || badShot} onPress={() => m.run(() => submitTask(task.id, summary.trim(), link.trim(), notes.trim() || null, shot.trim() || null))} /></View>
        </View>
      </View>
    </Sheet>
  );
}

const LABEL: Record<string, string> = { started: 'Plan', submitted: 'Submitted', changes_requested: 'Changes requested', approved: 'Approved', assigned: 'Assigned' };
/** What happened to a task so far: plans, submissions and the founder's feedback, oldest first. Nothing is ever overwritten. */
export function TaskHistory({ taskId, enabled = true }: { taskId: string; enabled?: boolean }) {
  const q = useTaskEvents(taskId, enabled);
  const list = (q.data ?? []).filter((e) => e.kind !== 'assigned');
  if (!list.length) return null;
  return (
    <View accessibilityLabel="Task history" style={{ gap: 8 }}>
      <Text variant="label">History</Text>
      {list.map((e) => (
        <View key={e.id} style={{ borderLeftWidth: 2, borderLeftColor: colors.line, paddingLeft: 10, gap: 2 }}>
          <Text variant="caption" className="text-[12px]">{LABEL[e.kind] ?? e.kind} · {timeAgo(e.createdAt)}</Text>
          {e.body ? <Text variant="body" className="text-[13.5px] leading-[19px]">{e.body}</Text> : null}
          {e.link ? <Text variant="caption" className="text-[12.5px]" style={{ textDecorationLine: 'underline' }}>{e.link}</Text> : null}
          {e.screenshot ? <Text variant="caption" className="text-[12.5px]" style={{ textDecorationLine: 'underline' }}>Screenshot: {e.screenshot}</Text> : null}
          {e.notes ? <Text variant="caption" className="text-[12.5px]">{e.notes}</Text> : null}
        </View>
      ))}
    </View>
  );
}

/** The founder's review: read the submission, then approve it or send it back with written feedback. */
export function ReviewDialog({ task, start, assigneeName, onClose, onDone }: Common & { start: 'approve' | 'changes'; assigneeName: string }) {
  const [asking, setAsking] = useState(start === 'changes'); const [feedback, setFeedback] = useState(''); const m = useMove(onDone, onClose);
  return (
    <Sheet visible onClose={onClose} title="Review submission">
      <View style={{ gap: 14 }}>
        <View style={{ gap: 4 }}>
          <Text variant="strong" className="text-[15px] leading-[21px]">{task.title}</Text>
          <Text variant="caption" className="text-[12.5px]">{assigneeName}{task.submittedAt ? ` · submitted ${timeAgo(task.submittedAt)}` : ''}</Text>
        </View>
        {task.description ? <Text variant="body" className="text-[13.5px] leading-[19px]">{task.description}</Text> : null}
        {task.acceptance ? <View style={{ gap: 2 }}><Text variant="label">Acceptance criteria</Text><Text variant="body" className="text-[13.5px] leading-[19px]">{task.acceptance}</Text></View> : null}
        {task.submittedSummary ? <View style={{ backgroundColor: colors.bg, borderRadius: 10, padding: 10, gap: 2 }}><Text variant="label">What they say they did</Text><Text variant="body" className="text-[14px] leading-[20px]">{task.submittedSummary}</Text></View> : null}
        <TaskHistory taskId={task.id} />
        {asking ? <Field label="What needs to change? *" help="Be specific. They will see this and can fix it and submit again." multiline value={feedback} onChangeText={(v) => { setFeedback(v); m.setError(null); }} maxLength={600} counter={600} /> : null}
        <Err text={m.error} />
        {asking ? (
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}><Button label="Back" variant="secondary" full disabled={m.busy} onPress={() => setAsking(false)} /></View>
            <View style={{ flex: 1 }}><Button label={m.busy ? 'Sending…' : 'Send back'} full disabled={m.busy || feedback.trim().length < 10} onPress={() => m.run(() => reviewTask(task.id, 'changes', feedback.trim()))} /></View>
          </View>
        ) : (
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}><Button label="Request changes" variant="secondary" full disabled={m.busy} onPress={() => setAsking(true)} /></View>
            <View style={{ flex: 1 }}><Button label={m.busy ? 'Approving…' : 'Approve'} full disabled={m.busy} onPress={() => m.run(() => reviewTask(task.id, 'approve', null))} /></View>
          </View>
        )}
      </View>
    </Sheet>
  );
}
