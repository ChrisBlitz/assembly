import { router } from 'expo-router';
import { Image } from 'expo-image';
import { CircleDashed, ExternalLink, GitBranch, Rocket, ShieldCheck } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Alert } from '@/lib/alert';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { CoverArt } from '@/components/ui/CoverArt';
import { Field } from '@/components/ui/Field';
import { Sheet } from '@/components/ui/Sheet';
import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import { friendlyMessage } from '@/lib/errors';
import { lastPushLabel, useRepoMeta } from '@/lib/githubRepo';
import { timeAgo } from '@/lib/format';
import { success, warn } from '@/lib/haptics';
import { actions, useStore } from '@/lib/store';
import { toast } from '@/lib/toast';
import { creditFor, useTrust, type CreditLevel } from '@/lib/trust';
import type { Contribution } from '@/types';
import { colors } from '@/theme';
import { openUrl } from '@/lib/links';

const month = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: 'short', year: 'numeric' });

/** One quiet line of real repository facts on a shipped card. */
function RepoLine({ url }: { url: string }) {
  const q = useRepoMeta(url);
  if (!q.data) return null;
  const when = lastPushLabel(q.data.pushedAt);
  return <Text variant="caption" className="text-[12.5px]">Repository · {[q.data.language, when ? `updated ${when}` : null].filter(Boolean).join(' · ')}</Text>;
}

const CREDIT_COLOR: Record<CreditLevel, string> = { founder: colors.ink, confirmed: colors.live, evidenced: colors.live, listed: colors.faint };

