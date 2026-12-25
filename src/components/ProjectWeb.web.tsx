import { releasedTasks } from '@/lib/sprintBoard';
import { router } from 'expo-router';
import { Bookmark, Check, Ellipsis, Info, Lock, Share2, X } from 'lucide-react-native';
import { useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import type { ProjectWebProps } from '@/components/ProjectWeb';
import { roleFitsMe } from '@/components/ProjectListCard';
import { Avatar } from '@/components/ui/Avatar';
import { MatchRing } from '@/components/ui/MatchRing';
import { Tip } from '@/components/web/Tip';
import { Bar, Btn, Card, Chip, Meta, Sunk, Tx } from '@/components/web/ui';
import { SCORING_WEIGHTS } from '@/lib/scoringConfig';
import { projectHealth } from '@/lib/health';
import { focusMilestone, milestoneProgress, useTasks, weeksLabel } from '@/lib/roadmapPlan';
import { scoreProject } from '@/lib/recommend';
import { useRecSignals } from '@/lib/recSignals';
import { useSaved } from '@/lib/saved';
import { sprintClock } from '@/lib/sprint';
import { useStore } from '@/lib/store';
import { colors } from '@/theme';
import { WEB_EXTRA } from '@/theme/webTokens';

import { pick } from '@/theme/scheme';
const REDUCED = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const short = (iso: string) => new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const lines = (s: string) => s.split(/\n|;|•/).map((x) => x.replace(/^[-–*\s]+/, '').trim()).filter(Boolean);
// Names for the six factors, matched to their weights from lib/scoringConfig.ts (so they follow the real configuration).
const SIGNAL_NAME: Record<keyof typeof SCORING_WEIGHTS, string> = { roleSkills: 'Role skills', semantic: 'Profile similarity', interests: 'Interests', tech: 'Tech stack', availability: 'Weekly hours', levelFit: 'Experience' };
const SIGNALS: Record<number, string> = Object.fromEntries((Object.keys(SCORING_WEIGHTS) as (keyof typeof SCORING_WEIGHTS)[]).map((k) => [SCORING_WEIGHTS[k], SIGNAL_NAME[k]]));
/** The owner's line under their name: "Founder" once, however the role was typed ("founder · Infra" -> "Founder · Infra"). */
const founderLine = (role: string) => { const r = role.trim(); return /^founder\b/i.test(r) ? `Founder${r.slice(7)}` : r ? `Founder · ${r}` : 'Founder'; };
const MAXW = 1880; // the page fills wide windows instead of stopping part-way across

/** A numbered section heading: the number in mono, the title in serif, a rule underneath. */
function SH({ n, title, sub, right }: { n: number; title: string; sub?: string; right?: React.ReactNode }) {
  return (
    <View accessibilityRole={'heading' as never} aria-level={2} style={{ flexDirection: 'row', alignItems: 'baseline', gap: 14, paddingBottom: 10, marginBottom: 16, borderBottomWidth: 1, borderBottomColor: WEB_EXTRA.borderStrong }}>
      <Tx mono s={12} w={500} tone="ink3">{String(n).padStart(2, '0')}</Tx>
      <Tx serif s={30} lh={1.1}>{title}</Tx>
      <View style={{ flex: 1 }} />
      {sub ? <Tx s={13} tone="ink3">{sub}</Tx> : null}
      {right}
    </View>
  );
}

/** Ten small blocks, filled in proportion: a bar you can read without relying on colour (the number sits beside it). */
function SegBar({ pct }: { pct: number }) {
  const on = Math.round(pct / 10);
  return <View style={{ flexDirection: 'row', gap: 3 }}>{Array.from({ length: 10 }, (_, i) => <View key={i} style={{ flex: 1, height: 7, borderRadius: 2, backgroundColor: i < on ? colors.accent : pick('#F3E4D8', '#3A2418') }} />)}</View>;
}

/**
 * The "Why it fits you" card: the same score as Discover, with each of its six factors as a label, ten-block bar and ONE number
 * (how well you match that factor, 0-100%), a legend, then the Apply button.
 */
function WhyFits({ props }: { props: ProjectWebProps }) {
  const { project, me, applyable, onApply } = props;
  const applications = useStore((s) => s.applications);
  const { affinity } = useRecSignals(me.id);
  const rec = useMemo(() => scoreProject(project, me, applications, { affinity }), [project, me, applications, affinity]);
  const seat = applyable.find((r) => roleFitsMe(r, me)) ?? applyable[0] ?? project.roles.find((r) => !r.filled);
  if (rec.score <= 0) return null;
  const rows = (rec.signals ?? []).slice().sort((a, b) => b.weight - a.weight);
  const legend = `Each bar is how well you match that factor, from 0% to 100%. The overall ${rec.score} weighs the factors by importance: ${Object.entries(SCORING_WEIGHTS).sort((a, b) => b[1] - a[1]).map(([k, w]) => `${SIGNAL_NAME[k as keyof typeof SCORING_WEIGHTS].toLowerCase()} ${w}`).join(', ')}. A factor with nothing to compare is left out.`;
  return (
    <Card pad={22} gap={18}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
        <MatchRing score={rec.score} size={72} />
        <View style={{ flex: 1 }}><Tx s={18} w={600}>Why it fits you</Tx>{seat ? <Tx s={13} tone="ink3">{seat.title} seat</Tx> : null}</View>
        <Tip label={legend} side="below-end" wrap>
          <Pressable accessibilityRole="button" accessibilityLabel="How is this score worked out?" hitSlop={8}><Info size={17} color={colors.faint} /></Pressable>
        </Tip>
      </View>
      <View style={{ gap: 12 }}>
        {rows.map((r) => {
          const pct = Math.round((r.earned / r.weight) * 100);
          return (
            <View key={r.weight} style={{ gap: 5 }} accessible accessibilityLabel={`${SIGNALS[r.weight] ?? 'Factor'}: ${pct}%`}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Tx s={13.5}>{SIGNALS[r.weight] ?? 'Signal'}</Tx><Tx mono s={13} w={500}>{pct}%</Tx></View>
              <SegBar pct={pct} />
            </View>
          );
        })}
      </View>
      <View style={{ flexDirection: 'row', gap: 8, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 12 }}>
        <View style={{ marginTop: 2 }}><Info size={14} color={colors.faint} /></View>
        <Tx s={12.5} tone="ink3" lh={1.45} style={{ flex: 1 }}>Bars show how well you match each factor. The total weighs role skills most.</Tx>
      </View>
      {seat && applyable.length ? (
        <View style={{ gap: 10 }}>
          <Btn kind="primary" size="lg" full onPress={() => onApply(seat.id)}>{`Apply for ${seat.title}`}</Btn>
          <Tx s={12} tone="ink3" style={{ textAlign: 'center' }} lh={1.4}>Applications expire 48 hours after you submit if nobody responds.</Tx>
        </View>
      ) : null}
    </Card>
  );
}

/** Project page, web: a numbered spec sheet. Header and at-a-glance strip, an "on this page" index, the sections, and the match and health cards beside them. */
export function ProjectWeb(props: ProjectWebProps) {
  const { project, owner, users, me, isOwner, isMember, dormant, closed, applyable, myLive, similar, updates, vouchState, onVouch, onManage, onMenu, onShare, onPost, onApply, onWorkspace, extras, renderReplies } = props;
  const { saved, toggle } = useSaved();
  const { data: allT = [] } = useTasks(project.id, isMember);
  const tasks = releasedTasks(allT, project);
  const applications = useStore((s) => s.applications);
  const { width } = useWindowDimensions();
  const showToc = width >= 1280;
  const [active, setActive] = useState('Pitch');
  const nodes = useRef<Record<string, any>>({}).current; // each section's element, for the index and for scrolling to it
  const reg = (key: string) => (n: any) => { if (n) nodes[key] = n; else delete nodes[key]; };

  const health = projectHealth(project);
  const clock = sprintClock(project);
  const ms = [...project.milestones].sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
  const focus = focusMilestone(project);
  const scopeIn = lines(project.mvpIn ?? ''), scopeOut = lines(project.mvpOut ?? '');
  const openRoles = project.roles.filter((r) => !r.filled);
  const stageTone = project.shippedAt ? 'shp' : project.stage === 'idea' ? 'idea' : 'bld';
  const stageLabel = project.shippedAt ? 'Shipped' : dormant ? 'Paused' : project.stage === 'idea' ? 'Idea' : 'Building';
  const healthDot = (health.status === 'active' || health.status === 'completed' ? 'shp' : health.status === 'at_risk' ? 'bld' : 'idea') as 'shp' | 'bld' | 'idea';
  const timeline = [
    { label: 'Started', at: short(project.createdAt), done: true },
    ...(project.sprintStartedAt ? [{ label: `Phase ${project.sprintNumber ?? 1}`, at: short(project.sprintStartedAt), done: true }] : []),
    ...(project.shippedAt ? [{ label: 'Shipped', at: short(project.shippedAt), done: true }] : [{ label: 'Now', at: 'Now', done: true }, ...(project.sprintEndsOn ? [{ label: 'Phase ends', at: short(project.sprintEndsOn), done: false }] : [])]),
  ];
  const sortedUpdates = [...updates.filter((u) => u.isAnnouncement), ...updates.filter((u) => !u.isAnnouncement)];
  const lastUpdate = sortedUpdates[0]?.createdAt;

  // The at-a-glance numbers come from the same project data shown below (no new figures).
  const hrs = (openRoles.length ? openRoles.map((r) => r.hoursPerWeek || project.weeklyHours) : [project.weeklyHours]).filter((h) => h > 0);
  const hoursText = hrs.length ? (Math.min(...hrs) === Math.max(...hrs) ? `${Math.min(...hrs)}` : `${Math.min(...hrs)}–${Math.max(...hrs)}`) : '–';
  const glance = [
    { k: 'Open seats', v: String(openRoles.length), small: openRoles.slice(0, 2).map((r) => r.title).join(', ') + (openRoles.length > 2 ? ` +${openRoles.length - 2}` : '') },
    { k: 'Time asked', v: hoursText, small: 'h / week' },
    { k: 'Team', v: String(project.team.length), small: project.team.length === 1 ? 'person' : 'people' },
    { k: 'Sprint', v: clock ? `Day ${clock.day}` : project.shippedAt ? 'Shipped' : 'Not started', small: clock ? `of ${clock.total}` : '' },
  ];

  // Sections that exist for this project, numbered in order.
  const toc: { key: string; label: string }[] = [
    { key: 'Pitch', label: 'Pitch' },
    ...(scopeIn.length || scopeOut.length ? [{ key: 'V1 scope', label: 'V1 scope' }] : []),
    ...(ms.length ? [{ key: 'Roadmap', label: 'Roadmap' }] : []),
    { key: 'Roles', label: 'Open seats' },
    { key: 'Team', label: 'Team' },
    { key: 'Updates', label: 'Updates' },
    { key: 'Timeline', label: 'Timeline' },
    ...(similar.length ? [{ key: 'Similar', label: 'Similar projects' }] : []),
  ];
  const num = (key: string) => toc.findIndex((t) => t.key === key) + 1;
  const goTo = (key: string) => { setActive(key); nodes[key]?.scrollIntoView?.({ behavior: REDUCED ? 'auto' : 'smooth', block: 'start' }); };
  const onScroll = () => {
    let cur = toc[0].key;
    for (const t of toc) { const top = nodes[t.key]?.getBoundingClientRect?.().top; if (top !== undefined && top <= 170) cur = t.key; }
    if (cur !== active) setActive(cur);
  };
  const sect = (key: string) => ({ ref: reg(key), style: { marginBottom: 44, scrollMarginTop: 24 } as never });

  return (
    <ScrollView showsVerticalScrollIndicator={false} style={{ flex: 1 }} onScroll={onScroll} scrollEventThrottle={120}>
      <View style={{ width: '100%', maxWidth: MAXW, alignSelf: 'center', paddingHorizontal: 40 }}>
        {/* Header */}
        <View style={{ flexDirection: 'row', gap: 26, alignItems: 'flex-start', paddingTop: 36, paddingBottom: 26 }}>
          <View style={{ width: 96, height: 96, borderRadius: 24, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' }} accessibilityElementsHidden><Tx serif s={56} lh={1} style={{ color: colors.bg }}>{(project.name.trim()[0] ?? '?').toUpperCase()}</Tx></View>
          <View style={{ flex: 1, minWidth: 0, gap: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <Chip tone={stageTone} dot>{stageLabel}</Chip>
              <Chip tone={healthDot} dot>{health.label}</Chip>
              <Meta>Started {short(project.createdAt)}{clock ? ` · Phase ${project.sprintNumber ?? 1}` : ''}</Meta>
            </View>
            <View accessibilityRole={'heading' as never} aria-level={1}><Tx serif s={68} lh={1.02} numberOfLines={2} style={{ letterSpacing: -1.4 }}>{project.name}</Tx></View>
            <Tx serif s={22} tone="ink2" lh={1.45} style={{ maxWidth: 820, fontFamily: 'Newsreader_500Medium' }}>{project.tagline}</Tx>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              {owner ? <Avatar user={owner} size={22} /> : null}
              <Tx s={13} tone="ink3">Founder {owner?.name ?? ''} · Team of {project.team.length}</Tx>
            </View>
            {project.techStack.length ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }} accessibilityLabel={`Built with ${project.techStack.slice(0, 6).join(', ')}`}>
                {project.techStack.slice(0, 6).map((t) => <View key={t} style={{ height: 26, paddingHorizontal: 11, borderRadius: 13, backgroundColor: WEB_EXTRA.sunken, justifyContent: 'center' }}><Tx s={12.5} tone="ink3" lh={1}>{t}</Tx></View>)}
              </View>
            ) : null}
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Btn icon={<Bookmark size={14} color={colors.ink} fill={saved.has(project.id) ? colors.ink : 'none'} />} onPress={() => toggle(project.id).catch(() => {})}>{saved.has(project.id) ? 'Saved' : 'Save'}</Btn>
            <Btn icon={<Share2 size={14} color={colors.ink} />} onPress={onShare}>Share</Btn>
            <Btn accessibilityLabel="More options" style={{ width: 32, paddingHorizontal: 0 }} onPress={onMenu}><Ellipsis size={16} color={colors.ink} /></Btn>
          </View>
        </View>

        {/* At a glance */}
        <View accessibilityRole={'list' as never} accessibilityLabel={`${project.name} at a glance`} style={{ flexDirection: 'row', borderWidth: 1, borderColor: colors.line, borderRadius: 14, backgroundColor: colors.surface, overflow: 'hidden', marginBottom: 34 }}>
          {glance.map((g, i) => (
            <View key={g.k} accessibilityRole={'listitem' as never} style={{ flex: 1, minWidth: 0, paddingVertical: 16, paddingHorizontal: 22, borderRightWidth: i < glance.length - 1 ? 1 : 0, borderRightColor: colors.line }}>
              <Tx mono s={11} w={500} tone="ink3" ls={0.9} style={{ textTransform: 'uppercase' }}>{g.k}</Tx>
              <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6, marginTop: 2, flexWrap: 'wrap' }}><Tx serif s={36} lh={1.1}>{g.v}</Tx>{g.small ? <Tx s={13.5} tone="ink3" numberOfLines={1}>{g.small}</Tx> : null}</View>
            </View>
          ))}
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 36, paddingBottom: 60 }}>
          {showToc ? (
            <View accessibilityRole={'navigation' as never} accessibilityLabel="On this page" style={{ width: 150, position: 'sticky', top: 24 } as never}>
              <Tx mono s={11} w={500} tone="ink3" ls={0.9} style={{ textTransform: 'uppercase', marginBottom: 10 }}>On this page</Tx>
              {toc.map((t, i) => { const on = active === t.key; return (
                <Pressable key={t.key} onPress={() => goTo(t.key)} accessibilityRole="link" accessibilityLabel={`${t.label}, section ${i + 1}`} {...(on ? ({ 'aria-current': 'true' } as object) : {})}
                  style={(st) => ({ flexDirection: 'row', gap: 10, paddingVertical: 7, paddingLeft: 12, borderLeftWidth: 2, borderLeftColor: on ? colors.ink : colors.line, backgroundColor: (st as { hovered?: boolean }).hovered ? WEB_EXTRA.sunken : 'transparent' })}>
                  <Tx mono s={11} tone="ink3" style={{ paddingTop: 2 }}>{String(i + 1).padStart(2, '0')}</Tx>
                  <Tx s={13.5} w={on ? 600 : 400} tone={on ? 'ink' : 'ink3'}>{t.label}</Tx>
                </Pressable>
              ); })}
            </View>
          ) : null}

          <View style={{ flex: 1, minWidth: 0 }}>
            <View {...sect('Pitch')}><SH n={num('Pitch')} title="Pitch" /><Tx s={16} tone="ink2" lh={1.65} style={{ maxWidth: 780 }}>{project.description || project.tagline}</Tx></View>

            {scopeIn.length || scopeOut.length ? (
              <View {...sect('V1 scope')}>
                <SH n={num('V1 scope')} title="V1 scope" sub="What the team will ship first" />
                <View style={{ flexDirection: 'row', gap: 14, alignItems: 'flex-start' }}>
                  <Card pad={18} gap={4} style={{ flex: 1 }}><Tx mono s={11} w={500} tone="ink3" ls={0.9} style={{ textTransform: 'uppercase', marginBottom: 6 }}>In v1</Tx>{scopeIn.map((x) => <View key={x} style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start', paddingVertical: 3 }}><Check size={15} color={colors.live} strokeWidth={3} style={{ marginTop: 3 }} /><Tx s={14} tone="ink2" lh={1.5} style={{ flex: 1 }}>{x}</Tx></View>)}</Card>
                  {scopeOut.length ? <Card pad={18} gap={4} style={{ flex: 1 }}><Tx mono s={11} w={500} tone="ink3" ls={0.9} style={{ textTransform: 'uppercase', marginBottom: 6 }}>Not in v1</Tx>{scopeOut.map((x) => <View key={x} style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start', paddingVertical: 3 }}><X size={15} color={colors.faint} style={{ marginTop: 3 }} /><Tx s={14} tone="ink3" lh={1.5} style={{ flex: 1 }}>{x}</Tx></View>)}</Card> : null}
                </View>
              </View>
            ) : null}

            {ms.length ? (
              <View {...sect('Roadmap')}>
                <SH n={num('Roadmap')} title="Roadmap" sub={`${ms.filter((m) => m.done).length} of ${ms.length} phases done`} />
                <Card pad={22}>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 22 }}>
                    {ms.slice(0, 6).map((m, i, arr) => {
                      const p = milestoneProgress(m, tasks);
                      const current = !m.done && focus?.milestone.id === m.id;
                      const word = m.done ? 'Done' : current ? `In progress${p.pct > 0 ? ` · ${Math.round(p.pct * 100)}%` : ''}` : 'Planned';
                      return (
                        <View key={m.id} accessible accessibilityLabel={`Phase ${i + 1}: ${m.title}. ${word}`} style={{ flexBasis: 170, flexGrow: 1, minWidth: 160, paddingRight: 14 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                            <View style={{ width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: m.done ? colors.live : colors.surface, borderWidth: 2, borderColor: m.done ? colors.live : current ? colors.ink : WEB_EXTRA.borderStrong }}>
                              {m.done ? <Check size={14} color={colors.onInk} strokeWidth={3} /> : current ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colors.ink }} /> : <Tx mono s={11} w={500} tone="ink3" lh={1}>{i + 1}</Tx>}
                            </View>
                            {i < arr.length - 1 ? <View style={{ flex: 1, height: 2, backgroundColor: m.done ? colors.live : WEB_EXTRA.borderStrong }} /> : null}
                          </View>
                          <Tx s={14.5} w={600} lh={1.3} style={{ marginTop: 12 }} numberOfLines={2}>{m.title}</Tx>
                          <Tx s={12.5} tone="ink3">{weeksLabel(m.startWeek, m.endWeek) || m.target}</Tx>
                          <Tx mono s={10.5} w={500} tone={m.done ? 'live' : 'ink2'} ls={0.6} style={{ marginTop: 8, textTransform: 'uppercase' }}>{m.done ? '✓ ' : current ? '◐ ' : '○ '}{word}</Tx>
                          {current || m.done ? <View style={{ maxWidth: 150, marginTop: 8 }}><Bar pct={m.done ? 100 : p.pct * 100} tone={m.done ? 'gr' : 'ink'} /></View> : null}
                        </View>
                      );
                    })}
                  </View>
                </Card>
              </View>
            ) : null}

            <View {...sect('Roles')}>
              <SH n={num('Roles')} title="Open seats" sub={openRoles.length ? `${openRoles.length} ${openRoles.length === 1 ? 'role' : 'roles'} taking applications` : undefined} />
              {openRoles.length === 0 ? <Tx s={14} tone="ink3">{closed ? 'Recruitment is closed for now.' : dormant ? 'This project is dormant and isn’t taking applications.' : 'No open roles right now.'}</Tx> : (
                <Card style={{ overflow: 'hidden' }}>
                  {openRoles.map((r, i) => {
                    const mine = myLive.find((a) => a.roleId === r.id);
                    const fits = roleFitsMe(r, me);
                    const have = new Set(me.skills.map((s) => s.trim().toLowerCase()));
                    const can = applyable.some((a) => a.id === r.id);
                    const h = r.hoursPerWeek || project.weeklyHours;
                    return (
                      <View key={r.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 18, padding: 18, borderTopWidth: i ? 1 : 0, borderTopColor: colors.line }}>
                        <View style={{ width: 104, paddingRight: 16, borderRightWidth: 1, borderRightColor: colors.line }}>
                          <Tx serif s={44} lh={1}>{h}</Tx><Tx mono s={11} tone="ink3" ls={0.4}>HOURS / WEEK</Tx>
                        </View>
                        <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}><Tx s={17} w={600}>{r.title}</Tx>{fits && !isMember ? <Chip tone="or">Matches you</Chip> : null}</View>
                          {r.description ? <Tx s={13.5} tone="ink3" lh={1.5}>{r.description}</Tx> : null}
                          {r.skills.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{r.skills.map((s) => { const got = have.has(s.trim().toLowerCase()); return <Chip key={s} tone={got ? 'or' : 'default'}>{got ? `✓ ${s}` : s}</Chip>; })}</View> : null}
                        </View>
                        <View style={{ alignItems: 'flex-end', gap: 8 }}>
                          <Meta>1 open</Meta>
                          {mine ? <Chip tone={mine.status === 'accepted' ? 'shp' : mine.status === 'declined' ? 'red' : 'bld'}>{mine.status === 'pending' ? 'Applied' : mine.status === 'accepted' ? 'Accepted' : 'Declined'}</Chip>
                            : can ? <Btn size="sm" kind="default" accessibilityLabel={`Apply for ${r.title}`} onPress={() => onApply(r.id)}>Apply</Btn> : null}
                        </View>
                      </View>
                    );
                  })}
                </Card>
              )}
            </View>

            <View {...sect('Team')}>
              <SH n={num('Team')} title="Team" sub={`${project.team.length} ${project.team.length === 1 ? 'person' : 'people'}`} />
              <View style={{ flexDirection: 'row', gap: 12, flexWrap: 'wrap' }}>
                {project.team.map((t) => {
                  const u = users.find((x) => x.id === t.userId);
                  if (!u) return null;
                  const v = vouchState(u.id);
                  return (
                    <Pressable key={u.id} onPress={() => router.push(`/u/${u.id}`)} accessibilityRole="link" accessibilityLabel={u.name} style={{ flexBasis: 260, flexGrow: 1, minWidth: 220 }}>
                      <Card sm pad={14} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }} hv>
                        <Avatar user={u} size={38} />
                        <View style={{ flex: 1, minWidth: 0 }}><Tx s={14} w={600} numberOfLines={1}>{u.name}</Tx><Tx s={12.5} tone="ink3" numberOfLines={1}>{u.id === project.ownerId ? founderLine(t.role) : t.role}</Tx></View>
                        {v === 'eligible' ? <Btn size="sm" onPress={() => onVouch(u.id)}>Vouch</Btn> : v === 'done' ? <Chip tone="shp">Vouched</Chip> : null}
                        {isOwner && u.id !== me.id ? <Btn size="sm" kind="ghost" onPress={() => onManage(u.id, u.name)}>Manage</Btn> : null}
                      </Card>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View {...sect('Updates')}>
              <SH n={num('Updates')} title="Updates" right={isMember ? <Btn size="sm" onPress={onPost}>Post an update</Btn> : undefined} />
              {sortedUpdates.length === 0 ? <Sunk style={{ padding: 14 }}><Tx s={13.5} tone="ink3">{isMember ? 'No updates yet. Post the first one.' : 'The team hasn’t posted anything yet.'}</Tx></Sunk> : (
                <View style={{ gap: 12 }}>
                  {sortedUpdates.map((u) => {
                    const a = users.find((x) => x.id === u.authorId);
                    return (
                      <Card key={u.id} pad={18} gap={12} style={u.isAnnouncement ? { borderColor: colors.ink } : undefined}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                          {a ? <Avatar user={a} size={32} /> : null}
                          <View style={{ flex: 1 }}><Tx s={13.5} w={600}>{a?.name ?? 'Team member'}</Tx><Meta>{short(u.createdAt)}</Meta></View>
                          {u.isAnnouncement ? <Chip>Announcement</Chip> : null}
                        </View>
                        {u.title ? <Tx s={16} w={600}>{u.title}</Tx> : null}
                        <Tx s={14.5} tone="ink2" lh={1.5}>{u.body}</Tx>
                        {isMember ? renderReplies(u) : null}
                      </Card>
                    );
                  })}
                  {!isMember ? <Sunk style={{ padding: 14, flexDirection: 'row', alignItems: 'center', gap: 8 }}><Lock size={14} color={colors.faint} /><Tx s={13.5} tone="ink3">Only team members can reply to updates. Apply to join the team.</Tx></Sunk> : null}
                </View>
              )}
            </View>

            <View style={{ marginBottom: 44, gap: 16 }}>{extras}</View>

            <View {...sect('Timeline')}>
              <SH n={num('Timeline')} title="Timeline" />
              <Card pad={22}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingTop: 4 }}>
                  <View style={{ position: 'absolute', left: 24, right: 24, top: 14, height: 2, backgroundColor: WEB_EXTRA.borderStrong }} />
                  {timeline.map((t) => (
                    <View key={t.label} style={{ alignItems: 'center', gap: 6, flex: 1 }}>
                      <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: t.done ? colors.ink : colors.surface, borderWidth: 2, borderColor: t.done ? colors.ink : WEB_EXTRA.borderStrong }} />
                      <Tx s={13.5} w={600}>{t.label}</Tx><Meta>{t.at}</Meta>
                    </View>
                  ))}
                </View>
              </Card>
            </View>

            {similar.length ? (
              <View {...sect('Similar')}>
                <SH n={num('Similar')} title="Similar projects" />
                <View style={{ flexDirection: 'row', gap: 12, flexWrap: 'wrap', alignItems: 'stretch' }}>
                  {similar.map((p) => {
                    const sc = scoreProject(p, me, applications).score;
                    return (
                      <Pressable key={p.id} onPress={() => router.push(`/project/${p.id}`)} accessibilityRole="link" accessibilityLabel={p.name} style={{ flexBasis: 220, flexGrow: 1, minWidth: 200 }}>
                        <Card sm hv pad={16} gap={10} style={{ flex: 1 }}>
                          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}><Tx serif s={21} numberOfLines={1} style={{ flex: 1 }}>{p.name}</Tx>{sc > 0 ? <Chip tone="or" mono>{sc}%</Chip> : null}</View>
                          <Tx s={13} tone="ink3" lh={1.5} numberOfLines={4}>{p.tagline}</Tx>
                        </Card>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ) : null}
          </View>

          <View accessibilityRole={'complementary' as never} accessibilityLabel="Your match" style={{ width: 380, gap: 16, position: 'sticky', top: 24, alignSelf: 'flex-start' } as never}>
            {isMember ? (
              <Card pad={22} gap={12}><Tx s={17} w={600}>{isOwner ? 'You lead this project' : 'You’re on this team'}</Tx><Tx s={13.5} tone="ink3" lh={1.45}>Your phase, tasks, check-ins and the team discussion live in the workspace.</Tx><Btn kind="primary" size="lg" full onPress={onWorkspace}>Open workspace</Btn></Card>
            ) : <WhyFits props={props} />}
            <Card pad={18} gap={10}>
              <Tx mono s={11} w={500} tone="ink3" ls={0.9} style={{ textTransform: 'uppercase' }}>Project health</Tx>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Chip tone={healthDot} dot>{health.label}</Chip>
                {lastUpdate ? <Meta>Last update {short(lastUpdate)}</Meta> : null}
              </View>
              <Tx s={13} tone="ink3" lh={1.5}>{health.reason}. About the project as a whole: nothing here describes any one person.</Tx>
            </Card>
          </View>
        </View>
      </View>
    </ScrollView>
  );
}
