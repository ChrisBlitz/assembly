import { router } from 'expo-router';
import { Check, Clock, Globe, MapPin, Pencil, Share2, ShieldCheck } from 'lucide-react-native';
import { useMemo, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Avatar } from '@/components/ui/Avatar';
import { Btn, Card, Chip, Meta, Tx, Up } from '@/components/web/ui';
import { auth } from '@/lib/auth';
import { badgesOf, useBadges } from '@/lib/badges';
import { flag, localTime } from '@/lib/geo';
import { githubUsername } from '@/lib/github';
import { useGithubCapability } from '@/lib/authProviders';
import { useGithubAccount } from '@/lib/githubAuth';
import { updateStreak } from '@/lib/discovery';
import { useStore } from '@/lib/store';
import { creditFor, useTrust } from '@/lib/trust';
import { evidenceLabel, useMyPeerFeedback, useSkillEvidence } from '@/lib/notes';
import { colors } from '@/theme';
import { WEB_EXTRA } from '@/theme/webTokens';

import { pick } from '@/theme/scheme';
const short = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const TABS = ['Overview', 'Contributions', 'Projects', 'GitHub'] as const;

/** Profile and portfolio, web design (Concept C). Everything is read from the real profile, contributions, badges and projects. */
export function ProfileWeb({ onShare, onEdit, githubSlot }: { onShare: () => void; onEdit: () => void; githubSlot: ReactNode }) {
  const me = useStore((s) => s.me);
  const projects = useStore((s) => s.projects);
  const { contributions, confirmations, vouches } = useTrust();
  const { badges } = useBadges();
  const gh = useGithubAccount(me.id);
  const evidence = useSkillEvidence(me.id);
  const peer = useMyPeerFeedback();
  const githubConnect = useGithubCapability('connect');
  const [tab, setTab] = useState<(typeof TABS)[number]>('Overview');
  const ghUser = githubUsername(me.github);
  const [now] = useState(() => Date.now());

  const mineProjects = useMemo(() => projects.filter((p) => p.ownerId === me.id || p.team.some((t) => t.userId === me.id)).sort((a, b) => Number(!!b.shippedAt) - Number(!!a.shippedAt) || (b.shippedAt ?? b.lastActivityAt).localeCompare(a.shippedAt ?? a.lastActivityAt)), [projects, me.id]); // shipped work first: it is the centerpiece
  const credited = useMemo(() => contributions.filter((c) => c.userId === me.id).map((c) => ({ c, credit: creditFor(c, confirmations, projects.find((p) => p.id === c.projectId)?.ownerId) })).filter((x) => x.credit.counts), [contributions, confirmations, projects, me.id]);
  const myBadges = badgesOf(me.id, badges);
  const verified = myBadges.length > 0;
  const shipped = credited.filter((x) => x.c.shipped).length;
  const dates = useMemo(() => projects.flatMap((p) => p.updates.filter((u) => u.authorId === me.id).map((u) => u.createdAt)), [projects, me.id]);
  const streak = updateStreak(dates);
  const myVouches = vouches.filter((v) => v.voucheeId === me.id).length;
  const first = myBadges[0];
  const daysOnTeam = first ? Math.max(0, Math.floor((now - new Date((contributions.find((c) => c.projectId === first.projectId && c.userId === me.id)?.joinedAt) ?? first.awardedAt).getTime()) / 86_400_000)) : 0;

  const contributionRows = (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <View style={{ gap: 2 }}><Tx s={18} w={600} lh={1.35}>Verified contributions</Tx><Tx s={13} tone="ink3">Work a teammate acknowledged. Each links to evidence.</Tx></View>
        {credited.length > 4 && tab === 'Overview' ? <Pressable onPress={() => setTab('Contributions')}><Tx s={13} tone="ink3">See all {credited.length}</Tx></Pressable> : null}
      </View>
      {credited.length === 0 ? <Card pad={16}><Tx s={13} tone="ink3">Your acknowledged work shows up here. It’s recorded from real team activity and nobody can edit it.</Tx></Card> : (
        <Card style={{ overflow: 'hidden' }}>
          {(tab === 'Overview' ? credited.slice(0, 4) : credited).map(({ c, credit }, i, arr) => (
            <Pressable key={c.id} onPress={() => c.projectId && router.push(`/project/${c.projectId}`)} style={(s) => ({ flexDirection: 'row', gap: 12, padding: 16, borderBottomWidth: i < arr.length - 1 ? 1 : 0, borderBottomColor: colors.line, backgroundColor: (s as { hovered?: boolean }).hovered ? pick('#FCFBF8', '#232220') : 'transparent' })}>
              <View style={{ width: 32, height: 32, borderRadius: 8, backgroundColor: WEB_EXTRA.sunken, alignItems: 'center', justifyContent: 'center' }}><ShieldCheck size={16} color={colors.mute} /></View>
              <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}><Tx s={14} w={500}>{c.summary || c.roleTitle}</Tx><Tx s={13} tone="ink3">{c.projectName} · {c.roleTitle}</Tx></View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Check size={13} color={colors.mute} /><Tx s={13} tone="ink2">{credit.hint}</Tx></View>
              </View>
              <Meta>{short(c.leftAt ?? c.joinedAt)}</Meta>
            </Pressable>
          ))}
        </Card>
      )}
    </View>
  );

  const projectCards = (
    <View style={{ gap: 12 }}>
      <View style={{ gap: 2 }}><Tx s={18} w={600} lh={1.35}>Shipped and past projects</Tx><Tx s={13} tone="ink3">Shipped work first. Projects on Assembly are recorded by the platform; past projects you add yourself are labelled self-reported.</Tx></View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        {mineProjects.map((p) => (
          <Pressable key={p.id} onPress={() => router.push(`/project/${p.id}`)} accessibilityRole="link" accessibilityLabel={p.name} style={{ flexBasis: 220, flexGrow: 1, minWidth: 200 }}>
            <Card hv pad={16} gap={10} style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}><Tx serif s={22} numberOfLines={1} style={{ flex: 1 }}>{p.name}</Tx><Chip tone={p.shippedAt ? 'shp' : p.stage === 'idea' ? 'idea' : 'bld'} dot>{p.shippedAt ? 'Shipped' : p.stage === 'idea' ? 'Idea' : 'Building'}</Chip></View>
              <Tx s={13} tone="ink3" lh={1.5} numberOfLines={3}>{p.tagline}</Tx>
              {(() => { const c = contributions.find((x) => x.userId === me.id && x.projectId === p.id); return c ? <Tx s={12.5} tone="ink2">{c.roleTitle} · {short(c.joinedAt)} to {c.leftAt ? short(c.leftAt) : p.shippedAt ? short(p.shippedAt) : 'now'}</Tx> : null; })()}
              <Meta>{p.shippedAt ? `Shipped ${new Date(p.shippedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })} · team of ${p.team.length}` : `Joined ${short(p.team.find((t) => t.userId === me.id)?.joinedAt ?? p.createdAt)}`}</Meta>
            </Card>
          </Pressable>
        ))}
        {(me.pastProjects ?? []).map((pp) => (
          <View key={pp.id} style={{ flexBasis: 220, flexGrow: 1, minWidth: 200 }}>
            <Card pad={16} gap={10} style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}><Tx serif s={22} numberOfLines={1} style={{ flex: 1 }}>{pp.name}</Tx><Chip tone="idea">Self-reported</Chip></View>
              <Tx s={13} tone="ink3" lh={1.5} numberOfLines={3}>{pp.summary}</Tx>
              <Meta>{pp.year}{pp.role ? ` · ${pp.role}` : ''}</Meta>
            </Card>
          </View>
        ))}
        {mineProjects.length === 0 && !(me.pastProjects ?? []).length ? <Tx s={13} tone="ink3">Ship something to feature it here. Shipped projects with recorded work become your portfolio, verified and not self-reported.</Tx> : null}
      </View>
    </View>
  );

  return (
    <ScrollView showsVerticalScrollIndicator={false} style={{ flex: 1 }}>
      <View style={{ backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.line }}>
        <View style={{ paddingTop: 36, paddingHorizontal: 40, maxWidth: 1240, gap: 22 }}>
          <View style={{ flexDirection: 'row', gap: 24, alignItems: 'flex-start' }}>
            <View style={{ width: 88, height: 88, borderRadius: 44, backgroundColor: pick('#E8E3D6', '#2A2926'), alignItems: 'center', justifyContent: 'center' }}>
              {me.avatarUrl ? <Avatar user={me} size={88} /> : <Tx s={28} w={500} style={{ color: pick('#3D392F', '#EFEDE8') }}>{me.name.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase()}</Tx>}
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                <Tx serif s={36} lh={1.1}>{me.name}</Tx>
                {verified ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 24, paddingLeft: 7, paddingRight: 9, borderRadius: 12, backgroundColor: colors.ink }}><ShieldCheck size={13} color={colors.onInk} /><Tx s={12} w={500} tone="white" lh={1}>Verified Builder</Tx></View> : null}
              </View>
              {me.headline ? <Tx s={18} tone="ink2" lh={1.4}>{me.headline}</Tx> : null}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 20, alignItems: 'center' }}>
                {me.country ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><MapPin size={13} color={colors.faint} /><Tx s={13} tone="ink3">{flag(me.country)} {me.country}{me.timezone ? ` · ${localTime(me.timezone)}` : ''}</Tx></View> : null}
                {me.languages.length ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Globe size={13} color={colors.faint} /><Tx s={13} tone="ink3">{me.languages.join(', ')}</Tx></View> : null}
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Clock size={13} color={colors.faint} /><Tx s={13} tone="ink3">{me.weeklyHours} h/week available · {me.experience === 'Any' ? 'any level' : me.experience.toLowerCase()}</Tx></View>
                {ghUser ? <Tx s={13} tone="ink3">github.com/{ghUser}</Tx> : null}
              </View>
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Btn icon={<Share2 size={14} color={colors.ink} />} onPress={onShare}>Share portfolio</Btn>
              <Btn icon={<Pencil size={13} color={colors.ink} />} onPress={onEdit}>Edit</Btn>
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: 28 }}>
            {TABS.filter((t) => t !== 'GitHub' || ghUser).map((t) => (
              <Pressable key={t} onPress={() => setTab(t)} accessibilityRole="link" style={{ height: 36, paddingHorizontal: 4, justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: tab === t ? colors.ink : 'transparent', marginBottom: -1 }}>
                <Tx s={13.5} w={tab === t ? 500 : 400} tone={tab === t ? 'ink' : 'ink3'}>{t}</Tx>
              </Pressable>
            ))}
          </View>
        </View>
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 32, paddingTop: 32, paddingHorizontal: 40, paddingBottom: 56, maxWidth: 1240 }}>
        <View style={{ flex: 1, minWidth: 0, gap: 32 }}>
          {tab === 'Overview' ? (
            <>
              {me.bio ? <View style={{ gap: 12 }}><Tx s={18} w={600} lh={1.35}>About</Tx><Tx s={15} tone="ink2" lh={1.5} style={{ maxWidth: 680 }}>{me.bio}</Tx></View> : null}
              {projectCards}
              {contributionRows}
            </>
          ) : tab === 'Contributions' ? contributionRows : tab === 'Projects' ? projectCards : <View style={{ gap: 12 }}><Tx s={18} w={600} lh={1.35}>GitHub</Tx>{githubSlot}</View>}
        </View>

        <View style={{ width: 340, gap: 16 }}>
          {verified ? (
            <Card pad={20} gap={12}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><ShieldCheck size={16} color={colors.ink} /><Tx s={15} w={600}>Verified Builder</Tx></View>
              <Tx s={13} tone="ink2" lh={1.5}>Earned after seven days on a team and one contribution acknowledged by another teammate.</Tx>
              <View style={{ gap: 8 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Check size={13} color={colors.mute} /><Tx s={13}>On {first?.projectName ?? 'a team'} for {daysOnTeam} days</Tx></View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Check size={13} color={colors.mute} /><Tx s={13}>{credited.length} {credited.length === 1 ? 'contribution' : 'contributions'} credited</Tx></View>
              </View>
            </Card>
          ) : null}
          <Card pad={20} gap={14}>
            <Up>Track record</Up>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 16 }}>
              {[['Projects joined', mineProjects.length], ['Shipped', shipped], ['Vouches', myVouches], ['Week streak', streak]].map(([l, v]) => (
                <View key={l as string} style={{ width: '50%', gap: 4 }}><Tx mono s={22} w={500} lh={1.15}>{v}</Tx><Tx s={13} tone="ink3">{l}</Tx></View>
              ))}
            </View>
            <Tx s={12} tone="ink3" lh={1.4}>Recorded from real activity. Nobody can edit it.</Tx>
          </Card>
          {ghUser ? (
            <Card pad={20} gap={10}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}><Up>GitHub</Up>{gh.data ? <Chip tone="shp">Linked</Chip> : githubConnect ? <Chip tone="setup">Not verified</Chip> : null}</View>
              <Tx s={14} w={500}>@{ghUser}</Tx>
              <Pressable onPress={() => setTab('GitHub')}><Tx s={13} tone="ink2" style={{ textDecorationLine: 'underline' }}>See activity</Tx></Pressable>
            </Card>
          ) : null}
          <Card pad={20} gap={16}>
            {me.skills.length ? <View style={{ gap: 10 }}><Up>Skills</Up><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{me.skills.map((s) => <Chip key={s}>{s}</Chip>)}</View></View>
              : <Pressable onPress={onEdit}><Tx s={14} w={500}>Add your skills</Tx><Tx s={12.5} tone="ink3">They help teams find you.</Tx></Pressable>}
            {(evidence.data ?? []).length ? <View style={{ gap: 10 }}><Up>Skills you have used on Assembly</Up><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{evidence.data!.slice(0, 8).map((e) => <Chip key={e.skill} tone="flat">{evidenceLabel(e)}</Chip>)}</View></View> : null}
            {me.interests.length ? <View style={{ gap: 10 }}><Up>Interests</Up><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{me.interests.map((s) => <Chip key={s} tone="flat">{s}</Chip>)}</View></View> : null}
          </Card>
          {(peer.data ?? []).length ? (
            <Card pad={20} gap={10}><Up>Feedback from teammates</Up><Tx s={12.5} tone="ink3">Private to you. It does not say who wrote it.</Tx>
              {peer.data!.slice(0, 5).map((f, i) => <View key={`${f.projectId}-${i}`} style={{ gap: 2 }}><Tx s={13.5}>{f.strengths}</Tx>{f.suggestion ? <Tx s={13} tone="ink2">To improve: {f.suggestion}</Tx> : null}<Tx s={12} tone="ink3">{f.projectName}</Tx></View>)}
            </Card>
          ) : null}
          {me.university || me.degree ? <Card pad={20} gap={6}><Up>Education</Up><Tx s={15} w={500}>{me.university || me.degree}</Tx>{me.university && me.degree ? <Tx s={13} tone="ink3">{me.degree}</Tx> : null}</Card> : null}
          <Card style={{ overflow: 'hidden' }}>
            {[['My progress', () => router.push('/progress')], ['Saved and recently viewed', () => router.push('/library')], ['Demo Day', () => router.push('/shipped')], ['Notifications', () => router.push('/notifications')], ['Settings', () => router.push('/edit-profile')]].map(([label, go], i) => (
              <Pressable key={label as string} onPress={go as () => void} accessibilityRole="link" style={(st) => ({ height: 44, paddingHorizontal: 16, justifyContent: 'center', borderTopWidth: i ? 1 : 0, borderTopColor: colors.line, backgroundColor: (st as { hovered?: boolean }).hovered ? pick('#FCFBF8', '#232220') : 'transparent' })}><Tx s={13.5}>{label as string}</Tx></Pressable>
            ))}
            <Pressable onPress={() => auth.signOut()} accessibilityRole="button" style={(st) => ({ height: 44, paddingHorizontal: 16, justifyContent: 'center', borderTopWidth: 1, borderTopColor: colors.line, backgroundColor: (st as { hovered?: boolean }).hovered ? pick('#FCFBF8', '#232220') : 'transparent' })}><Tx s={13.5} tone="red">Log out</Tx></Pressable>
          </Card>
        </View>
      </View>
    </ScrollView>
  );
}
