import { Link2 } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { Alert } from '@/lib/alert';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { PressableScale } from '@/components/ui/PressableScale';
import { Sheet } from '@/components/ui/Sheet';
import { Text } from '@/components/ui/Text';
import { httpsLink } from '@/lib/blueprint';
import { friendlyMessage } from '@/lib/errors';
import { success, warn } from '@/lib/haptics';
import { openUrl } from '@/lib/links';
import {
  CHECKIN_KINDS, EVIDENCE, REVIEW, REVIEW_ACTION, REVIEW_NOTE_MAX, acknowledgeContribution, clarifyContribution, requestClarification,
  useCheckinHistory, useReviewEvents, type CheckinRecord,
} from '@/lib/sprint';
import { colors } from '@/theme';
import type { User } from '@/types';
import { useQueryClient } from '@tanstack/react-query';
import { useGithubAuthor } from '@/lib/githubCheck';
import { useGithubCapability } from '@/lib/authProviders';
import { isGithubProof, verifyOnGithub } from '@/lib/githubAuth';
import { GithubVerdict } from '@/components/workspace/GithubVerdict';

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

export interface ReviewContext { meId: string; ownerId: string; canReview: boolean; users: User[] }

/**
 * One person's weekly check-ins, newest first. Completed ones are contributions: self-reported evidence that a teammate can
 * Acknowledge, or Ask to clarify. The contributor answers, then someone acknowledges it. Every step stays in the history.
 */
export function CheckinHistorySheet({ projectId, userId, name, visible, onClose, review }: { projectId: string; userId: string; name: string; visible: boolean; onClose: () => void; review?: ReviewContext }) {
  const q = useCheckinHistory(projectId, userId, visible);
  const rows = q.data ?? [];
  return (
    <Sheet visible={visible} onClose={onClose} title={`${name} check-ins`}>
      <View className="gap-3">
        <Text variant="caption" className="text-[12.5px]">Contributions are self-reported. Assembly doesn’t check the links; “Acknowledged” means a teammate looked at the evidence.</Text>
        {q.isLoading ? <Text variant="meta">Loading…</Text> : null}
        {!q.isLoading && rows.length === 0 ? <Text variant="meta" className="text-[13.5px]">No check-ins yet.</Text> : null}
        {rows.map((r) => <RecordCard key={r.id} projectId={projectId} contributorId={userId} r={r} review={review} />)}
      </View>
    </Sheet>
  );
}

type Mode = null | 'ask' | 'answer';

