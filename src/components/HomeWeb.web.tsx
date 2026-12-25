import { ThisWeek } from '@/components/ThisWeek';
import { HomeCheckin } from '@/components/workspace/WeeklyCheckin';
import { router } from 'expo-router';
import { Check, ChevronRight, Plus } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { SprintOverview } from '@/components/SprintOverview';
import { Avatar } from '@/components/ui/Avatar';
import { MatchRing } from '@/components/ui/MatchRing';
import { Tip } from '@/components/web/Tip';
import { Bar, Btn, Card, Chip, Meta, Tx, Up } from '@/components/web/ui';
import { roleFitsMe } from '@/components/ProjectListCard';
import type { HomeSeat } from '@/components/HomeWeb';
import { useGithubCapability } from '@/lib/authProviders';
import { useGithubAccount } from '@/lib/githubAuth';
import { ANSWER_HOURS, answerLabel, hoursToAnswer } from '@/lib/pipeline';
import { scoreProject } from '@/lib/recommend';
import { useRecSignals } from '@/lib/recSignals';
import { useStore } from '@/lib/store';
import { describeEvent, useTimeline } from '@/lib/timeline';
import { colors } from '@/theme';
import { isExpired, useMyInvitations } from '@/lib/invitations';
import { WEB_EXTRA } from '@/theme/webTokens';
import type { Project, User } from '@/types';


export const Ring40 = ({ score }: { score: number }) => <MatchRing score={score} size={40} />;