function SummarySheet({ projectId, initial, visible, onClose }: { projectId: string; initial: string; visible: boolean; onClose: () => void }) {
  const [text, setText] = useState(initial);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (visible) setText(initial); }, [visible, initial]);
  const save = async () => {
    setBusy(true);
    try { await actions.setContributionSummary(projectId, text); success(); onClose(); }
    catch (e) { warn(); Alert.alert('Couldn’t save', friendlyMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Sheet visible={visible} onClose={onClose} title="What did you do?">
      <View className="gap-4">
        <Field label="In your own words" help="What you did yourself on this project." multiline value={text} onChangeText={setText} maxLength={280} counter={280} />
        <Text variant="caption">This is shown as written by you. The numbers beside it come from real activity and can’t be edited.</Text>
        <Button label={busy ? 'Saving…' : 'Save'} full disabled={busy} onPress={save} />
      </View>
    </Sheet>
  );
}

/**
 * Who worked on what, for how long, with what outcome. The numbers are written by the system;
 * the badge says how much to trust the contribution; the summary is the person’s own words.
 * `filter` lets a profile show shipped work on its own, prominently.
 */
export function ContributionsList({ userId, filter = 'all', limit, showcase = false }: { userId: string; filter?: 'all' | 'shipped' | 'other'; limit?: number; showcase?: boolean }) {
  const { contributions, confirmations, vouches } = useTrust();
  const projects = useStore((s) => s.projects);
  const users = useStore((s) => s.users);
  const me = useStore((s) => s.me);
  const [editing, setEditing] = useState<Contribution | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const rows = contributions.filter((c) => c.userId === userId).map((c) => {
    const project = projects.find((p) => p.id === c.projectId);
    return { c, project, credit: creditFor(c, confirmations, project?.ownerId) };
  }).filter((r) => filter === 'all' ? true : filter === 'shipped' ? r.c.shipped && r.credit.counts : !(r.c.shipped && r.credit.counts))
    .sort((a, b) => Number(b.c.shipped) - Number(a.c.shipped) || b.c.joinedAt.localeCompare(a.c.joinedAt));
  const shown = limit ? rows.slice(0, limit) : rows;
  if (!shown.length) return null;

  const confirm = async (id: string) => {
    setBusy(id);
    try { await actions.confirmContribution(id); success(); toast.show({ title: 'Contribution confirmed', message: 'Thanks — this adds to their record.' }); }
    catch (e) { warn(); Alert.alert('Couldn’t confirm', friendlyMessage(e)); } finally { setBusy(null); }
  };

  return (
    <View className="gap-3">
      {shown.map(({ c, project, credit }) => {
        const mine = c.userId === me.id;
        const myTeam = !!project && (project.ownerId === me.id || project.team.some((t) => t.userId === me.id));
        const alreadyConfirmed = confirmations.some((x) => x.contributionId === c.id && x.confirmerId === me.id);
        const canConfirm = !mine && myTeam && !alreadyConfirmed && credit.evidence > 0 && credit.level !== 'founder';
        const praise = vouches.filter((v) => v.voucheeId === userId && v.projectId === c.projectId).slice(0, 2);
        const color = CREDIT_COLOR[credit.level];
        return (
          <View key={c.id} className={`overflow-hidden rounded-[16px] border bg-surface p-5 ${showcase && c.shipped ? 'border-live/25' : 'border-line'}`}>
            {showcase && c.shipped && project ? (
              <View className="-mx-5 -mt-5 mb-4"><CoverArt category={project.category} name={project.name} uri={project.coverUrl} height={130} radius={0} /></View>
            ) : null}
            <PressableScale disabled={!c.projectId} onPress={() => router.push(c.shipped ? `/showcase/${c.projectId}` : `/project/${c.projectId}`)} to={0.99}>
              <View className="flex-row items-start justify-between gap-3">
                <View className="flex-1">
                  <Text variant="heading" className="text-[18px]" numberOfLines={1}>{c.projectName}</Text>
                  <Text variant="meta" className="mt-0.5">{c.roleTitle} · {month(c.joinedAt)} – {c.leftAt ? month(c.leftAt) : 'now'}</Text>
                </View>
                {c.shipped ? (
                  <View className="flex-row items-center gap-1.5 rounded-full bg-live/15 px-2.5 py-1"><Rocket size={12} color={colors.live} /><Text variant="meta" className="text-[12px] font-semibold text-live">Shipped</Text></View>
                ) : null}
              </View>
            </PressableScale>

            {showcase && c.shipped && project ? (
              <View className="mt-3 gap-3">
                <Text variant="soft" className="text-[14.5px] leading-[21px]" numberOfLines={3}>{project.shippedNote || project.tagline}</Text>
                {project.techStack.length > 0 ? <View className="flex-row flex-wrap gap-1.5">{project.techStack.slice(0, 6).map((t) => <Chip key={t} size="sm" label={t} />)}</View> : null}
                {project.githubUrl ? <RepoLine url={project.githubUrl} /> : null}
                {(project.githubUrl || project.demoUrl) ? (
                  <View className="flex-row gap-2.5">
                    {project.githubUrl ? <PressableScale onPress={() => openUrl(project.githubUrl!)} hitSlop={6}><View className="flex-row items-center gap-1.5 rounded-xl border border-line bg-raised px-3 py-2"><GitBranch size={14} color={colors.mute} /><Text variant="strong" className="text-[13px]">Repository</Text></View></PressableScale> : null}
                    {project.demoUrl ? <PressableScale onPress={() => openUrl(project.demoUrl!)} hitSlop={6}><View className="flex-row items-center gap-1.5 rounded-xl border border-line bg-raised px-3 py-2"><ExternalLink size={14} color={colors.ink} /><Text variant="strong" className="text-[13px] text-ink">Live demo</Text></View></PressableScale> : null}
                  </View>
                ) : null}
                {project.screenshots.length > 0 ? (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20 }} contentContainerStyle={{ paddingHorizontal: 20, gap: 10 }}>
                    {project.screenshots.map((u) => <Image key={u} source={{ uri: u }} style={{ width: 96, height: 170, borderRadius: 12, backgroundColor: colors.raised }} contentFit="cover" />)}
                  </ScrollView>
                ) : null}
              </View>
            ) : null}

            <View className="mt-3 flex-row items-center gap-2">
              {credit.counts ? <ShieldCheck size={16} color={color} /> : <CircleDashed size={16} color={color} />}
              <Text variant="strong" style={{ color }} className="text-[13px]">{credit.label}</Text>
              <Text variant="caption" className="flex-1 text-[12.5px]" numberOfLines={1}>· {credit.hint}</Text>
            </View>

            {c.summary ? (
              <View className="mt-3 rounded-2xl bg-bg/60 p-3.5">
                <Text variant="caption" className="text-[12px] uppercase tracking-wide">In their words</Text>
                <Text variant="soft" className="mt-1 text-[14.5px] leading-[21px]">{c.summary}</Text>
              </View>
            ) : null}

            <View className="mt-3 flex-row flex-wrap gap-1.5">
              <Chip size="sm" label={`${c.updatesCount} dev-log ${c.updatesCount === 1 ? 'entry' : 'entries'}`} />
              {c.checkinsCount > 0 ? <Chip size="sm" label={`${c.checkinsCount} check-in${c.checkinsCount === 1 ? '' : 's'}`} /> : null}
              {c.tasksDone > 0 ? <Chip size="sm" label={`${c.tasksDone} task${c.tasksDone === 1 ? '' : 's'} finished`} /> : null}
              {c.sprintsCompleted > 0 ? <Chip size="sm" label={`${c.sprintsCompleted} sprint${c.sprintsCompleted === 1 ? '' : 's'} with the team`} /> : null}
              {c.endedReason ? <Chip size="sm" label={c.endedReason === 'left' ? 'Left the project' : 'Role ended'} /> : !c.shipped ? <Chip size="sm" label="Active" active tone="accent" /> : null}
            </View>

            {praise.map((v) => {
              const from = users.find((u) => u.id === v.voucherId);
              return (
                <View key={v.id} className="mt-3 border-t border-line pt-3">
                  <Text variant="caption" className="text-[12px]">Vouched by {from?.name ?? 'a teammate'}{v.skills.length ? ` · ${v.skills.join(', ')}` : ''}</Text>
                  {v.comment ? <Text variant="soft" className="mt-1 text-[14px] leading-[20px]">“{v.comment}”</Text> : null}
                </View>
              );
            })}

            {mine && c.projectId ? (
              <View className="mt-3"><Button label={c.summary ? 'Edit what you did' : 'Describe what you did'} variant="secondary" size="sm" onPress={() => setEditing(c)} /></View>
            ) : canConfirm ? (
              <View className="mt-3"><Button label={busy === c.id ? 'Confirming…' : 'Confirm their work'} variant="secondary" size="sm" disabled={busy === c.id} onPress={() => confirm(c.id)} /></View>
            ) : alreadyConfirmed ? (
              <Text variant="caption" className="mt-3 text-[12.5px] font-semibold text-live">You confirmed this</Text>
            ) : null}
          </View>
        );
      })}
      <Text variant="caption" className="px-1">Numbers are recorded from real team activity. Only teammates and the lead can confirm work — never the person themselves.</Text>
      {editing?.projectId ? <SummarySheet projectId={editing.projectId} initial={editing.summary} visible onClose={() => setEditing(null)} /> : null}
    </View>
  );
}