export function RecordCard({ projectId, contributorId, r, review }: { projectId: string; contributorId: string; r: CheckinRecord; review?: ReviewContext }) {
  const qc = useQueryClient();
  const [mode, setMode] = useState<Mode>(null); const [note, setNote] = useState(''); const [url, setUrl] = useState(''); const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false); const [showHistory, setShowHistory] = useState(false);
  const events = useReviewEvents(r.id, showHistory);
  const k = CHECKIN_KINDS[r.kind]; const st = r.reviewStatus ? REVIEW[r.reviewStatus] : null;
  const who = (id?: string) => (id && review ? (id === review.meId ? 'You' : review.users.find((u) => u.id === id)?.name ?? 'A teammate') : 'A teammate');

  const mine = !!review && contributorId === review.meId;
  const pending = r.reviewStatus === 'pending';
  const asked = pending && !!r.disputeReason;
  const answered = asked && !!r.clarification;
  const canReview = !!review && !mine && review.canReview && pending;
  const canAsk = canReview && (!asked || answered);
  const canAnswer = mine && asked && !answered;
  // Optional GitHub hint for whoever is reviewing (never stored, never required).
  const contributor = review?.users.find((u) => u.id === contributorId);
  const gh = useGithubAuthor(r.proofUrl, contributor?.github, canReview && r.kind === 'completed');

  // The server's GitHub check (044): the contributor or anyone who may review can (re)run it.
  const githubVerify = useGithubCapability('verify');
  const canCheckGithub = githubVerify && r.kind === 'completed' && isGithubProof(r.proofUrl) && (mine || !!review?.canReview);
  const [checking, setChecking] = useState(false);
  const checkGithub = async () => { setChecking(true); try { await verifyOnGithub({ checkinId: r.id }); await qc.invalidateQueries({ queryKey: ['pulse-history', projectId] }); } finally { setChecking(false); } };
  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: ['pulse-history', projectId] }), qc.invalidateQueries({ queryKey: ['pulse-status', projectId] }), qc.invalidateQueries({ queryKey: ['contribution-events', r.id] }), qc.invalidateQueries({ queryKey: ['ship-preview', projectId] })]);
  const run = async (fn: () => Promise<void>, failTitle: string) => {
    setBusy(true);
    try { await fn(); await refresh(); success(); setMode(null); setNote(''); setUrl(''); setError(undefined); }
    catch (e) { warn(); Alert.alert(failTitle, friendlyMessage(e)); } finally { setBusy(false); }
  };
  const needNote = (msg: string) => { if (!note.trim()) { setError(msg); warn(); return false; } return true; };
  const acknowledge = () => Alert.alert('Acknowledge this contribution?', 'You are saying you looked at the evidence and it matches what they described. It then counts as verified work.', [
    { text: 'Not yet', style: 'cancel' }, { text: 'Acknowledge', onPress: () => run(() => acknowledgeContribution(r.id), 'Couldn’t acknowledge') }]);
  const ask = () => { if (needNote('Say what you’d like clarified.')) run(() => requestClarification(r.id, note.trim()), 'Couldn’t send the question'); };
  const answer = () => {
    if (!needNote('Explain, or add the missing evidence.')) return;
    const link = url.trim() ? httpsLink(url) : null; if (url.trim() && !link) { setError('That doesn’t look like a valid link.'); warn(); return; }
    run(() => clarifyContribution(r.id, note.trim(), link), 'Couldn’t send your answer');
  };

  return (
    <View className="gap-1.5 rounded-[16px] border border-line bg-surface p-3.5">
      <View className="flex-row items-center justify-between gap-2">
        <View className="flex-row flex-wrap items-center gap-1.5">
          <View style={{ borderColor: `${k.color}66`, backgroundColor: `${k.color}1A` }} className="rounded-full border px-2.5 py-0.5"><Text variant="caption" style={{ color: k.color }} className="text-[12px] font-semibold">{k.label}</Text></View>
          {st ? <View accessibilityLabel={`Review: ${st.label}`} style={{ borderColor: `${st.color}66`, backgroundColor: `${st.color}1A` }} className="rounded-full border px-2.5 py-0.5"><Text variant="caption" style={{ color: st.color }} className="text-[12px] font-semibold">{st.label}</Text></View> : null}
        </View>
        <Text variant="caption" className="text-[12px]">Week of {day(r.cycleStart)}</Text>
      </View>
      <Text variant="soft" className="text-[14px] leading-[20px]">{r.summary}</Text>
      {r.myPart ? <Text variant="caption" className="text-[12.5px]">Their part: {r.myPart}</Text> : null}
      {r.help ? <Text variant="caption">Help needed: {r.help}</Text> : null}
      {r.proofUrl ? <PressableScale onPress={() => openUrl(r.proofUrl!)} hitSlop={8} haptic={false}><View className="flex-row items-center gap-1"><Link2 size={13} color={colors.ink} /><Text variant="strong" className="text-[12px] text-ink">{r.evidenceType ? `Open ${EVIDENCE[r.evidenceType].label.toLowerCase()}` : 'Open link'}</Text></View></PressableScale> : null}
      {r.githubStatus ? <GithubVerdict status={r.githubStatus} login={r.githubLogin} merged={r.githubMerged} /> : null}
      {!r.githubStatus && canCheckGithub ? <PressableScale onPress={checkGithub} hitSlop={8} haptic={false} disabled={checking} accessibilityLabel="Check this link on GitHub"><Text variant="strong" className="text-[12px] text-ink">{checking ? 'Checking GitHub…' : 'Check on GitHub'}</Text></PressableScale> : null}
      {r.githubStatus && r.githubStatus !== 'verified' && canCheckGithub ? <PressableScale onPress={checkGithub} hitSlop={8} haptic={false} disabled={checking} accessibilityLabel="Check this link on GitHub again"><Text variant="strong" className="text-[12px] text-ink">{checking ? 'Checking GitHub…' : 'Check again'}</Text></PressableScale> : null}
      {gh.data && !r.githubStatus ? (
        <Text variant="caption" accessibilityLabel="GitHub author check" className={`text-[12px] ${gh.data.matches === false ? 'text-idea' : gh.data.matches ? 'text-live' : ''}`}>
          {gh.data.matches === true ? `✓ On GitHub this was authored by @${gh.data.author}, their linked account.`
            : gh.data.matches === false ? `⚠ On GitHub this was authored by @${gh.data.author}, not their linked account. Worth asking about.`
            : `On GitHub this was authored by @${gh.data.author}. They haven’t linked a GitHub account to compare.`}
        </Text>
      ) : null}
      {r.kind === 'completed' ? <Text variant="caption" className="text-[12px]">Submitted {day(r.createdAt ?? r.updatedAt)}{st ? ` · ${st.hint}` : ''}</Text> : null}

      {r.disputeReason ? <View className="mt-1 gap-1 rounded-xl border border-line bg-bg p-2.5">
        <Text variant="caption" className="text-[12.5px]"><Text variant="strong" className="text-[12.5px]">{who(r.reviewedBy)} asked: </Text>{r.disputeReason}</Text>
        {r.clarification ? <Text variant="caption" className="text-[12.5px]"><Text variant="strong" className="text-[12.5px]">Answer: </Text>{r.clarification}</Text> : asked ? <Text variant="caption" className="text-[12px] text-idea">Waiting for an answer</Text> : null}
        {r.clarificationUrl ? <PressableScale onPress={() => openUrl(r.clarificationUrl!)} hitSlop={8} haptic={false}><Text variant="strong" className="text-[12px] text-ink">Open the added evidence</Text></PressableScale> : null}
        {r.resolution ? <Text variant="caption" className="text-[12.5px]"><Text variant="strong" className="text-[12.5px]">{r.resolution === 'acknowledged' ? 'Acknowledged' : 'Not accepted'} by {who(r.resolvedBy)}: </Text>{r.resolutionNote}</Text> : null}
      </View> : null}
      {r.reviewStatus === 'acknowledged' && r.reviewedBy && !r.disputeReason ? <Text variant="caption" className="text-[12px]">Acknowledged by {who(r.reviewedBy)}</Text> : null}

      {(canReview || canAnswer) && mode === null ? <View className="mt-1 flex-row flex-wrap gap-2">
        {canReview ? <Button label="Acknowledge" size="sm" disabled={busy} onPress={acknowledge} /> : null}
        {canAsk ? <Button label="Ask to clarify" size="sm" variant="secondary" disabled={busy} onPress={() => setMode('ask')} /> : null}
        {canAnswer ? <Button label="Answer" size="sm" disabled={busy} onPress={() => setMode('answer')} /> : null}
      </View> : null}

      {mode ? (
        <View className="mt-1 gap-2">
          <Field label={mode === 'ask' ? 'What would you like clarified? *' : 'Your answer *'} multiline value={note}
            onChangeText={(v) => { setNote(v); setError(undefined); }} maxLength={REVIEW_NOTE_MAX} counter={REVIEW_NOTE_MAX} error={error}
            help={mode === 'ask' ? 'Be specific, for example which part of the work is yours.' : 'Point to where in the work the answer can be found.'} />
          {mode === 'ask' ? <Text variant="caption" className="text-[12px]">It’s a question, not an accusation. They’re told and can answer; anyone on the team can acknowledge it afterwards.</Text> : null}
          {mode === 'answer' ? <Field label="More evidence (optional)" value={url} onChangeText={(v) => { setUrl(v); setError(undefined); }} placeholder="https://…" autoCapitalize="none" autoCorrect={false} keyboardType="url" /> : null}
          <View className="flex-row flex-wrap gap-2">
            <Button label={busy ? 'Sending…' : mode === 'ask' ? 'Send question' : 'Send answer'} size="sm" disabled={busy} onPress={mode === 'ask' ? ask : answer} />
            <Button label="Cancel" size="sm" variant="ghost" disabled={busy} onPress={() => { setMode(null); setNote(''); setUrl(''); setError(undefined); }} />
          </View>
        </View>
      ) : null}

      {r.kind === 'completed' ? (
        <PressableScale onPress={() => setShowHistory((x) => !x)} hitSlop={8} haptic={false} accessibilityLabel="Review history"><Text variant="strong" className="mt-1 text-[12px] text-ink">{showHistory ? 'Hide history' : 'Show history'}</Text></PressableScale>
      ) : null}
      {showHistory ? <View className="gap-1 border-l border-line pl-3">
        {(events.data ?? []).map((e) => <Text key={e.id} variant="caption" className="text-[12px]">{day(e.createdAt)} · {REVIEW_ACTION[e.action] ?? e.action} · {who(e.actorId)}{e.note ? `: ${e.note}` : ''}</Text>)}
        {events.isLoading ? <Text variant="caption" className="text-[12px]">Loading…</Text> : null}
      </View> : null}
    </View>
  );
}
