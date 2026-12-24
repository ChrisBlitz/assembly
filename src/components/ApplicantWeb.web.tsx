import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { ApplicantPipeline } from '@/components/ApplicantPipeline';
import { ContributionsList } from '@/components/Contributions';
import { GithubWork } from '@/components/GithubWork';
import { PastProjectCard } from '@/components/PastProjectCard';
import { ProofOfWorkCard } from '@/components/ProofOfWorkCard';
import { Avatar } from '@/components/ui/Avatar';
import { Bar, Btn, Card, Chip, Meta, Tx, Up } from '@/components/web/ui';
import { acceptApplication, declineApplication } from '@/lib/decide';
import { timeAgo } from '@/lib/format';
import { githubUsername } from '@/lib/github';
import { usePage, usePageTitle } from '@/lib/layout';
import { useTopBarActions } from '@/lib/topBar';
import { hoursFit } from '@/lib/applyHelp';
import { skillMatch } from '@/lib/match';
import { answerLabel, hoursToAnswer } from '@/lib/pipeline';
import { compatibility } from '@/lib/teamCompat';
import { useStore } from '@/lib/store';
import { badgesOf, useBadges } from '@/lib/badges';
import { ShieldCheck } from 'lucide-react-native';
import { ShortlistSheet } from '@/components/ShortlistSheet';
import { evidenceLabel, useSkillEvidence } from '@/lib/notes';
import { colors } from '@/theme';
import { WEB_EXTRA } from '@/theme/webTokens';
import type { Application } from '@/types';

type Tab = 'pending' | 'accepted' | 'declined';
const TABS: { key: Tab; label: string }[] = [{ key: 'pending', label: 'Pending' }, { key: 'accepted', label: 'Accepted' }, { key: 'declined', label: 'Rejected' }];
const tabOf = (a: Application): Tab => (a.status === 'accepted' ? 'accepted' : a.status === 'pending' ? 'pending' : 'declined');
const left = (a: Application) => { const h = hoursToAnswer(a); return h === null ? null : h >= 1 ? `${Math.floor(h)}h left` : 'under 1h'; };

