import { useGithubCapability } from '@/lib/authProviders';
import { syncGithubActivity, useProjectGithub } from '@/lib/githubAuth';
import { toast } from '@/lib/toast';
import { History, Link2, RotateCcw, UserCheck } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { Alert } from '@/lib/alert';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import { friendlyMessage } from '@/lib/errors';
import { timeAgo } from '@/lib/format';
import { success, warn } from '@/lib/haptics';
import { KindTag } from '@/components/workspace/PulseCheckCard';
import { CheckinHistorySheet } from '@/components/workspace/CheckinHistorySheet';
import { HEALTH, REVIEW, normalizeKind, reinstateMember, reopenRole, type PulseMember } from '@/lib/sprint';
import { openUrl } from '@/lib/links';
import { actions } from '@/lib/store';
import { colors } from '@/theme';
import type { Task, User } from '@/types';
import { weekActivity } from '@/lib/roadmapPlan';
import { cycleStart } from '@/lib/sprint';
import { useQueryClient } from '@tanstack/react-query';

/** Everyone's weekly status at a glance: green, yellow or red, their latest proof, and who is blocked. */
export function PulseCheckTable({ projectId, rows, users, meId, isOwner, started, tasks = [] }: { projectId: string; rows: PulseMember[]; users: User[]; meId: string; isOwner: boolean; started: boolean; tasks?: Task[] }) {
  const since = cycleStart();
  const qc = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const [history, setHistory] = useState<{ userId: string; name: string; canReview: boolean } | null>(null);
  const ownerId = rows.find((r) => r.isOwner)?.userId ?? '';
  // Real GitHub activity in the project's repo, for members who connected GitHub (migration 044).
  const gh = useProjectGithub(projectId, started);
  const githubSync = useGithubCapability('sync');
  const [syncing, setSyncing] = useState(false);
  const syncGithub = async () => {
    setSyncing(true);
    try { const r = await syncGithubActivity(projectId); await gh.refetch(); if (r.reason) toast.show({ title: r.reason }); else { success(); toast.show({ title: `Synced GitHub for ${r.synced} ${r.synced === 1 ? 'person' : 'people'}` }); } }
    catch (e) { warn(); Alert.alert('Couldn’t sync GitHub', friendlyMessage(e)); } finally { setSyncing(false); }
  };
  const anyGithub = [...(gh.data?.values() ?? [])].some((g) => !!g.login);
  const refresh = () => Promise.all([actions.refresh(), qc.invalidateQueries({ queryKey: ['pulse-status', projectId] })]);
  const reinstate = (m: PulseMember, name: string) => Alert.alert(
    `Reinstate ${name}?`,
    `${name} goes back to Active and keeps everything they have done so far. Their check-in record starts fresh, so they need to check in this Sunday.`,
    [{ text: 'Not yet', style: 'cancel' }, { text: 'Reinstate', onPress: async () => {
      setBusy(m.userId);
      try { await reinstateMember(projectId, m.userId); await refresh(); success(); }
      catch (e) { warn(); Alert.alert('Couldn’t reinstate', friendlyMessage(e)); } finally { setBusy(null); }
    } }],
  );
  const reopen = (m: PulseMember, name: string) => Alert.alert(
    `Re-open ${name}’s role?`,
    `${name} has missed two check-ins in a row. They’ll be removed from the team and the ${m.roleTitle || 'role'} card goes back to the public feed. Their contributions stay on their profile and the project.`,
    [{ text: 'Keep them', style: 'cancel' }, { text: 'Re-open role', style: 'destructive', onPress: async () => {
      setBusy(m.userId);
      try { await reopenRole(projectId, m.userId); await refresh(); success(); }
      catch (e) { warn(); Alert.alert('Couldn’t re-open the role', friendlyMessage(e)); } finally { setBusy(null); }
    } }],
  );

  return (
    <View className="gap-3">
      <View className="flex-row items-baseline justify-between">
        <Text variant="section">Pulse Check</Text>
        <View className="flex-row gap-3">
          {(['active', 'warning', 'flagged'] as const).map((h) => <View key={h} className="flex-row items-center gap-1.5"><View style={{ backgroundColor: HEALTH[h].color }} className="h-2 w-2 rounded-full" /><Text variant="caption" className="text-[12px]">{HEALTH[h].label}</Text></View>)}
        </View>
      </View>
      {started && anyGithub && githubSync ? (
        <PressableScale onPress={syncGithub} disabled={syncing} hitSlop={8} haptic={false} accessibilityLabel="Sync pull requests and commits from GitHub">
          <Text variant="strong" className="text-[13px] text-ink">{syncing ? 'Syncing GitHub…' : 'Sync PRs and commits from GitHub'}</Text>
        </PressableScale>
      ) : null}
      {!started ? <Text variant="caption">Weekly check-ins begin once the sprint starts. Every Sunday at 12:00 UTC each person shares a link to what they did.</Text> : null}
      <View className="rounded-[16px] border border-line bg-surface px-4">
        {rows.length === 0 ? <Text variant="meta" className="py-4 text-[13.5px]">No one to show yet.</Text> : null}
        {rows.map((m, i) => {
          const u = users.find((x) => x.id === m.userId);
          const wk = weekActivity(tasks, m.userId, since);
          const name = u?.name ?? 'Teammate'; const h = HEALTH[m.health]; const blocked = normalizeKind(m.lastStatus) === 'blocked'; const kindKey = normalizeKind(m.lastStatus);
          return (
            <View key={m.userId} className={`gap-3 py-4 ${i > 0 ? 'border-t border-line' : ''}`}>
              <View className="flex-row items-center gap-3">
                {u ? <Avatar user={u} size={40} /> : <View className="h-10 w-10 rounded-full bg-raised" />}
                <View className="flex-1 gap-0.5">
                  <Text variant="strong" className="text-[15px] font-semibold" numberOfLines={1}>{m.userId === meId ? 'You' : name}{m.isOwner ? ' · Founder' : ''}</Text>
                  <Text variant="body" className="text-[13px]" numberOfLines={1}>{m.roleTitle}</Text>
                </View>
                {started ? (
                  <View style={{ backgroundColor: `${h.color}14` }} className="flex-row items-center gap-1.5 rounded-full px-2.5 py-1">
                    <View style={{ backgroundColor: h.color }} className="h-2 w-2 rounded-full" /><Text variant="strong" style={{ color: h.color }} className="text-[12.5px] font-semibold">{h.label}</Text>
                  </View>
                ) : null}
              </View>
              {started ? (
                m.lastCheckinAt ? (
                  <View className="ml-[52px] gap-2 rounded-xl bg-bg p-3">
                    <View className="flex-row items-center justify-between gap-2">
                      {kindKey ? <KindTag kind={kindKey} /> : <View />}
                      <Text variant="body" className="text-[12.5px]">{timeAgo(m.lastCheckinAt)}</Text>
                    </View>
                    {m.lastSummary ? <Text variant="body" className="text-[14px] leading-[20px] text-ink">{m.lastSummary}</Text> : null}
                    {blocked && m.lastHelp ? <Text variant="body" className="text-[13.5px] leading-[19px]">Needs: {m.lastHelp}</Text> : null}
                    {kindKey === 'completed' && m.lastMyPart ? <Text variant="body" className="text-[13.5px] leading-[19px]">Their part: {m.lastMyPart}</Text> : null}
                    {(kindKey === 'completed' && m.lastReviewStatus) || m.lastProofUrl ? (
                      <View className="flex-row flex-wrap items-center gap-2 pt-0.5">
                        {kindKey === 'completed' && m.lastReviewStatus ? (
                          <View accessibilityLabel={`Review: ${REVIEW[m.lastReviewStatus].label}`} style={{ backgroundColor: `${REVIEW[m.lastReviewStatus].color}1A` }} className="rounded-md px-2 py-1"><Text variant="strong" style={{ color: REVIEW[m.lastReviewStatus].color }} className="text-[12px] font-semibold">{REVIEW[m.lastReviewStatus].label}</Text></View>
                        ) : null}
                        {m.lastProofUrl ? <PressableScale onPress={() => openUrl(m.lastProofUrl!)} hitSlop={8} haptic={false} accessibilityLabel="Open proof"><View className="flex-row items-center gap-1 rounded-md border border-line bg-surface px-2 py-1"><Link2 size={13} color={colors.ink} /><Text variant="strong" className="text-[12px]">Proof</Text></View></PressableScale> : null}
                      </View>
                    ) : null}
                  </View>
                ) : <Text variant="body" className="ml-[52px] text-[13.5px]">No check-in yet</Text>
              ) : null}
              {started && (wk.done.length + wk.review.length + wk.doing.length > 0 || (m.acknowledgedCount ?? 0) + (m.pendingCount ?? 0) + (m.disputedCount ?? 0) > 0) ? (
                <View className="ml-[52px] flex-row gap-4">
                  {wk.done.length + wk.review.length + wk.doing.length > 0 ? (
                    <View className="flex-1 gap-0.5" accessibilityLabel={`Tasks this week: ${wk.done.length} done · ${wk.review.length} in review · ${wk.doing.length} in progress`}>
                      <Text variant="label" className="text-[12px]">Tasks this week</Text>
                      <Text variant="body" className="text-[13px] text-ink">{wk.done.length} done · {wk.review.length} in review · {wk.doing.length} in progress</Text>
                    </View>
                  ) : null}
                  {(m.acknowledgedCount ?? 0) + (m.pendingCount ?? 0) + (m.disputedCount ?? 0) > 0 ? (
                    <View className="flex-1 gap-0.5">
                      <Text variant="label" className="text-[12px]">Contributions</Text>
                      <Text variant="body" className="text-[13px] text-ink">{m.acknowledgedCount ?? 0} acknowledged · {m.pendingCount ?? 0} pending{m.disputedCount ? ` · ${m.disputedCount} not accepted` : ''}</Text>
                    </View>
                  ) : null}
                </View>
              ) : null}
              {started && gh.data?.get(m.userId)?.login ? (() => {
                const g = gh.data!.get(m.userId)!;
                return (
                  <View className="ml-[52px] gap-0.5" accessibilityLabel={`GitHub @${g.login}: ${g.verifiedContributions} verified contributions, ${g.prsMerged} pull requests merged, ${g.commits} commits`}>
                    <Text variant="label" className="text-[12px]">GitHub · @{g.login}</Text>
                    <Text variant="body" className="text-[13px] text-ink">{g.verifiedContributions} verified · {g.prsMerged} PRs merged · {g.commits >= 100 ? '100+' : g.commits} commits</Text>
                  </View>
                );
              })() : null}
              {started && m.health !== 'active' ? <Text variant="body" className="ml-[52px] text-[13px]" style={{ color: h.color }}>{h.hint}</Text> : null}
              {started && (isOwner || m.userId === meId || m.canReview) && (m.checkinCount ?? 1) > 0 ? (
                <View className="ml-[52px] flex-row flex-wrap items-center gap-3">
                  <PressableScale onPress={() => setHistory({ userId: m.userId, name: m.userId === meId ? 'Your' : `${name.split(' ')[0]}’s`, canReview: !!m.canReview })} hitSlop={8} haptic={false} accessibilityLabel={`Review ${name} check-ins`}>
                    <View className="flex-row items-center gap-1"><History size={14} color={colors.ink} /><Text variant="strong" className="text-[13px] text-ink">{m.userId === meId ? 'My check-ins' : 'Review history'}</Text></View></PressableScale>
                  {m.canReview && m.lastReviewStatus === 'pending' && m.userId !== meId ? <Button label="Review contribution" size="sm" variant="secondary" onPress={() => setHistory({ userId: m.userId, name: `${name.split(' ')[0]}’s`, canReview: true })} /> : null}
                </View>
              ) : null}
              {isOwner && m.health === 'flagged' && !m.isOwner ? (
                <View className="ml-[52px] flex-row flex-wrap gap-2">
                  <Button label={busy === m.userId ? 'Working…' : 'Reinstate'} size="sm" variant="secondary" disabled={busy !== null} icon={<UserCheck size={14} color={colors.ink} />} onPress={() => reinstate(m, name.split(' ')[0])} />
                  <Button label="Re-open role" size="sm" variant="danger" disabled={busy !== null} icon={<RotateCcw size={14} color={colors.danger} />} onPress={() => reopen(m, name.split(' ')[0])} />
                </View>
              ) : null}
            </View>
          );
        })}
      </View>
      {history ? <CheckinHistorySheet projectId={projectId} userId={history.userId} name={history.name} visible onClose={() => setHistory(null)} review={{ meId, ownerId, canReview: history.canReview, users }} /> : null}
    </View>
  );
}