/** One open seat on Home, as a ticket: the hours it asks for lead (the stub), then the role, the project, why it fits (real match reasons), and Apply. */
function SeatTile({ seat, rank }: { seat: HomeSeat; rank: number }) {
  const me = useStore((s) => s.me);
  const users = useStore((s) => s.users);
  const applications = useStore((s) => s.applications);
  const { affinity } = useRecSignals(me.id);
  const rec = useMemo(() => scoreProject(seat.p, me, applications, { affinity }), [seat.p, me, applications, affinity]);
  const team = seat.p.team.map((t) => users.find((u) => u.id === t.userId)).filter((u): u is User => !!u).slice(0, 3);
  void rank;
  // The real state of my application to this seat: one per role, never twice.
  const mineApp = applications.find((x) => x.roleId === seat.role.id && x.applicantId === me.id && x.status !== 'expired');
  const state = mineApp ? (mineApp.status === 'accepted' ? 'Accepted' : mineApp.status === 'pending' ? 'Pending' : 'Applied') : seat.role.filled || !seat.p.recruiting ? 'Closed' : 'Apply';
  const why = rec.reasons.slice(0, 2).join('; ');
  const tip = `Match score: how well your skills, interests, hours and experience fit this role${why ? `. Here: ${why}` : ''}.`;
  const hours = seat.role.hoursPerWeek || seat.p.weeklyHours;
  const open = () => router.push(`/project/${seat.p.id}`);
  const notch = (top: boolean) => <View style={{ position: 'absolute', left: 105, [top ? 'top' : 'bottom']: -9, width: 16, height: 16, borderRadius: 8, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.line }} />;
  return (
    // The whole ticket opens the project; the project name is the keyboard stop, and Apply handles its own press.
    <Pressable focusable={false} accessible={false} onPress={open} style={{ flex: 1, minWidth: 0 }}>
      <Card hv style={{ flex: 1, minWidth: 0, flexDirection: 'row', overflow: 'hidden', cursor: 'pointer', borderRadius: 18 } as never}>
        <View style={{ width: 114, padding: 14, justifyContent: 'space-between', backgroundColor: colors.bg, borderRightWidth: 2, borderRightColor: WEB_EXTRA.borderStrong, borderStyle: 'dashed' } as never}>
          <View><Tx mono s={10.5} tone="ink3" ls={0.3}>HOURS</Tx><Tx mono s={10.5} tone="ink3" ls={0.3}>PER WEEK</Tx></View>
          <Tx serif s={String(hours).length > 1 ? 54 : 64} lh={0.95} numberOfLines={1} style={{ whiteSpace: 'nowrap' } as never}>{hours}</Tx>
        </View>
        {notch(true)}{notch(false)}
        <View style={{ flex: 1, minWidth: 0, padding: 16, gap: 10 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
            <Pressable onPress={open} accessibilityRole="link" accessibilityLabel={`${seat.p.name}, ${seat.role.title}`} style={{ flex: 1, minWidth: 0 }}>
              <Tx serif s={30} lh={1.1} numberOfLines={2}>{seat.p.name}</Tx>
            </Pressable>
            {seat.score > 0 ? (
              <Tip label={tip} side="below-end" wrap>
                <View accessibilityLabel={`${seat.score}% match. ${tip}`} style={{ alignItems: 'center', gap: 1 }}><MatchRing score={seat.score} size={50} /><Tx mono s={10} tone="ink3" lh={1.2} ls={0.8}>MATCH</Tx></View>
              </Tip>
            ) : null}
          </View>
          <Tx s={15.5} tone="ink2" lh={1.4} numberOfLines={2}>{seat.p.tagline}</Tx>
          <View style={{ marginTop: 'auto', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 }}>
              <View style={{ flexDirection: 'row' }}>{team.map((u, i) => <View key={u.id} style={{ marginLeft: i ? -6 : 0 }}><Avatar user={u} size={24} /></View>)}</View>
              <Chip tone={roleFitsMe(seat.role, me) ? 'or' : 'default'}>{seat.role.title}</Chip>
            </View>
            {state === 'Apply'
              ? <Btn size="sm" onPress={() => router.push(`/apply/${seat.p.id}?role=${seat.role.id}`)}>Apply</Btn>
              : <Btn size="sm" disabled accessibilityLabel={`${state}: ${seat.p.name}`}>{state}</Btn>}
          </View>
        </View>
      </Card>
    </Pressable>
  );
}

/** Your pending application: what, how long is left, who hasn't replied. Real expiry (the 48-hour window). */
function ApplicationCard() {
  const me = useStore((s) => s.me);
  const apps = useStore((s) => s.applications);
  const projects = useStore((s) => s.projects);
  const users = useStore((s) => s.users);
  const mine = apps.filter((a) => a.applicantId === me.id && a.status === 'pending').sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0];
  const toReview = apps.filter((a) => a.status === 'pending' && projects.some((p) => p.id === a.projectId && p.ownerId === me.id));
  if (!mine && toReview.length === 0) return null;
  if (!mine) {
    const first = toReview[0];
    const who = users.find((u) => u.id === first.applicantId);
    const proj = projects.find((p) => p.id === first.projectId);
    return (
      <Card pad={16} gap={10}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}><Up>Applications</Up><Chip tone="bld">{toReview.length} to review</Chip></View>
        <View style={{ gap: 2 }}>
          <Tx s={14} w={500}>{who?.name ?? 'Someone'} · {proj?.roles.find((r) => r.id === first.roleId)?.title ?? 'Role'}</Tx>
          <Tx s={13} tone="ink3">{answerLabel(first) ?? 'Waiting for your decision'}. {toReview.length > 1 ? `${toReview.length - 1} more waiting.` : ''}</Tx>
        </View>
        <Bar pct={100 - ((hoursToAnswer(first) ?? 0) / ANSWER_HOURS) * 100} />
        <Btn size="sm" onPress={() => router.push('/requests')}>Review applications</Btn>
      </Card>
    );
  }
  const proj = projects.find((p) => p.id === mine.projectId);
  const owner = users.find((u) => u.id === proj?.ownerId);
  const left = hoursToAnswer(mine);
  return (
    <Card pad={16} gap={10}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}><Up>Application</Up><Chip tone="bld">Pending</Chip></View>
      <View style={{ gap: 2 }}>
        <Tx s={14} w={500}>{proj?.name ?? 'Project'} · {proj?.roles.find((r) => r.id === mine.roleId)?.title ?? 'Role'}</Tx>
        <Tx s={13} tone="ink3">{left == null ? 'An intro chat is scheduled.' : `${answerLabel(mine) ?? ''}. ${owner?.name.split(' ')[0] ?? 'The founder'} has not replied.`}</Tx>
      </View>
      <Bar pct={left == null ? 0 : 100 - (left / ANSWER_HOURS) * 100} />
    </Card>
  );
}