/** Review one application the way the design lays it out: the list of applicants on the left, the person and their case on the right. */
export function ApplicantWeb({ id }: { id: string }) {
  const head = usePage('detail', false);
  usePageTitle('Application');
  const me = useStore((s) => s.me);
  const apps = useStore((s) => s.applications);
  const projects = useStore((s) => s.projects);
  const users = useStore((s) => s.users);
  const app = apps.find((a) => a.id === id);
  const applicant = users.find((u) => u.id === app?.applicantId);
  const project = projects.find((p) => p.id === app?.projectId);
  const [tab, setTab] = useState<Tab | null>(null);
  const owner = project?.ownerId === me.id;
  useTopBarActions(owner ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Avatar user={me} size={20} /><Tx s={13} tone="ink2">Reviewing as founder</Tx></View> : null);
  const members = useMemo(() => (project ? users.filter((u) => project.team.some((t) => t.userId === u.id) || u.id === project.ownerId) : []), [users, project]);

  const { badges } = useBadges();
  if (!app || !applicant || !project) return null;
  const verifiedBuilder = applicant.passportVisible !== false && badgesOf(applicant.id, badges).length > 0;
  const mine = project.ownerId === me.id;
  const role = project.roles.find((r) => r.id === app.roleId);
  const active = tab ?? tabOf(app);
  const list = apps.filter((a) => a.projectId === project.id).filter((a) => tabOf(a) === active).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const count = (t: Tab) => apps.filter((a) => a.projectId === project.id && tabOf(a) === t).length;
  const asked = role?.hoursPerWeek ?? project.weeklyHours;
  const offered = app.stakeAgreedHours ?? applicant.weeklyHours;
  const hours = hoursFit(app.stakeAgreedHours, asked);
  const match = skillMatch(applicant, role, project);
  const compat = compatibility(applicant, project, members.filter((m) => m.id !== applicant.id));
  const pct = (n: number) => Math.round(Math.max(0, Math.min(1, n)) * 100);
  const have = new Set(applicant.skills.map((s) => s.toLowerCase()));
  const wanted = role?.skills.length ? role.skills : project.techStack;
  const rows: [string, number, string][] = [
    ['Role skills', pct(match?.ratio ?? 0), match ? `${match.matched.length}/${match.total}` : '—'],
    ['Weekly hours', pct(asked ? offered / asked : 1), `${offered} h`],
    ['Shared working day', pct(compat.overlap === null ? 0.5 : compat.overlap / 4), compat.overlap === null ? 'n/a' : `${compat.overlap} h`],
    ['Interest in this kind of project', applicant.interests.some((i) => i.toLowerCase() === project.category.toLowerCase()) ? 100 : 0, applicant.interests.some((i) => i.toLowerCase() === project.category.toLowerCase()) ? 'Yes' : 'No'],
  ];
  const ctx = { applicationId: app.id, applicantName: applicant.name, projectId: project.id, projectName: project.name, roleTitle: role?.title ?? 'the role' };
  const next = (list.find((a) => a.id !== app.id) ?? apps.filter((a) => a.projectId === project.id && a.status === 'pending' && a.id !== app.id)[0])?.id;
  const advance = () => (next ? router.replace(`/applicant/${next}`) : router.back());
  const ghUser = githubUsername(applicant.github);
  const status = answerLabel(app);
  const [saveOpen, setSaveOpen] = useState(false);
  const evidence = useSkillEvidence(applicant.id);

  return (
    <View style={{ flex: 1, flexDirection: 'row', backgroundColor: colors.bg }}>
      <View style={{ width: 320, borderRightWidth: 1, borderRightColor: colors.line }}>
        <View style={{ padding: 16, paddingBottom: 0, gap: 3 }}>
          <Tx s={17} w={600}>Applications</Tx>
          <Tx s={13} tone="ink2">{project.name}{role ? ` · ${role.title}` : ''}</Tx>
          <View style={{ flexDirection: 'row', gap: 20, marginTop: 14 }}>
            {TABS.map((t) => (
              <Pressable key={t.key} accessibilityRole="button" onPress={() => setTab(t.key)} style={{ borderBottomWidth: 2, borderBottomColor: active === t.key ? colors.ink : 'transparent', paddingBottom: 10 }}>
                <Tx s={13} w={active === t.key ? 600 : 400} tone={active === t.key ? 'ink' : 'ink3'}>{t.label} <Meta>{count(t.key)}</Meta></Tx>
              </Pressable>
            ))}
          </View>
        </View>
        <View style={{ height: 1, backgroundColor: colors.line }} />
        <ScrollView>
          {list.map((a) => {
            const u = users.find((x) => x.id === a.applicantId);
            if (!u) return null;
            const r = project.roles.find((x) => x.id === a.roleId);
            const c = compatibility(u, project, members);
            const sel = a.id === app.id;
            return (
              <Pressable key={a.id} accessibilityRole="button" accessibilityLabel={`Review ${u.name}`} onPress={() => router.replace(`/applicant/${a.id}`)} style={{ borderBottomWidth: 1, borderBottomColor: colors.line, borderLeftWidth: 2, borderLeftColor: sel ? colors.ink : 'transparent', backgroundColor: sel ? colors.surface : 'transparent' }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, paddingHorizontal: 16 }}>
                  <Avatar user={u} size={32} />
                  <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
                    <Tx s={14} w={500} numberOfLines={1}>{u.name}</Tx>
                    <Tx s={12} tone="ink3" numberOfLines={1}>{u.weeklyHours >= (r?.hoursPerWeek ?? 0) ? `Fits ${r?.hoursPerWeek ?? u.weeklyHours} h` : `Short by ${(r?.hoursPerWeek ?? 0) - u.weeklyHours} h`} · {u.skills.slice(0, 2).join(', ')}</Tx>
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 4 }}>
                    <Chip tone="or" mono>{c.score}%</Chip>
                    {a.status === 'pending' ? <Meta>{left(a) ?? timeAgo(a.createdAt)}</Meta> : null}
                  </View>
                </View>
              </Pressable>
            );
          })}
          {list.length === 0 ? <Tx s={13} tone="ink3" style={{ padding: 16 }}>Nothing here.</Tx> : null}
        </ScrollView>
        <Tx s={12} tone="ink3" style={{ padding: 16, lineHeight: 18 }}>Applications expire 48 hours after they arrive.</Tx>
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={[{ padding: 32, paddingTop: 28, paddingBottom: 60, gap: 24, maxWidth: 900 }, head]}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', flexWrap: 'wrap', gap: 16, rowGap: 14 }}>
          <Avatar user={applicant} size={56} />
          <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: 280, minWidth: 240, gap: 6 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <Tx s={30} serif style={{ fontFamily: 'Newsreader_500Medium' }}>{applicant.name}</Tx>
              {verifiedBuilder ? <View accessibilityLabel="Verified Builder" style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 24, paddingLeft: 7, paddingRight: 9, borderRadius: 12, backgroundColor: colors.ink }}><ShieldCheck size={13} color={colors.onInk} /><Tx s={12} w={500} tone="white" lh={1}>Verified Builder</Tx></View> : null}
              {ghUser ? <Chip tone="default">GitHub linked</Chip> : null}
            </View>
            <Tx s={14} tone="ink2">{[applicant.headline || `@${applicant.handle}`, applicant.skills.slice(0, 3).join(', ')].filter(Boolean).join(' · ')}{applicant.timezone ? ` · ${applicant.timezone}` : ''}</Tx>
            <Tx s={13} tone="ink3">Applied {timeAgo(app.createdAt)}{status ? <Tx s={13} tone="red"> · {status}</Tx> : null}</Tx>
          </View>
          {mine && app.status === 'pending' ? (
            <View style={{ flexDirection: 'row', gap: 8, flexShrink: 0 }}>
              <Btn onPress={() => setSaveOpen(true)}>Save builder</Btn>
              <Btn onPress={() => router.push(`/chat/${applicant.id}`)}>Message</Btn>
              <Btn danger onPress={async () => { if (await declineApplication(ctx)) advance(); }}>Reject</Btn>
              <Btn kind="primary" onPress={async () => { if (await acceptApplication(ctx)) advance(); }}>Accept</Btn>
            </View>
          ) : <View style={{ flexDirection: 'row', gap: 8, flexShrink: 0 }}><Btn onPress={() => setSaveOpen(true)}>Save builder</Btn><Btn onPress={() => router.push(`/chat/${applicant.id}`)}>Message</Btn></View>}
        </View>
        <ShortlistSheet visible={saveOpen} onClose={() => setSaveOpen(false)} builderId={applicant.id} builderName={applicant.name.split(' ')[0]} />

        {mine && app.status === 'pending' ? <ApplicantPipeline app={app} applicant={applicant} project={project} /> : null}

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
          <Card style={{ flexGrow: 1, flexBasis: 260, minWidth: 240, gap: 14 }} pad={20}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}><Tx s={14} w={600}>Availability against the seat</Tx><Chip tone={hours?.ok === false ? 'idea' : 'shp'}>{hours?.ok === false ? 'Short on hours' : 'Fits'}</Chip></View>
            <Row2 a={`Seat needs ${asked} h`} b={`${asked} h`} />
            <Row2 a={`${applicant.name.split(' ')[0]} offers`} b={`${offered} h / week`} mono />
            <Row2 a="Time zone overlap with team" b={compat.overlap === null ? 'Not known' : `${compat.overlap} h / day`} mono />
          </Card>
          <Card style={{ flexGrow: 1, flexBasis: 260, minWidth: 240, gap: 12 }} pad={20}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}><Tx s={14} w={600}>Match</Tx><Chip tone="or" mono>{compat.score}% match</Chip></View>
            {rows.map(([label, p, val]) => (
              <View key={label} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <Tx s={13} style={{ flex: 1, minWidth: 80 }}>{label}</Tx>
                <View style={{ width: 56 }}><Bar pct={p} tone="or" /></View>
                <Meta tone="ink2" style={{ width: 48, textAlign: 'right' }}>{val}</Meta>
              </View>
            ))}
          </Card>
        </View>

        <Card pad={20} style={{ gap: 14 }}>
          <Tx s={14} w={600}>Experience and track record</Tx>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
            {([[applicant.experience, 'Experience level'], [String(applicant.pastProjects?.length ?? 0), 'Previous projects'], [String(applicant.skills.length), 'Skills listed'], [applicant.githubStats ? String(applicant.githubStats.contributions) : '—', 'GitHub contributions']] as const).map(([n, l]) => (
              <View key={l} style={{ flexGrow: 1, flexBasis: 118, minWidth: 108, backgroundColor: WEB_EXTRA.sunken, borderRadius: 10, padding: 14, gap: 4 }}><Tx s={n.length > 4 ? 17 : 22} w={600}>{n}</Tx><Tx s={12} tone="ink2">{l}</Tx></View>
            ))}
          </View>
          {(evidence.data ?? []).length ? (
            <View accessibilityLabel="Skills used on Assembly projects" style={{ gap: 6 }}>
              <Tx s={13} w={600}>Skills used on Assembly projects</Tx>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{evidence.data!.slice(0, 8).map((e) => <Chip key={e.skill} tone="default">{evidenceLabel(e)}</Chip>)}</View>
              <Tx s={12} tone="ink3">Counts of projects on Assembly that used the skill. It shows where it was used, not how good they are.</Tx>
            </View>
          ) : null}
          <ProofOfWorkCard user={applicant} />
          <ContributionsList userId={applicant.id} limit={3} />
        </Card>

        <Card pad={20} style={{ gap: 10 }}>
          <Tx s={14} w={600}>Team fit</Tx>
          <Tx s={14} tone="ink2">{compat.complements.length ? `${applicant.name.split(' ')[0]} brings ${compat.complements.join(', ')}, which ${project.name} doesn’t have yet.` : compat.reasons[0] ?? 'No obvious gaps filled; the fit is in the role itself.'}</Tx>
          {wanted.length ? (
            <View accessibilityLabel="Skills compared with what the seat needs" style={{ gap: 8 }}>
              <Tx s={13} w={600}>{`${wanted.filter((s) => have.has(s.toLowerCase())).length} of ${wanted.length} ${role?.skills.length ? 'required' : 'project'} skills matched`}</Tx>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                <Tx s={12} tone="ink3" style={{ width: 62 }}>Has</Tx>
                {wanted.filter((s) => have.has(s.toLowerCase())).map((s) => <Chip key={s} tone="shp">{s}</Chip>)}
                {wanted.every((s) => !have.has(s.toLowerCase())) ? <Tx s={13} tone="ink3">None of them yet</Tx> : null}
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                <Tx s={12} tone="ink3" style={{ width: 62 }}>Missing</Tx>
                {wanted.filter((s) => !have.has(s.toLowerCase())).map((s) => <Chip key={s} tone="idea">{s}</Chip>)}
                {wanted.every((s) => have.has(s.toLowerCase())) ? <Tx s={13} tone="ink3">Nothing missing</Tx> : null}
              </View>
            </View>
          ) : null}
          {compat.caution ? <Tx s={13} tone="ink3">{compat.caution}</Tx> : null}
        </Card>

        <Card pad={20} style={{ gap: 12 }}>
          <Tx s={14} w={600}>Application</Tx>
          {app.message.trim() ? <Block label="Why join" body={app.message} /> : null}
          {app.contribution?.trim() ? <Block label="Contribution" body={app.contribution} /> : null}
          {app.week1Proposal ? <Block label="First-week plan" body={app.week1Proposal} /> : null}
          {app.highlightedSkills.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{app.highlightedSkills.map((s) => <Chip key={s} tone="or">{s}</Chip>)}</View> : null}
          {applicant.bio ? <Block label="About" body={applicant.bio} /> : null}
        </Card>

        {applicant.pastProjects?.length ? <View style={{ gap: 10 }}><Up>Previous work</Up>{applicant.pastProjects.map((pp) => <PastProjectCard key={pp.id} item={pp} />)}</View> : null}
        {ghUser ? <View style={{ gap: 10 }}><Up>GitHub</Up><GithubWork handle={applicant.github} featured={applicant.featuredRepos} /></View> : null}

        <Card pad={16} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1 }}><Tx s={13} w={500}>Application conversation</Tx><Tx s={12} tone="ink3">Talk it through before you decide.</Tx></View>
          <Btn size="sm" onPress={() => router.push(`/chat/${applicant.id}`)}>Open in Inbox</Btn>
        </Card>
      </ScrollView>
    </View>
  );
}

const Row2 = ({ a, b, mono }: { a: string; b: string; mono?: boolean }) => (
  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Tx s={13}>{a}</Tx><Tx s={13} mono={mono}>{b}</Tx></View>
);
const Block = ({ label, body }: { label: string; body: string }) => (
  <View style={{ gap: 3 }}><Up>{label}</Up><Tx s={14} lh={1.55}>{body}</Tx></View>
);