/** Peer vouches, newest first. */
export function VouchesList({ userId }: { userId: string }) {
  const { vouches } = useTrust();
  const users = useStore((s) => s.users);
  const mine = vouches.filter((v) => v.voucheeId === userId);
  if (!mine.length) return null;
  return (
    <View className="gap-3">
      {mine.map((v) => {
        const from = users.find((u) => u.id === v.voucherId);
        return (
          <View key={v.id} className="rounded-[16px] border border-line bg-surface p-5">
            <View className="flex-row items-center gap-3">
              {from ? <Avatar user={from} size={36} /> : null}
              <View className="flex-1">
                <Text variant="strong" numberOfLines={1}>{from?.name ?? 'A teammate'}</Text>
                <Text variant="caption" className="mt-0.5" numberOfLines={1}>On {v.projectName} · {timeAgo(v.createdAt)}</Text>
              </View>
              <ShieldCheck size={18} color={colors.live} />
            </View>
            {v.skills.length > 0 && <View className="mt-3 flex-row flex-wrap gap-1.5">{v.skills.map((s) => <Chip key={s} size="sm" label={s} active tone="accent" />)}</View>}
            {v.comment ? <Text variant="soft" className="mt-3 text-[14.5px] leading-[21px]">“{v.comment}”</Text> : null}
          </View>
        );
      })}
    </View>
  );
}

export function useVouchCount(userId: string) {
  const { vouches } = useTrust();
  return vouches.filter((v) => v.voucheeId === userId).length;
}