/** The first-session checklist, each item computed from the real profile and projects. */
function GetStartedCard({ mine }: { mine: Project[] }) {
  const me = useStore((s) => s.me);
  const gh = useGithubAccount(me.id);
  const githubConnect = useGithubCapability('connect');
  // Each item is worked out from what is saved on the profile (or the real GitHub link and team), never from visiting a page.
  const items: { label: string; done: boolean; to: string; optional?: boolean }[] = [
    { label: 'Skills, experience, availability', done: me.skills.length > 0 && !!me.experience && me.weeklyHours > 0, to: '/edit-profile' },
    ...(githubConnect || gh.data ? [{ label: 'Connect GitHub', done: !!gh.data, to: '/edit-profile', optional: true }] : []),
    { label: 'Join a project', done: mine.length > 0, to: '/discover' },
    { label: 'Pick your matching interests', done: me.interests.length > 0, to: '/edit-profile' },
    { label: 'Add a past project to your profile', done: (me.pastProjects?.length ?? 0) > 0, to: '/edit-profile', optional: true },
    { label: 'Add languages and time zone', done: me.languages.length > 0 && !!me.timezone, to: '/edit-profile' },
  ];
  const done = items.filter((i) => i.done).length;
  if (done === items.length) return null;
  const nextKey = items.find((i) => !i.done && !i.optional)?.label;
  return (
    <Card pad={16} gap={8}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <View style={{ gap: 2 }}><Up>Get started</Up><Tx serif s={21} lh={1.1}>Your first steps</Tx></View>
        <Tx mono s={13} w={500}>{done} of {items.length} done</Tx>
      </View>
      <View accessible accessibilityRole="image" accessibilityLabel={`${done} of ${items.length} steps done`} style={{ flexDirection: 'row', gap: 4 }}>
        {items.map((_, k) => <View key={k} style={{ flex: 1, height: 6, borderRadius: 2, backgroundColor: k < done ? colors.ink : colors.line }} />)}
      </View>
      <View accessibilityRole={'list' as never}>
        {items.map((i, k) => {
          const next = i.label === nextKey;
          const tag = i.done ? 'Done' : next ? 'Next' : i.optional ? 'Optional' : 'To do';
          const row = (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 3 }}>
              {k < items.length - 1 ? <View style={{ position: 'absolute', left: 12, top: 29, bottom: -3, width: 2, backgroundColor: i.done ? colors.ink : colors.line }} /> : null}
              <View style={{ width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: i.done || next ? colors.ink : WEB_EXTRA.borderStrong, backgroundColor: i.done ? colors.ink : colors.surface, boxShadow: next ? `0 0 0 3px ${colors.raised}` : 'none' } as never}>
                {i.done ? <Check size={13} color={colors.onInk} strokeWidth={3} /> : <Tx mono s={10.5} w={500} tone={next ? 'ink' : 'ink3'} lh={1}>{k + 1}</Tx>}
              </View>
              <Tx s={14} w={next ? 600 : 400} tone={i.done ? 'ink3' : 'ink'} style={{ flex: 1 }}>{i.label}</Tx>
              <View style={{ height: 20, paddingHorizontal: 7, borderRadius: 6, justifyContent: 'center', borderWidth: 1, borderColor: next ? colors.ink : i.done ? 'transparent' : colors.line, backgroundColor: next ? colors.ink : i.done ? colors.liveSoft : 'transparent' }}>
                <Tx mono s={10.5} w={500} ls={0.8} lh={1} tone={next ? 'white' : i.done ? 'live' : 'ink2'} style={{ textTransform: 'uppercase' }}>{tag}</Tx>
              </View>
            </View>
          );
          return i.done
            ? <View key={i.label} accessibilityRole={'listitem' as never} accessibilityLabel={`${k + 1} ${i.label} ${tag}`}>{row}</View>
            : <View key={i.label} accessibilityRole={'listitem' as never}><Pressable accessibilityRole="link" accessibilityLabel={`${k + 1} ${i.label} ${tag}`} onPress={() => router.push(i.to as never)} style={(st) => ({ borderRadius: 8, marginHorizontal: -8, paddingHorizontal: 8, backgroundColor: (st as { hovered?: boolean }).hovered ? colors.raised : 'transparent' })}>{row}</Pressable></View>;
        })}
      </View>
    </Card>
  );
}

