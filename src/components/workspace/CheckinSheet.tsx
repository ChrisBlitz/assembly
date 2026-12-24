import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Alert } from '@/lib/alert';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Sheet } from '@/components/ui/Sheet';
import { Text } from '@/components/ui/Text';
import { httpsLink } from '@/lib/blueprint';
import { friendlyMessage } from '@/lib/errors';
import { success, warn } from '@/lib/haptics';
import { Chip } from '@/components/ui/Chip';
import { activityCount, activityDraft, type WeekActivity } from '@/lib/roadmapPlan';
import { useGithubCapability } from '@/lib/authProviders';
import { isGithubProof, verifyOnGithub } from '@/lib/githubAuth';
import { CHECKIN_KINDS, EVIDENCE, EVIDENCE_TYPES, SUMMARY_MAX, historyKey, pulseKey, submitCheckin, suggestEvidence, type CheckinKind, type EvidenceType } from '@/lib/sprint';
import { useQueryClient } from '@tanstack/react-query';

const SUMMARY_HELP: Record<CheckinKind, string> = {
  completed: 'A sentence or two on what you finished this week.',
  in_progress: 'A sentence or two on what you are working on.',
  blocked: 'What is stopping you from moving forward.',
};
const COPY: Record<CheckinKind, { title: string; intro: string; summary: string; placeholder: string; link: string; button: string }> = {
  completed: { title: 'Check in: Completed', intro: 'Share what you finished and a link to it. It is self-reported until a teammate acknowledges it; only acknowledged work counts toward your badge.', summary: 'What did you complete? *', placeholder: 'Built the login screen and connected it to Supabase', link: 'Link to the evidence *', button: 'Check in' },
  in_progress: { title: 'Check in: In progress', intro: 'Say what you are working on. This counts as this week’s check-in, but not as a finished contribution.', summary: 'What are you working on? *', placeholder: 'Building the quiz results screen', link: 'Link (optional)', button: 'Check in' },
  blocked: { title: 'Check in: Blocked', intro: 'Your founder is told right away. Saying so early is better than going quiet.', summary: 'What is stopping you? *', placeholder: 'Waiting on the API keys before I can finish login', link: 'Link (optional)', button: 'Flag as blocked' },
};

/**
 * The weekly check-in, in three kinds. Completed needs a link and a description; In progress needs a description;
 * Blocked needs what is in the way and what help is needed. Sending again in the same week edits the check-in.
 */
