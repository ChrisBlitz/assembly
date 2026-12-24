import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withTiming } from 'react-native-reanimated';
import { createElement, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { BrandMark } from '@/components/BrandMark';
import { ProjectTile } from '@/components/ProjectListCard';
import { Tx } from '@/components/web/ui';
import { timeAgo } from '@/lib/format';
import { compatibility } from '@/lib/teamCompat';
import type { StarterPick } from '@/lib/starterPicks';
import { colors } from '@/theme';
import type { Project, User } from '@/types';

import { WEB_EXTRA } from '@/theme/webTokens';
import { pick } from '@/theme/scheme';
/** The last setup step: a full-screen welcome with real projects floating around the greeting. Web only. */
const REDUCED = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const OUT = Easing.out(Easing.cubic);
const LINE = WEB_EXTRA.borderStrong;

/** Ticker movement and the keyboard focus ring, injected once. */
function useWelcomeCss() {
  useEffect(() => {
    if (document.getElementById('asm-welcome-css')) return;
    const el = document.createElement('style'); el.id = 'asm-welcome-css';
    el.textContent = `@keyframes asm-tick{from{transform:translate3d(0,0,0)}to{transform:translate3d(-50%,0,0)}}
.asm-tick-wrap:hover .asm-tick,.asm-tick-wrap:focus-within .asm-tick{animation-play-state:paused}
[data-asm="card"]:focus-visible,[data-asm="cta"]:focus-visible{outline:2px solid ${colors.ink};outline-offset:4px}`;
    document.head.appendChild(el);
  }, []);
}
/** A steady 0..1 number from an id, so each card keeps its own slight tilt and drift between visits. */
const jitter = (id: string, salt: number) => { let h = salt * 977; for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0; return (h % 1000) / 1000 - 0.5; };

const statusOf = (p: Project) => (p.shippedAt ? 'Completed' : p.recruiting ? 'Recruiting' : p.stage === 'building' ? 'Building' : p.stage === 'live' ? 'Live' : 'Idea');
const progressOf = (p: Project) => (p.milestones.length ? p.milestones.filter((m) => m.done).length / p.milestones.length : null);

/** Fades and rises into place after `delay` ms. Instant when the visitor prefers reduced motion. */
function Rise({ delay = 0, from = 28, children, style }: { delay?: number; from?: number; children: ReactNode; style?: object }) {
  const t = useSharedValue(REDUCED ? 1 : 0);
  useEffect(() => { if (!REDUCED) t.value = withDelay(delay, withTiming(1, { duration: 700, easing: OUT })); }, []);
  const a = useAnimatedStyle(() => ({ opacity: t.value, transform: [{ translateY: (1 - t.value) * from }] }));
  return <Animated.View style={[style, a]}>{children}</Animated.View>;
}

/** Counts up from 0 once, then stays put. */
function useCount(target: number, delay: number) {
  const [n, setN] = useState(REDUCED ? target : 0);
  useEffect(() => {
    if (REDUCED) return;
    let raf = 0; let start = 0;
    const tick = (now: number) => { start ||= now; const k = Math.min(1, (now - start) / 1400); setN(Math.round(target * (1 - Math.pow(1 - k, 3)))); if (k < 1) raf = requestAnimationFrame(tick); };
    const to = setTimeout(() => { raf = requestAnimationFrame(tick); }, delay);
    return () => { clearTimeout(to); cancelAnimationFrame(raf); };
  }, [target]);
  return REDUCED ? target : n;
}

function Stat({ value, label, delay }: { value: number; label: string; delay: number }) {
  const n = useCount(value, delay);
  return (
    <View style={{ alignItems: 'center', gap: 2, minWidth: 120 }}>
      <Tx s={46} w={600} lh={1.1}>{n}</Tx>
      <Tx s={14} tone="ink2" ls={0.3}>{label}</Tx>
    </View>
  );
}

type Slot = { left?: string; right?: string; top?: string; bottom?: string; rot: number };
const SLOTS: Slot[] = [
  { left: '4%', top: '9%', rot: -2 },
  { right: '4%', top: '13%', rot: 1.6 },
  { left: '6%', bottom: '18%', rot: 1.3 },
  { right: '6%', bottom: '15%', rot: -1.7 },
  { left: '1.5%', top: '45%', rot: 2 },
];

/** One small window into a real project. Floats a few pixels, straightens and opens up on hover, opens the project on click. */
function FloatCard({ p, i, w, slot, match, roleTitle, onOpen, delay }: { p: Project; i: number; w: number; slot?: Slot; match?: number; roleTitle?: string; onOpen: () => void; delay: number }) {
  const [hov, setHov] = useState(false);
  const t = useSharedValue(REDUCED ? 1 : 0);
  const f = useSharedValue(0.5);
  useEffect(() => {
    if (REDUCED) return;
    t.value = withDelay(delay, withTiming(1, { duration: 800, easing: OUT }));
    f.value = withDelay(delay + 800, withRepeat(withTiming(1, { duration: 4200 + i * 700, easing: Easing.inOut(Easing.sin) }), -1, true));
  }, []);
  const { dx, dy, dr } = slotJitter(p.id);
  const a = useAnimatedStyle(() => ({ opacity: t.value, transform: [{ translateX: dx }, { translateY: dy + (1 - t.value) * 32 + (f.value - 0.5) * 6 }] }));
  const prog = progressOf(p);
  const pos = slot ? ({ position: 'absolute', left: slot.left, right: slot.right, top: slot.top, bottom: slot.bottom, zIndex: hov ? 5 : 1 } as const) : null;
  const label = `Open ${p.name}, ${p.category}, ${statusOf(p)}${match != null ? `, ${match}% match` : ''}`;
  return (
    <Animated.View style={[{ width: w }, pos, a]}>
      <Pressable accessibilityRole="link" accessibilityLabel={label} onPress={onOpen} onHoverIn={() => setHov(true)} onHoverOut={() => setHov(false)} onFocus={() => setHov(true)} onBlur={() => setHov(false)}
        {...({ dataSet: { asm: 'card' } } as object)}
        style={{ backgroundColor: colors.surface, borderWidth: 1, borderColor: hov ? pick('#BDB7A8', '#5A564E') : LINE, borderRadius: 12, padding: 14, gap: 10, cursor: 'pointer',
          transform: [{ rotate: `${hov ? 0 : (slot?.rot ?? 0) + dr}deg` }, { translateY: hov ? -5 : 0 }],
          boxShadow: hov ? '0 16px 38px rgba(30,26,18,0.16)' : '0 2px 8px rgba(30,26,18,0.06)',
          ...(REDUCED ? {} : { transitionProperty: 'transform, box-shadow, border-color', transitionDuration: '280ms', transitionTimingFunction: 'cubic-bezier(0.22,1,0.36,1)' }) } as never}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
          <ProjectTile project={p} size={40} />
          <View style={{ flex: 1, gap: 2 }}>
            <Tx s={15.5} w={600} lh={1.25} numberOfLines={2}>{p.name}</Tx>
            <Tx mono s={11.5} tone="ink3" numberOfLines={1}>{p.category}</Tx>
            <Tx mono s={11.5} tone="ink2" numberOfLines={1}>{statusOf(p)}{prog != null ? ` · ${Math.round(prog * 100)}% done` : ''}</Tx>
          </View>
          {match != null ? <Tx mono s={12} w={500} tone="orx">{match}%</Tx> : null}
        </View>
        {prog != null ? (
          <View style={{ height: 4, borderRadius: 2, backgroundColor: pick('#ECE8DD', '#2A2926'), overflow: 'hidden' }}><View style={{ width: `${Math.round(prog * 100)}%`, height: 4, backgroundColor: colors.ink }} /></View>
        ) : null}
        {hov ? (
          <View style={{ gap: 6 }}>
            {p.tagline ? <Tx s={13.5} tone="ink2" numberOfLines={2}>{p.tagline}</Tx> : null}
            {roleTitle ? <Tx mono s={11.5} tone="ink" numberOfLines={1}>Open seat: {roleTitle}</Tx> : null}
            <Tx s={13} w={500}>Open project →</Tx>
          </View>
        ) : null}
      </Pressable>
    </Animated.View>
  );
}

/** Each card's own small drift and tilt, kept within a few pixels and about a degree. */
const slotJitter = (id: string) => ({ dx: Math.round(jitter(id, 1) * 22), dy: Math.round(jitter(id, 2) * 22), dr: jitter(id, 3) * 1.4 });

function Cta({ label, primary, disabled, onPress }: { label: string; primary?: boolean; disabled?: boolean; onPress: () => void }) {
  const [hov, setHov] = useState(false);
  return (
    <Pressable accessibilityRole="button" {...({ dataSet: { asm: 'cta' } } as object)} disabled={disabled} onPress={onPress} onHoverIn={() => setHov(true)} onHoverOut={() => setHov(false)}
      style={{ height: 68, paddingHorizontal: 38, borderRadius: 14, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: primary ? colors.ink : LINE, backgroundColor: primary ? colors.ink : colors.surface,
        transform: [{ scale: hov && !REDUCED ? 1.03 : 1 }], ...(REDUCED ? {} : { transitionProperty: 'transform', transitionDuration: '150ms' }) } as never}>
      <Tx s={21} w={500} tone={primary ? 'white' : 'ink'} lh={1}>{label}</Tx>
    </Pressable>
  );
}

/** One looping line of real activity, drifting left at about 26px a second. Pauses on hover; still (and centred) for reduced motion. */
function Ticker({ items, width }: { items: { id: string; name: string; text: string; at?: string }[]; width: number }) {
  const row = (key: string) => items.map((a) => (
    <View key={`${key}${a.id}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginRight: 56, flexShrink: 0 } as never}>
      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: colors.live }} />
      <Tx s={13.5} tone="ink2"><Tx s={13.5} w={600}>{a.name}</Tx> {a.text}{a.at ? ` · ${timeAgo(a.at)}` : ''}</Tx>
    </View>
  ));
  if (REDUCED) return <View style={{ flexDirection: 'row', gap: 36, justifyContent: 'center', flexWrap: 'wrap' }}>{items.map((a) => (
    <View key={a.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: colors.live }} /><Tx s={13.5} tone="ink2"><Tx s={13.5} w={600}>{a.name}</Tx> {a.text}{a.at ? ` · ${timeAgo(a.at)}` : ''}</Tx></View>))}</View>;
  // Rough width of one pass; repeat it until it is wider than the window so the loop has no gap.
  const pass = items.reduce((n, a) => n + (a.name.length + a.text.length + (a.at ? 9 : 0)) * 7.4 + 90, 0);
  const reps = Math.max(1, Math.ceil(width / pass));
  const sets = Array.from({ length: reps * 2 }, (_, k) => k);
  return createElement('div', { className: 'asm-tick-wrap', role: 'marquee', 'aria-label': 'Recent activity', style: { overflow: 'hidden', width: '100%', WebkitMaskImage: 'linear-gradient(90deg, transparent, #000 6%, #000 94%, transparent)', maskImage: 'linear-gradient(90deg, transparent, #000 6%, #000 94%, transparent)' } },
    createElement('div', { className: 'asm-tick', style: { display: 'flex', width: 'max-content', animation: `asm-tick ${Math.round((pass * reps) / 26)}s linear infinite`, willChange: 'transform' } },
      sets.map((k) => createElement('div', { key: k, 'aria-hidden': k >= reps ? true : undefined, style: { display: 'flex', flexShrink: 0 } }, row(`${k}-`)))));
}

export function WelcomeWeb({ me, projects, users, picks, busy, onGo }: { me: User; projects: Project[]; users: User[]; picks: StarterPick[]; busy: boolean; onGo: (target?: string) => void }) {
  const { width, height } = useWindowDimensions();
  const first = me.name.split(' ')[0];
  useWelcomeCss();
  const wide = width >= 1200; const mid = width >= 800 && !wide;
  // Fade in over the setup screen so the hand-over is one smooth movement, not a cut.
  const veil = useSharedValue(REDUCED ? 1 : 0);
  useEffect(() => { if (!REDUCED) veil.value = withTiming(1, { duration: 800, easing: Easing.inOut(Easing.ease) }); }, []);
  const veilStyle = useAnimatedStyle(() => ({ opacity: veil.value }));

  // Real projects: the person's own best matches first, then the ones with the most to show.
  const cards = useMemo(() => {
    const pick = new Map(picks.map((s) => [s.project.id, s]));
    const rank = (p: Project) => (pick.has(p.id) ? 10 : 0) + (p.coverUrl ? 3 : 0) + (progressOf(p) != null ? 2 : 0) + (p.recruiting ? 1 : 0) + (p.updates.length ? 1 : 0);
    return projects.filter((p) => p.lifecycle === 'active').sort((a, b) => rank(b) - rank(a)).slice(0, 5).map((p) => ({
      p, match: pick.has(p.id) ? compatibility(me, p, users.filter((u) => p.team.some((t) => t.userId === u.id))).score : undefined, roleTitle: pick.get(p.id)?.role.title ?? p.roles.find((r) => !r.filled)?.title,
    }));
  }, [projects, picks, users, me]);
  const count = wide ? 5 : mid ? 2 : 0;
  const slots = wide ? SLOTS : [{ left: '2.5%', top: '5%', rot: -2 }, { right: '2.5%', bottom: '12%', rot: 1.6 }] as Slot[];
  const cardW = wide ? 250 : 210;

  // Cards float only where they clear the welcome text. Measured once per window size (so nothing jumps afterwards);
  // a card that would touch it is left out, and if none fit the previews sit under the buttons instead.
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  const [hero, setHero] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [plan, setPlan] = useState<{ key: string; show: number[] } | null>(null);
  useEffect(() => {
    const key = `${width}x${height}`;
    if (count === 0) { if (plan?.key !== key) setPlan({ key, show: [] }); return; }
    if (!box || !hero || plan?.key === key) return;
    const GAP = 28; const CH = 170; // card height with its hover details open
    const show = slots.slice(0, count).flatMap((sl, i) => {
      const c = cards[i]; if (!c) return [];
      const { dx, dy } = slotJitter(c.p.id);
      const pct = (v?: string) => (parseFloat(v ?? '0') / 100);
      const x = (sl.left != null ? pct(sl.left) * box.w : box.w - pct(sl.right) * box.w - cardW) + dx;
      const y = (sl.top != null ? pct(sl.top) * box.h : box.h - pct(sl.bottom) * box.h - CH) + dy;
      const hit = x < hero.x + hero.w + GAP && x + cardW > hero.x - GAP && y < hero.y + hero.h + GAP && y + CH > hero.y - GAP;
      const off = x < 8 || x + cardW > box.w - 8;
      return hit || off ? [] : [i];
    });
    setPlan({ key, show });
  }, [box, hero, width, height, count, cards.length]);
  const floating = plan?.key === `${width}x${height}` ? plan.show : [];
  const planned = plan?.key === `${width}x${height}`;

  // Real numbers from the same data the rest of the app shows; a zero is left out rather than shown.
  const stats = useMemo(() => {
    const live = projects.filter((p) => p.lifecycle === 'active');
    const people = new Set<string>(); live.forEach((p) => { people.add(p.ownerId); p.team.forEach((t) => people.add(t.userId)); });
    return [
      { value: projects.length, label: 'Projects' },
      { value: live.filter((p) => !p.shippedAt && (p.stage === 'building' || !!p.sprintStartedAt)).length, label: 'Being built' },
      { value: people.size, label: 'Builders' },
    ].filter((s) => s.value > 0);
  }, [projects]);

  // Real activity only (an update, a launch, a ship, an open seat). Nothing real → no strip.
  const activity = useMemo(() => {
    const items: { id: string; name: string; text: string; at?: string }[] = [];
    for (const p of projects) {
      const u = [...p.updates].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
      if (p.shippedAt) items.push({ id: `${p.id}s`, name: p.name, text: 'shipped', at: p.shippedAt });
      else if (u) items.push({ id: `${p.id}u`, name: p.name, text: 'posted an update', at: u.createdAt });
      else if (p.recruiting && p.roles.some((r) => !r.filled)) items.push({ id: `${p.id}r`, name: p.name, text: `is looking for a ${p.roles.find((r) => !r.filled)!.title}`, at: p.createdAt });
    }
    return items.sort((a, b) => (b.at ?? '').localeCompare(a.at ?? '')).slice(0, wide ? 3 : 1);
  }, [projects, wide]);

  const nameSize = Math.max(88, Math.min(width * 0.115, 190, (width * 0.7) / (Math.max(first.length, 3) * 0.6)));
  const heroDelay = 250;
  const after = 1500 + Math.max(floating.length, 1) * 250;

  return (
    <Animated.View style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.bg }, veilStyle]}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, minHeight: height }} showsVerticalScrollIndicator={false}>
        <View onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })} style={{ flex: 1, minHeight: height, alignItems: 'center', justifyContent: 'center', paddingVertical: 96, paddingHorizontal: 28 }}>
          <Rise delay={heroDelay} from={12} style={{ position: 'absolute', top: 30 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <BrandMark size={44} />
              <Tx s={21} w={600}>Assembly</Tx>
            </View>
          </Rise>

          {floating.map((i, n) => { const c = cards[i]; return <FloatCard key={c.p.id} p={c.p} i={i} w={cardW} slot={slots[i]} match={c.match} roleTitle={c.roleTitle} delay={1300 + n * 250} onOpen={() => onGo(`/project/${c.p.id}`)} />; })}

          <View onLayout={(e) => { const l = e.nativeEvent.layout; setHero({ x: l.x, y: l.y, w: l.width, h: l.height }); }} style={{ alignItems: 'center', gap: 18, maxWidth: 900 }}>
            <Rise delay={heroDelay + 150} from={16}><Tx mono s={13} tone="ink3" ls={2.2}>YOUR NEXT CHAPTER STARTS HERE</Tx></Rise>
            <View style={{ alignItems: 'center' }}>
              <Rise delay={heroDelay + 350} from={34}><Tx s={Math.round(nameSize * 0.36)} w={500} tone="ink2" lh={1.2}>Welcome,</Tx></Rise>
              <Rise delay={heroDelay + 550} from={56}><Tx s={Math.round(nameSize)} w={600} lh={1.02} ls={-nameSize * 0.02}>{first}.</Tx></Rise>
            </View>
            <Rise delay={heroDelay + 900} from={24}><Tx s={wide ? 23 : 20} tone="ink2" style={{ textAlign: 'center', maxWidth: wide ? 640 : 480 }}>Find your next project. Meet your next team. Build something real.</Tx></Rise>
            <Rise delay={heroDelay + 1100} from={24} style={{ marginTop: 14 }}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14, justifyContent: 'center' }}>
                <Cta primary label={busy ? 'One moment…' : 'Explore projects →'} disabled={busy} onPress={() => onGo()} />
                <Cta label="Start a project" disabled={busy} onPress={() => onGo('/create')} />
              </View>
            </Rise>
            {stats.length ? (
              <Rise delay={heroDelay + 1300} from={20} style={{ marginTop: 34 }}>
                <View style={{ flexDirection: 'row', gap: wide ? 72 : 36, justifyContent: 'center' }}>
                  {stats.map((s, i) => <Stat key={s.label} value={s.value} label={s.label} delay={heroDelay + 1500 + i * 150} />)}
                </View>
              </Rise>
            ) : null}
          </View>

          {/* Phones and narrow windows: no floating cards, one or two compact previews under the buttons. */}
          {planned && floating.length === 0 && cards.length ? (
            <View style={{ marginTop: 36, gap: 12, width: '100%', maxWidth: 420 }}>
              {cards.slice(0, 2).map((c, i) => <FloatCard key={c.p.id} p={c.p} i={i} w={420} match={c.match} roleTitle={c.roleTitle} delay={after - 600 + i * 250} onOpen={() => onGo(`/project/${c.p.id}`)} />)}
            </View>
          ) : null}

          {activity.length ? (
            <Rise delay={after + 300} from={10} style={{ position: 'absolute', bottom: 26, left: 24, right: 24 }}>
              <Ticker items={activity} width={width} />
            </Rise>
          ) : null}
        </View>
      </ScrollView>
    </Animated.View>
  );
}