function ActivityCard({ mine }: { mine: Project[] }) {
  const users = useStore((s) => s.users);
  const timeline = useTimeline(mine.map((p) => p.id), 6);
  const events = timeline.data ?? [];
  if (!events.length) return null;
  return (
    <Card pad={16} gap={10}>
      <Up>Recent activity</Up>
      {events.slice(0, 4).map((e) => {
        const who = users.find((x) => x.id === e.actorId);
        return (
          <View key={e.id} style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
            {who ? <Avatar user={who} size={20} /> : <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: colors.raised }} />}
            <Tx s={13} tone="ink2" style={{ flex: 1 }}>{describeEvent(e, who?.name.split(' ')[0])}</Tx>
          </View>
        );
      })}
    </Card>
  );
}

/** Home, web design (Concept C): header, the project card beside Application / Get started / Recent activity, then seats. */
export function HomeDesktop({ current, seats, seatTotal, mine }: { me: User; current: Project | null; seats: HomeSeat[]; seatTotal?: number; mine: Project[] }) {
  const me = useStore((s) => s.me);
  const apps = useStore((s) => s.applications);
  const [hour] = useState(() => new Date().getHours());
  const pending = apps.filter((a) => a.applicantId === me.id && a.status === 'pending').length;
  const n = (c: number, one: string, many: string) => (c === 1 ? `One ${one}` : `${c} ${many}`);
  const bits = [mine.length ? n(mine.length, 'team', 'teams') : null, pending ? n(pending, 'application', 'applications') : null, (seatTotal ?? seats.length) ? `${(seatTotal ?? seats.length) === 1 ? 'one open seat' : `${seatTotal ?? seats.length} open seats`} worth a look` : null].filter(Boolean) as string[];
  const sub = bits.length ? `${bits.slice(0, -1).join(', ')}${bits.length > 1 ? ', ' : ''}${bits[bits.length - 1]}.`.replace(/^(\w)/, (c) => c.toUpperCase()) : 'Find a project that fits your week, or start your own.';
  const today = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  const header = (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', gap: 24 }}>
      <View style={{ gap: 6, flexShrink: 1 }}>
        <Up>{today}</Up>
        <View accessibilityRole={'heading' as never} aria-level={1}><Tx serif s={46} lh={1.02} style={{ letterSpacing: -1 }}>{`Good ${hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'}, ${me.name.split(' ')[0] || 'there'}.`}</Tx></View>
        <Tx s={15} tone="ink2" lh={1.4}>{sub}</Tx>
      </View>
      <Btn kind="primary" icon={<Plus size={14} color={colors.onInk} />} onPress={() => router.navigate('/create')}>Create project</Btn>
    </View>
  );
  return (
    <View style={{ width: '100%', maxWidth: 1480, alignSelf: 'center', paddingTop: 16, paddingHorizontal: 48, paddingBottom: 10, gap: 14 }}>
      {header}
      <InvitesBanner />
      <ThisWeek />
      {current ? <HomeCheckin project={current} meId={me.id} /> : null}
      <View style={{ flexDirection: 'row', gap: 20, alignItems: 'flex-start' }}>
        {current ? <SprintOverview project={current} me={me} /> : (
          // The empty workbench: a dashed canvas with a few blocks waiting to be placed (one tinted: the seat that will be yours).
          <View accessibilityRole={'region' as never} accessibilityLabel="Your workbench" style={{ flex: 1, minHeight: 250, borderWidth: 2, borderStyle: 'dashed', borderColor: WEB_EXTRA.borderStrong, borderRadius: 20, padding: 26, justifyContent: 'space-between', overflow: 'hidden',
            backgroundImage: `radial-gradient(circle at 1px 1px, ${WEB_EXTRA.borderStrong}66 1.3px, transparent 1.6px)`, backgroundSize: '22px 22px' } as never}>
            <View accessibilityElementsHidden style={{ position: 'absolute', right: 28, top: 24, width: 128, flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>
              {[false, false, true, false, false, false].map((on, k) => <View key={k} style={{ width: 40, height: 40, borderRadius: 10, borderWidth: 2, borderStyle: k === 0 || k === 4 ? 'solid' : 'dashed', borderColor: on ? WEB_EXTRA.matchBorder : k === 0 || k === 4 ? colors.line : WEB_EXTRA.borderStrong, backgroundColor: on ? colors.accentSoft : k === 0 || k === 4 ? colors.surface : colors.bg } as never} />)}
            </View>
            <View style={{ gap: 8, maxWidth: 520 }}>
              <Up>Your workbench</Up>
              <Tx serif s={38} lh={1.05}>Nothing on it yet.</Tx>
              <Tx s={15} tone="ink2" lh={1.5}>Your next project starts with a team. Find something worth building, or bring your own idea to life.</Tx>
            </View>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}><Btn kind="primary" onPress={() => router.navigate('/discover')}>Explore projects →</Btn><Btn onPress={() => router.navigate('/create')}>Create a project</Btn></View>
          </View>
        )}
        <View style={{ width: 400, gap: 14 }}>
          <ApplicationCard />
          <GetStartedCard mine={mine} />
          <ActivityCard mine={mine} />
        </View>
      </View>
      {seats.length > 0 ? (
        <View accessibilityRole={'region' as never} accessibilityLabel="Seats for you" style={{ gap: 10 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }}>
            <View accessibilityRole={'heading' as never} aria-level={2}><Tx serif s={26} lh={1.1}>Seats for you</Tx></View>
            <Btn kind="ghost" size="sm" onPress={() => router.navigate('/discover')} style={{ paddingHorizontal: 0 }}><Tx s={14} tone="ink2">{`See all ${seatTotal ?? seats.length} on Discover →`}</Tx></Btn>
          </View>
          <View style={{ flexDirection: 'row', gap: 18, alignItems: 'stretch' }}>{seats.map((s, i) => <SeatTile key={s.p.id} seat={s} rank={i + 1} />)}</View>
        </View>
      ) : null}
    </View>
  );
}

/** "A founder invited you" reminder (team invitations, migration 057). Hidden when there are none or the feature is not installed. */
function InvitesBanner() {
  const q = useMyInvitations();
  const open = (q.data ?? []).filter((i) => i.status === 'pending' && !isExpired(i));
  if (!open.length) return null;
  return (
    <Card pad={16} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
      <View style={{ gap: 2, flexShrink: 1 }}>
        <Tx s={15} w={600}>{open.length === 1 ? 'You have an invitation to join a team' : `You have ${open.length} invitations to join teams`}</Tx>
        <Tx s={13} tone="ink2">Accept or decline within 7 days.</Tx>
      </View>
      <Btn kind="primary" onPress={() => router.push('/invites' as never)}>See invitations</Btn>
    </Card>
  );
}