export function CheckinSheet({ projectId, kind, visible, onClose, initial, roleTitle = '', activity }: { projectId: string; kind: CheckinKind; visible: boolean; onClose: () => void; initial?: { summary?: string; url?: string; help?: string; evidenceType?: EvidenceType; myPart?: string }; roleTitle?: string; activity?: WeekActivity }) {
  const qc = useQueryClient();
  const [url, setUrl] = useState(''); const [summary, setSummary] = useState(''); const [help, setHelp] = useState('');
  const [evidence, setEvidence] = useState<EvidenceType>(suggestEvidence(roleTitle)); const [myPart, setMyPart] = useState('');
  const [errors, setErrors] = useState<{ url?: string; summary?: string; help?: string; myPart?: string }>({}); const [busy, setBusy] = useState(false);
  useEffect(() => { if (visible) { setUrl(initial?.url ?? ''); setSummary(initial?.summary ?? (activity && activityCount(activity) && kind !== 'blocked' ? activityDraft(kind === 'in_progress' ? { done: [], review: [], doing: activity.doing } : activity) : '')); setHelp(initial?.help ?? ''); setEvidence(initial?.evidenceType ?? suggestEvidence(roleTitle)); setMyPart(initial?.myPart ?? ''); setErrors({}); } }, [visible, kind]);   // eslint-disable-line react-hooks/exhaustive-deps
  const c = COPY[kind];

  const githubVerify = useGithubCapability('verify');
  const send = async () => {
    const e: { url?: string; summary?: string; help?: string; myPart?: string } = {};
    const given = url.trim() !== ''; const link = given ? httpsLink(url) : null;
    if (kind === 'completed' && !link) e.url = 'Add a link to what you finished: a pull request, Figma frame or staging page.';
    else if (kind !== 'completed' && given && !link) e.url = 'That doesn’t look like a valid link.';
    if (!summary.trim()) e.summary = kind === 'blocked' ? 'Say what is stopping you.' : 'Add a short description.';
    else if (summary.trim().length > SUMMARY_MAX) e.summary = `Keep it to ${SUMMARY_MAX} characters.`;
    if (kind === 'completed') { if (!myPart.trim()) e.myPart = 'Say what you personally did.'; else if (myPart.trim().length > SUMMARY_MAX) e.myPart = `Keep it to ${SUMMARY_MAX} characters.`; }
    if (kind === 'blocked') { if (!help.trim()) e.help = 'Say what help you need.'; else if (help.trim().length > SUMMARY_MAX) e.help = `Keep it to ${SUMMARY_MAX} characters.`; }
    setErrors(e); if (Object.keys(e).length) { warn(); return; }
    setBusy(true);
    try {
      await submitCheckin(projectId, kind, link, summary.trim(), kind === 'blocked' ? help.trim() : null, kind === 'completed' ? { type: evidence, myPart: myPart.trim() } : null);
      await Promise.all([qc.invalidateQueries({ queryKey: pulseKey(projectId) }), qc.invalidateQueries({ queryKey: ['pulse-history', projectId] })]);
      // A GitHub PR or commit is checked against GitHub in the background; the verdict appears in the history when it lands.
      if (githubVerify && kind === 'completed' && link && isGithubProof(link)) verifyOnGithub({ projectId }).then(() => qc.invalidateQueries({ queryKey: ['pulse-history', projectId] }));
      success(); onClose();
    } catch (err) { warn(); Alert.alert('Couldn’t check in', friendlyMessage(err)); } finally { setBusy(false); }
  };

  return (
    <Sheet visible={visible} onClose={onClose} title={c.title}>
      <View className="gap-4">
        <Text variant="caption">{c.intro}</Text>
        {activity && activityCount(activity) ? (
          <View accessibilityLabel="Task activity this week" className="gap-1 rounded-xl border border-line bg-bg p-3">
            <Text variant="strong" className="text-[13px] text-mute">From your tasks this week</Text>
            {[...activity.done.map((t) => `Done: ${t.title}`), ...activity.review.map((t) => `In review: ${t.title}`), ...activity.doing.map((t) => `In progress: ${t.title}`)].map((l) => <Text key={l} variant="caption" className="text-[12.5px]">{l}</Text>)}
            <Text variant="caption" className="text-[12px]">Already recorded from the board, so you don’t have to type it again. Edit the description if you like.</Text>
          </View>
        ) : null}
        <Field label={c.summary} help={SUMMARY_HELP[kind]} multiline value={summary} onChangeText={(v) => { setSummary(v); setErrors((x) => ({ ...x, summary: undefined })); }} maxLength={SUMMARY_MAX} counter={SUMMARY_MAX} error={errors.summary} />
        {kind === 'completed' ? (
          <View className="gap-2">
            <Text variant="strong" className="text-[14px] text-mute">What kind of evidence?</Text>
            <View className="flex-row flex-wrap gap-2">{EVIDENCE_TYPES.map((t) => <Chip key={t} label={EVIDENCE[t].label} size="sm" active={evidence === t} onPress={() => setEvidence(t)} />)}</View>
          </View>
        ) : null}
        <Field label={c.link} value={url} onChangeText={(v) => { setUrl(v); setErrors((x) => ({ ...x, url: undefined })); }} placeholder={kind === 'completed' ? EVIDENCE[evidence].placeholder : 'github.com/you/repo/pull/12'} autoCapitalize="none" autoCorrect={false} keyboardType="url" error={errors.url} />
        {kind === 'completed' ? <Field label="Your part in it *" help="Which part of this you did yourself, so teammates can check it." multiline value={myPart} onChangeText={(v) => { setMyPart(v); setErrors((x) => ({ ...x, myPart: undefined })); }} maxLength={SUMMARY_MAX} counter={SUMMARY_MAX} error={errors.myPart} /> : null}
        {kind === 'blocked' ? <Field label="What help do you need? *" help="What would unblock you, and who could give it." multiline value={help} onChangeText={(v) => { setHelp(v); setErrors((x) => ({ ...x, help: undefined })); }} maxLength={SUMMARY_MAX} counter={SUMMARY_MAX} error={errors.help} /> : null}
        <Button label={busy ? 'Sending…' : c.button} variant={kind === 'blocked' ? 'secondary' : 'primary'} full disabled={busy} onPress={send} />
      </View>
    </Sheet>
  );
}
export { CHECKIN_KINDS, historyKey };
