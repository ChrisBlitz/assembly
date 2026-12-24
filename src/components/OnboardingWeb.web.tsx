import { router } from 'expo-router';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { createElement, useEffect, useMemo, useRef, useState, type ComponentProps } from 'react';
import { Pressable, ScrollView, TextInput, View, useWindowDimensions } from 'react-native';
import { BrandMark } from '@/components/BrandMark';
import { GithubConnect } from '@/components/GithubConnect';
import { ProfilePreview } from '@/components/CreateSide';
import { WelcomeWeb } from '@/components/WelcomeWeb';
import { Btn, Card, Chip, Meta, Tx, Up } from '@/components/web/ui';
import { track } from '@/lib/activation';
import { Alert } from '@/lib/alert';
import { CATEGORIES } from '@/lib/categories';
import { friendlyMessage } from '@/lib/errors';
import { COUNTRIES, LANGUAGES, TIMEZONES, deviceTimezone, tzLabel } from '@/lib/geo';
import { warn } from '@/lib/haptics';
import { compatibility } from '@/lib/teamCompat';
import { pickStarters } from '@/lib/starterPicks';
import { actions, useStore } from '@/lib/store';
import { colors } from '@/theme';
import { WEB_EXTRA } from '@/theme/webTokens';
import { setPageZoom } from '@/lib/pageZoom';
import { useGithubCapability } from '@/lib/authProviders';
import { githubReadRows } from '@/lib/githubCopy';
import { useGithubAccount } from '@/lib/githubAuth';
import type { Category, ExperienceLevel } from '@/types';

const STEPS = ['Account', 'Skills', 'Experience', 'Availability', 'Interests', 'Profile', 'Verify GitHub', 'Starter matches'];
const LAST = STEPS.length;
/** The nine categories projects are filed under come first (they drive matching); the rest are common things people care about. Anyone can type their own. */
const TOPICS = [...CATEGORIES, 'Open source', 'Design', 'Productivity', 'Hardware', 'Robotics', 'Security', 'Data', 'Music', 'Sports', 'Food', 'Travel', 'Art', 'Creator tools', 'E-commerce', 'Nonprofit', 'Web3', 'Local-first'] as string[];
const SKILLS = ['React', 'TypeScript', 'JavaScript', 'Next.js', 'Node.js', 'PostgreSQL', 'SQL', 'Figma', 'Python', 'FastAPI', 'Swift', 'Kotlin', 'React Native', 'Go', 'Rust', 'Java', 'C++', 'Tailwind', 'GraphQL', 'Docker', 'Machine Learning'];
const LEVELS: { key: ExperienceLevel; title: string; hint: string }[] = [
  { key: 'Beginner', title: 'Beginner', hint: 'Coursework and small projects' },
  { key: 'Intermediate', title: 'Intermediate', hint: 'Shipped something with others' },
  { key: 'Advanced', title: 'Advanced', hint: 'Led or owned a product' },
];


/** Honour the operating system's "reduce motion" setting: no slides, no fades, no hover growth. */
// Each language shown in its own script: big, recognisable, and it fills the tile.
const NATIVE: Record<string, string> = { English: 'English', Hindi: 'हिन्दी', Spanish: 'Español', Mandarin: '中文', French: 'Français', Arabic: 'العربية', Portuguese: 'Português', German: 'Deutsch', Japanese: '日本語', Korean: '한국어', Russian: 'Русский', Bengali: 'বাংলা', Urdu: 'اردو', Turkish: 'Türkçe', Italian: 'Italiano', Indonesian: 'Bahasa', Swahili: 'Kiswahili' };
const REDUCED = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const EASE = Easing.inOut(Easing.ease);
/** 150ms colour / border / grow transitions for anything you can pick or type into. */
const QUICK = (REDUCED ? {} : { transitionProperty: 'background-color, border-color, transform', transitionDuration: '150ms', transitionTimingFunction: 'ease-in-out' }) as object;
/** One tappable suggestion under a field. */
const SUG = (name: string, onPick: () => void) => <Pressable key={name} accessibilityRole="button" accessibilityLabel={`Use ${name}`} onPress={onPick} style={(st) => [{ minHeight: 30, paddingHorizontal: 12, paddingVertical: 4, borderRadius: 8, borderWidth: 1, borderColor: WEB_EXTRA.borderStrong, backgroundColor: colors.surface, justifyContent: 'center' }, QUICK, grow(!!(st as { hovered?: boolean }).hovered)]}><Tx s={13}>{name}</Tx></Pressable>;
const grow = (hovered: boolean) => (hovered && !REDUCED ? { transform: [{ scale: 1.01 }] } : null);

/** The number on screen eases to its new value in 180ms (instantly for reduced motion). */
function useTween(target: number) {
  const [n, setN] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    if (REDUCED) return;
    const a = from.current; const t0 = performance.now(); let raf = 0;
    const tick = (now: number) => { const k = Math.min(1, (now - t0) / 180); const v = Math.round(a + (target - a) * k); setN(v); from.current = v; if (k < 1) raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  return REDUCED ? target : n;
}
/** Matches typed text to an existing option ignoring case, so "react" picks "React" instead of adding a twin. */
const canon = (pool: string[], v: string) => pool.find((x) => x.toLowerCase() === v.toLowerCase()) ?? v;
const tidy = (v: string) => v.trim().replace(/\s+/g, ' ');
const MAX_PICKS = 20;
import { resolveTag, tagSuggestions, type TagKind } from '@/lib/tagCheck';
import { HANDLE_MAX, handleProblem, normalizeHandle } from '@/lib/handle';
import { suggestTag } from '@/lib/suggestTag';
import { MAJORS, UNIVERSITIES, expandAbbreviation, loadUniversities, suggest } from '@/lib/education';
const STEP_KEY = 'assembly.onboarding.step';

/** A text box whose border eases to the focus colour in 150ms. Same props as TextInput. */
function FocusInput({ style, onFocus, onBlur, ...rest }: ComponentProps<typeof TextInput>) {
  const [focused, setFocused] = useState(false);
  return <TextInput {...rest} onFocus={(e) => { setFocused(true); onFocus?.(e); }} onBlur={(e) => { setFocused(false); onBlur?.(e); }} style={[style, QUICK, focused ? { borderColor: colors.ink } : null] as never} />;
}

const INPUT = { height: 44, borderWidth: 1, borderColor: WEB_EXTRA.borderStrong, borderRadius: 10, backgroundColor: colors.surface, paddingHorizontal: 16, fontFamily: 'Geist_400Regular', fontSize: 15, color: colors.ink } as const;

const BIGINPUT = { height: 60, borderWidth: 1, borderColor: WEB_EXTRA.borderStrong, borderRadius: 14, backgroundColor: colors.surface, paddingHorizontal: 22, fontFamily: 'Geist_400Regular', fontSize: 19, color: colors.ink } as const;
/** Every option is the same size: a grid of equal cells (at least 200px wide, 72px tall) that fills the width. */
const GRID = { flex: 1, display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gridAutoRows: '72px', gap: 12, alignContent: 'start' } as never;
const BIGCHIP = (on: boolean) => ({ paddingHorizontal: 20, borderRadius: 14, borderWidth: 1, borderColor: on ? colors.ink : WEB_EXTRA.borderStrong, backgroundColor: on ? colors.ink : colors.surface, justifyContent: 'center' }) as const;

/** "N selected" with a Clear link, sitting inside the search box. */
/** Under a skill or interest box: the matching entries from our list, and (if what was typed is not on it) the reason plus a way to suggest it. */
function TagHelp({ kind, hits, error, typed, onPick }: { kind: TagKind; hits: string[]; error?: { reason: string; suggestable?: boolean }; typed: string; onPick: (n: string) => void }) {
  const [sent, setSent] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const send = async () => { try { await suggestTag(kind, typed, '/onboarding'); setSent(typed.trim()); setFailed(false); } catch { setFailed(true); } };
  return (
    <View style={{ gap: 8, marginTop: -6 }}>
      {hits.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{hits.map((n) => SUG(n, () => onPick(n)))}</View> : null}
      {error ? (
        <View accessibilityRole="alert" style={{ gap: 6 }}>
          <Tx s={13} tone="red">{error.reason}</Tx>
          {error.suggestable && typed.trim() ? (sent === typed.trim() ? <Tx s={13} tone="ink2">Thanks, we’ll review “{sent}”.</Tx> : <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}><Btn size="sm" onPress={send}>{`Suggest “${typed.trim().slice(0, 30)}”`}</Btn>{failed ? <Tx s={12.5} tone="red">Couldn’t send that. Try again later.</Tx> : null}</View>) : null}
        </View>
      ) : null}
    </View>
  );
}

function Picked({ n, onClear }: { n: number; onClear: () => void }) {
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', right: 20, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
      <Meta tone={n >= MAX_PICKS ? 'or' : 'ink3'}>{n} selected{n >= MAX_PICKS ? ' (max)' : ''}</Meta>
      {n ? <Pressable accessibilityRole="button" accessibilityLabel="Clear selection" onPress={onClear} hitSlop={8}><Tx s={13} w={500}>Clear</Tx></Pressable> : null}
    </View>
  );
}

function Title({ n, children, sub }: { n: number; children: string; sub?: string }) {
  return (
    <View style={{ gap: 8 }}>
      <Up>Step {n} of {LAST}</Up>
      <Tx s={52} serif lh={1.1}>{children}</Tx>
      {sub ? <Tx s={16} tone="ink2" lh={1.5}>{sub}</Tx> : null}
    </View>
  );
}

/** Weekly hours as a track you click or drag along: 1 to 30 hours. A real range input sits invisibly over the track, so dragging, clicking and the arrow keys all work natively. */
function HoursNumber({ value }: { value: number }) { const n = useTween(value); return <Tx s={160} serif lh={1}>{n}</Tx>; }

function HoursSlider({ value, onChange, big }: { value: number; onChange: (h: number) => void; big?: boolean }) {
  const hours = Number.isFinite(value) ? Math.max(1, Math.min(30, Math.round(value))) : 8;
  const pct = ((hours - 1) / 29) * 100;
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ gap: 10 }}>
      {big ? null : <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}><Tx s={16} w={600}>Weekly availability</Tx><Tx s={18} w={600} mono>{hours} h</Tx></View>}
      <View style={{ height: big ? 36 : 20, justifyContent: 'center' }}>
        <View style={{ height: big ? 10 : 6, borderRadius: 5, backgroundColor: colors.raised }}><View style={{ height: big ? 10 : 6, borderRadius: 5, backgroundColor: colors.ink, width: `${pct}%` }} /></View>
        <View pointerEvents="none" style={{ position: 'absolute', top: big ? 3 : 1, left: `${pct}%`, marginLeft: big ? -15 : -9, width: big ? 30 : 18, height: big ? 30 : 18, borderRadius: 15, backgroundColor: colors.ink, borderWidth: big ? 5 : 3, borderColor: colors.bg, boxShadow: focused ? `0 0 0 3px ${colors.ink}55` : 'none' } as never} />
        {createElement('input', {
          type: 'range', min: 1, max: 30, step: 1, value: hours, 'aria-label': 'Weekly availability in hours', onFocus: () => setFocused(true), onBlur: () => setFocused(false),
          onChange: (e: { target: { value: string } }) => { const n = Number(e.target.value); if (Number.isFinite(n)) onChange(Math.max(1, Math.min(30, Math.round(n)))); },
          style: { position: 'absolute', left: 0, top: 0, width: '100%', height: '100%', margin: 0, opacity: 0, cursor: 'pointer' },
        })}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Meta>1 h</Meta><Meta>15 h</Meta><Meta>30 h</Meta></View>
    </View>
  );
}

export function OnboardingWeb() {
  const me = useStore((s) => s.me);
  const projects = useStore((s) => s.projects);
  const applications = useStore((s) => s.applications);
  const users = useStore((s) => s.users);
  // The website's GitHub connection leaves the page and comes back, so the step is remembered (only from step 6 on, once everything before it is saved).
  const [step, setStep] = useState(() => { try { return window.sessionStorage.getItem(STEP_KEY) === '6' ? 6 : 1; } catch { return 1; } }); // 0 is the account, which exists by the time you're here
  useEffect(() => { try { if (step === 6) window.sessionStorage.setItem(STEP_KEY, '6'); else window.sessionStorage.removeItem(STEP_KEY); } catch { /* storage blocked: nothing to remember */ } }, [step]);
  const { width: winW } = useWindowDimensions();
  const narrow = winW < 1180; const tight = winW < 960;
  useEffect(() => { setPageZoom(false); return () => setPageZoom(true); }, []); // the setup flow is laid out for the full window
  // Page transitions: the current page slides out (110ms), the next slides in from the other side (140ms). All answers live in
  // this component, so they survive going back and forward. `moving` blocks a second tap until the page has settled.
  const slideX = useSharedValue(0);
  const slideY = useSharedValue(0);
  const fade = useSharedValue(1);
  const moving = useRef(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => { timers.current.forEach(clearTimeout); }, []);
  const pageStyle = useAnimatedStyle(() => ({ opacity: fade.value, transform: [{ translateX: slideX.value }, { translateY: slideY.value }] }));
  const go = (to: number) => {
    if (moving.current || to === step) return;
    if (REDUCED) { setStep(to); return; }
    moving.current = true;
    const dir = to > step ? 1 : -1;
    if (to === LAST - 1) {
      // The final screen fades up into place (10px, 300ms).
      fade.value = withTiming(0, { duration: 110, easing: EASE });
      timers.current.push(setTimeout(() => { setStep(to); slideX.value = 0; slideY.value = 10; fade.value = withTiming(1, { duration: 300, easing: EASE }); slideY.value = withTiming(0, { duration: 300, easing: EASE }); timers.current.push(setTimeout(() => { moving.current = false; }, 300)); }, 110));
      return;
    }
    fade.value = withTiming(0, { duration: 110, easing: EASE });
    slideX.value = withTiming(-dir * 28, { duration: 110, easing: EASE });
    timers.current.push(setTimeout(() => {
      setStep(to); slideY.value = 0; slideX.value = dir * 28;
      fade.value = withTiming(1, { duration: 140, easing: EASE });
      slideX.value = withTiming(0, { duration: 140, easing: EASE });
      timers.current.push(setTimeout(() => { moving.current = false; }, 140));
    }, 110));
  };
  const [skills, setSkills] = useState<string[]>(me.skills);
  const [q, setQ] = useState('');
  const [level, setLevel] = useState<ExperienceLevel>(me.experience === 'Any' ? 'Intermediate' : me.experience);
  const [hours, setHours] = useState(me.weeklyHours || 8);
  const [interests, setInterests] = useState<string[]>(me.interests);
  const [iq, setIq] = useState('');
  const [headline, setHeadline] = useState(me.headline ?? '');
  const [handle, setHandle] = useState(me.handle ?? ''); const [handleErr, setHandleErr] = useState<string | null>(null);
  const [bio, setBio] = useState(me.bio ?? '');
  const [busy, setBusy] = useState(false);
  const [zone, setZone] = useState<string | undefined>(me.timezone ?? deviceTimezone());
  const [zoneOpen, setZoneOpen] = useState(false);
  const [country, setCountry] = useState(me.country ?? '');
  const [languages, setLanguages] = useState<string[]>(me.languages.length ? me.languages : ['English']);
  const [lq, setLq] = useState('');
  const allLanguages = useMemo(() => [...LANGUAGES, ...languages.filter((l) => !LANGUAGES.includes(l))], [languages]);
  const addLanguage = () => { const v = canon(allLanguages, tidy(lq).replace(/^./, (c) => c.toUpperCase())); if (v && v.length <= 30 && languages.length < MAX_PICKS && !languages.some((x) => x.toLowerCase() === v.toLowerCase())) setLanguages([...languages, v]); setLq(''); };
  const [university, setUniversity] = useState(me.university ?? '');
  const [degree, setDegree] = useState(me.degree ?? '');
  const countryHits = useMemo(() => { const t = country.trim().toLowerCase(); return t && !COUNTRIES.some((c) => c.name.toLowerCase() === t) ? COUNTRIES.filter((c) => c.name.toLowerCase().includes(t)).slice(0, 5) : []; }, [country]);
  const [allUnis, setAllUnis] = useState(UNIVERSITIES);
  useEffect(() => { let on = true; loadUniversities().then((l) => { if (on) setAllUnis(l); }); return () => { on = false; }; }, []);
  const uniHits = useMemo(() => { const v = university.trim(); return v && !allUnis.some(([n]) => n.toLowerCase() === v.toLowerCase()) ? suggest(allUnis, v) : []; }, [university, allUnis]);
  const degreeHits = useMemo(() => { const v = degree.trim(); return v && !MAJORS.some(([n]) => n.toLowerCase() === v.toLowerCase()) ? suggest(MAJORS, v) : []; }, [degree]);
  const zones = useMemo(() => (zone && !TIMEZONES.some((t) => t.id === zone) ? [{ id: zone, label: zone.split('/').pop()!.replace(/_/g, ' ') }, ...TIMEZONES] : TIMEZONES), [zone]);
  const picks = useMemo(() => pickStarters(projects, me, applications), [projects, me, applications]);

  const toggle = <T,>(l: T[], set: (v: T[]) => void, v: T) => set(l.includes(v) ? l.filter((x) => x !== v) : [...l, v]);
  const shown = useMemo(() => [...new Set([...skills, ...SKILLS])].filter((s) => s.toLowerCase().includes(q.trim().toLowerCase())), [skills, q]);
  const shownInterests = useMemo(() => [...new Set([...interests, ...TOPICS])].filter((t) => t.toLowerCase().includes(iq.trim().toLowerCase())), [interests, iq]);
  const [tagErr, setTagErr] = useState<{ skill?: { reason: string; suggestable?: boolean }; interest?: { reason: string; suggestable?: boolean } }>({});
  const skillHits = useMemo(() => tagSuggestions('skill', q, SKILLS, skills), [q, skills]);
  const interestHits = useMemo(() => tagSuggestions('interest', iq, TOPICS, interests), [iq, interests]);
  const addInterest = (pick?: string) => {
    const text = pick ?? iq;
    if (!text.trim()) return;
    let r = resolveTag('interest', text, [...interests, ...TOPICS]);
    if (!r.ok && !pick && r.suggestable && interestHits[0]) r = { ok: true, value: interestHits[0] };   // Enter takes the top suggestion
    if (!r.ok) { setTagErr((e) => ({ ...e, interest: r })); return; }
    if (!interests.some((x) => x.toLowerCase() === r.value.toLowerCase()) && interests.length < MAX_PICKS) setInterests([...interests, r.value]);
    setTagErr((e) => ({ ...e, interest: undefined })); setIq('');
  };
  const addCustom = (pick?: string) => {
    const text = pick ?? q;
    if (!text.trim()) return;
    let r = resolveTag('skill', text, [...skills, ...SKILLS]);
    if (!r.ok && !pick && r.suggestable && skillHits[0]) r = { ok: true, value: skillHits[0] };
    if (!r.ok) { setTagErr((e) => ({ ...e, skill: r })); return; }
    if (!skills.some((x) => x.toLowerCase() === r.value.toLowerCase()) && skills.length < MAX_PICKS) setSkills([...skills, r.value]);
    setTagErr((e) => ({ ...e, skill: undefined })); setQ('');
  };

  // Leaving with unsaved answers asks first (the browser's own prompt). Saving at the Profile step clears it.
  const dirty = useRef(false); const first = useRef(true);
  useEffect(() => { if (first.current) { first.current = false; return; } dirty.current = true; }, [skills, level, hours, interests, headline, bio, zone, country, languages, university, degree]);
  useEffect(() => {
    if (step >= 7) return;
    const warnLeave = (e: BeforeUnloadEvent) => { if (dirty.current) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', warnLeave);
    return () => window.removeEventListener('beforeunload', warnLeave);
  }, [step]);
  const gh = useGithubAccount(me.id);
  const githubOn = useGithubCapability('connect'); const githubVerify = useGithubCapability('verify'); const githubSync = useGithubCapability('sync');   // off: the step stays (so the flow and numbering are unchanged) but says plainly there is nothing to connect yet
  const save = async () => {
    const newHandle = normalizeHandle(handle);
    const hp = newHandle !== me.handle ? handleProblem(newHandle) : null;
    if (hp) { warn(); setHandleErr(hp); return; }
    setBusy(true);
    try {
      await actions.updateMe({ ...(newHandle !== me.handle ? { handle: newHandle } : {}), interests: interests as Category[], skills, timezone: zone ?? me.timezone, country: COUNTRIES.find((c) => c.name.toLowerCase() === country.trim().toLowerCase())?.name, languages: languages.length ? languages : ['English'], university: university.trim(), degree: degree.trim(), experience: level, weeklyHours: hours, headline: headline.trim(), bio: bio.trim() });
      dirty.current = false;
      go(6);
    } catch (e) { warn(); const m = friendlyMessage(e); if (/handle is already taken/i.test(m)) setHandleErr(m); else Alert.alert('Couldn’t save', m); } finally { setBusy(false); }
  };
  const finish = async (target?: string) => {
    setBusy(true);
    try {
      await actions.updateMe({ onboarded: true });
      try { window.sessionStorage.removeItem(STEP_KEY); } catch { /* ignore */ }
      track(me.id, 'onboarding_completed');
      router.replace('/');
      if (target) setTimeout(() => router.push(target as never), 350);
    } catch (e) { warn(); Alert.alert('Something went wrong', friendlyMessage(e)); setBusy(false); }
  };

  const nav = (next: string | null, onNext: () => void, label = 'Continue') => (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 'auto', paddingTop: 16, paddingBottom: 12, position: 'sticky', bottom: 0, zIndex: 2, backgroundColor: colors.bg } as never}>
      <Pressable accessibilityRole="button" onPress={() => go(Math.max(1, step - 1))} style={{ opacity: step === 1 ? 0 : 1 }} disabled={step === 1}><Tx s={14} w={500}>‹  Back</Tx></Pressable>
      {next ? <Tx s={14} tone="ink3">{next}</Tx> : null}
      <Btn soft kind="primary" size="lg" disabled={busy} onPress={onNext}>{label}</Btn>
    </View>
  );

  const layout = (
    <View style={{ flex: 1, flexDirection: 'row', backgroundColor: colors.bg }}>
      <View style={{ width: tight ? 240 : 360, backgroundColor: WEB_EXTRA.sunken, borderRightWidth: 1, borderRightColor: colors.line, padding: tight ? 20 : 28, justifyContent: 'space-between' }}>
        <View style={{ gap: 6 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 24 }}>
            <BrandMark size={34} />
            <Tx s={17} w={600}>Assembly</Tx>
          </View>
          <Up style={{ marginBottom: 8 }}>Set up your builder profile</Up>
          {STEPS.map((stepLabel, i) => { const label = !githubOn && stepLabel === 'Verify GitHub' ? 'GitHub' : stepLabel; return (
            <View key={label} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 }}>
              <View style={{ width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: i < step ? colors.ink : 'transparent', borderWidth: 1, borderColor: i < step ? colors.ink : i === step ? colors.ink : WEB_EXTRA.borderStrong, ...(QUICK as object), ...(REDUCED ? {} : { transitionDuration: '250ms' }) }}>
                <Tx s={12} w={600} tone={i < step ? 'white' : i === step ? 'ink' : 'ink3'} lh={1}>{i < step ? '✓' : String(i + 1)}</Tx>
              </View>
              <Tx s={14.5} w={i === step ? 600 : 400} tone={i === step ? 'ink' : i < step ? 'ink' : 'ink3'} style={{ flex: 1 }}>{label}</Tx>
              {i === 6 && githubOn ? <Chip tone="setup">Recommended</Chip> : null}
            </View>
          ); })}
        </View>
        <View />
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexDirection: 'row', gap: 64, paddingHorizontal: tight ? 28 : 64, paddingVertical: 36, minHeight: '100%' }} keyboardShouldPersistTaps="handled">
        <View style={{ flex: 1, maxWidth: 960, minWidth: 0 }}>
          <Animated.View style={[{ flex: 1, gap: 24 }, pageStyle]}>
          {step === 1 ? (<>
            <Title n={2}>What can you build?</Title>
            <View style={{ gap: 16, flex: 1 }}>
              <Tx s={13.5} tone="ink3" style={{ marginBottom: -6 }}>Pick from the list, or start typing and choose a match.</Tx>
              <View style={{ justifyContent: 'center' }}>
                <FocusInput value={q} onChangeText={(v) => { setQ(v); if (tagErr.skill) setTagErr((e) => ({ ...e, skill: undefined })); }} onSubmitEditing={() => addCustom()} placeholder="Search skills" placeholderTextColor={colors.faint} accessibilityLabel="Search skills" style={{ ...BIGINPUT, paddingRight: 190 } as never} />
                <Picked n={skills.length} onClear={() => setSkills([])} />
              </View>
              <TagHelp kind="skill" hits={skillHits} error={tagErr.skill} typed={q} onPick={(n) => addCustom(n)} />
              <View style={GRID}>
                {shown.map((sk) => { const on = skills.includes(sk); return (
                  <Pressable key={sk} accessibilityRole="button" aria-pressed={on} onPress={() => toggle(skills, setSkills, sk)} style={(st) => [BIGCHIP(on), QUICK, grow(!!(st as { hovered?: boolean }).hovered)]}>
                    <Tx s={18} tone={on ? 'white' : 'ink'}>{on ? '✓ ' : ''}{sk}</Tx>
                  </Pressable>); })}
              </View>
            </View>
            {nav(null, () => go(2))}
          </>) : null}

          {step === 2 ? (<>
            <Title n={3}>How experienced are you?</Title>
            <View style={{ flex: 1, gap: 16, minHeight: 300 }}>
              {LEVELS.map((l, n) => { const on = level === l.key; return (
                <Pressable key={l.key} accessibilityRole="radio" accessibilityLabel={`${l.title}. ${l.hint}`} aria-checked={on} onPress={() => setLevel(l.key)}
                  style={(st) => [{ flex: 1, minHeight: 88, paddingHorizontal: 36, flexDirection: 'row', alignItems: 'center', gap: 32, borderRadius: 16, borderWidth: 1, borderColor: on ? colors.ink : WEB_EXTRA.borderStrong, backgroundColor: on ? colors.ink : colors.surface }, QUICK, grow(!!(st as { hovered?: boolean }).hovered)]}>
                  <Tx s={13} mono tone={on ? 'white' : 'ink3'}>{String(n + 1).padStart(2, '0')}</Tx>
                  <Tx s={38} serif tone={on ? 'white' : 'ink'} style={{ flex: 1 }}>{l.title}</Tx><Tx s={17} tone={on ? 'white' : 'ink2'} style={{ flex: 1.2 }}>{l.hint}</Tx><Tx s={20} w={600} tone={on ? 'white' : 'ink3'}>{on ? '✓' : ''}</Tx>
                </Pressable>); })}
            </View>
            {nav(null, () => go(3))}
          </>) : null}

          {step === 3 ? (<>
            <Title n={4}>How many hours a week?</Title>
            <View style={{ flex: 1, justifyContent: 'center', gap: 36, minHeight: 280 }}>
              <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 16 }}><HoursNumber value={hours} /><Tx s={32} serif tone="ink3">{hours === 1 ? 'hour a week' : 'hours a week'}</Tx></View>
              <View style={{ gap: 12 }}><HoursSlider big value={hours} onChange={setHours} /><Tx s={14} tone="ink3">Use the arrow keys to fine-tune. You can change this any time from your profile.</Tx></View>
            </View>
            {nav(null, () => go(4))}
          </>) : null}

          {step === 4 ? (<>
            <Title n={5}>What do you care about?</Title>
            <View style={{ gap: 16, flex: 1 }}>
              <Tx s={13.5} tone="ink3" style={{ marginBottom: -6 }}>Pick from the list, or start typing and choose a match.</Tx>
              <View style={{ justifyContent: 'center' }}>
                <FocusInput value={iq} onChangeText={(v) => { setIq(v); if (tagErr.interest) setTagErr((e) => ({ ...e, interest: undefined })); }} onSubmitEditing={() => addInterest()} placeholder="Search interests" placeholderTextColor={colors.faint} accessibilityLabel="Search interests" style={{ ...BIGINPUT, paddingRight: 190 } as never} />
                <Picked n={interests.length} onClear={() => setInterests([])} />
              </View>
              <TagHelp kind="interest" hits={interestHits} error={tagErr.interest} typed={iq} onPick={(n) => addInterest(n)} />
              <View style={GRID}>
                {shownInterests.map((t) => { const on = interests.includes(t); return (
                  <Pressable key={t} accessibilityRole="button" aria-pressed={on} onPress={() => toggle(interests, setInterests, t)} style={(st) => [BIGCHIP(on), QUICK, grow(!!(st as { hovered?: boolean }).hovered)]}>
                    <Tx s={18} tone={on ? 'white' : 'ink'}>{on ? '✓ ' : ''}{t}</Tx>
                  </Pressable>); })}
              </View>
            </View>
            {nav(null, () => go(5))}
          </>) : null}

          {step === 5 ? (<>
            <Title n={6}>Tell teams who you are</Title>
            <View style={{ gap: 6 }}>
              <Tx s={13} w={500}>Your handle</Tx>
              <Tx s={12.5} tone="ink3">Your @name on Assembly. We started you with one from your email address; change it if you like. Letters, numbers and _ only.</Tx>
              <FocusInput value={handle} onChangeText={(v) => { setHandle(v.replace(/\s/g, '')); setHandleErr(null); }} maxLength={HANDLE_MAX + 1} autoCapitalize="none" autoCorrect={false} placeholderTextColor={colors.faint} accessibilityLabel="Your handle" style={{ height: 44, borderWidth: 1, borderColor: handleErr ? colors.danger : WEB_EXTRA.borderStrong, borderRadius: 10, backgroundColor: colors.surface, paddingHorizontal: 16, fontFamily: 'Geist_400Regular', fontSize: 15, color: colors.ink } as never} />
              {handleErr ? <View accessibilityRole="alert"><Tx s={13} tone="red">{handleErr}</Tx></View> : null}
            </View>
            <View style={{ gap: 6 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Tx s={13} w={500}>Headline</Tx><Meta>Optional · {headline.length}/80</Meta></View>
              <Tx s={12.5} tone="ink3">Your role or focus in a few words.</Tx>
              <FocusInput value={headline} onChangeText={setHeadline} maxLength={80} placeholder="e.g. Frontend builder" placeholderTextColor={colors.faint} accessibilityLabel="Headline" style={{ height: 44, borderWidth: 1, borderColor: WEB_EXTRA.borderStrong, borderRadius: 10, backgroundColor: colors.surface, paddingHorizontal: 16, fontFamily: 'Geist_400Regular', fontSize: 15, color: colors.ink } as never} />
            </View>
            <View style={{ gap: 6 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Tx s={13} w={500}>About you</Tx><Meta>Optional · {bio.length}/400</Meta></View>
              <Tx s={12.5} tone="ink3">One or two lines on what you have built, or want to build.</Tx>
              <FocusInput value={bio} onChangeText={setBio} maxLength={400} multiline placeholderTextColor={colors.faint} accessibilityLabel="About you" style={{ minHeight: 84, borderWidth: 1, borderColor: WEB_EXTRA.borderStrong, borderRadius: 10, backgroundColor: colors.surface, padding: 14, textAlignVertical: 'top', fontFamily: 'Geist_400Regular', fontSize: 15, color: colors.ink } as never} />
            </View>
            <View style={{ flexDirection: 'row', gap: 16 }}>
              <View style={{ flex: 1, gap: 6 }}><Tx s={13} w={500}>University <Tx s={12} tone="ink3">· optional</Tx></Tx><FocusInput value={university} onChangeText={setUniversity} onSubmitEditing={() => { if (uniHits[0]) setUniversity(uniHits[0]); }} onBlur={() => { const x = expandAbbreviation(allUnis, university); if (x) setUniversity(x); }} maxLength={80} placeholder="e.g. IIT Bombay" placeholderTextColor={colors.faint} accessibilityLabel="University" style={INPUT as never} />
                {uniHits.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{uniHits.map((n) => SUG(n, () => setUniversity(n)))}</View> : null}</View>
              <View style={{ flex: 1, gap: 6 }}><Tx s={13} w={500}>Degree or major <Tx s={12} tone="ink3">· optional</Tx></Tx><FocusInput value={degree} onChangeText={setDegree} onSubmitEditing={() => { if (degreeHits[0]) setDegree(degreeHits[0]); }} onBlur={() => { const x = expandAbbreviation(MAJORS, degree); if (x) setDegree(x); }} maxLength={80} placeholder="e.g. Electronics" placeholderTextColor={colors.faint} accessibilityLabel="Degree or major" style={INPUT as never} />
                {degreeHits.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{degreeHits.map((n) => SUG(n, () => setDegree(n)))}</View> : null}</View>
            </View>
            <View style={{ flexDirection: 'row', gap: 16 }}>
              <View style={{ flex: 1, gap: 6 }}>
                <Tx s={13} w={500}>Where you are <Tx s={12} tone="ink3">· optional</Tx></Tx>
                <FocusInput value={country} onChangeText={setCountry} placeholder="Country" placeholderTextColor={colors.faint} accessibilityLabel="Country" style={INPUT as never} />
                {countryHits.length ? (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                    {countryHits.map((c) => <Pressable key={c.code} accessibilityRole="button" onPress={() => setCountry(c.name)} style={(st) => [{ height: 30, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: WEB_EXTRA.borderStrong, backgroundColor: colors.surface, justifyContent: 'center' }, QUICK, grow(!!(st as { hovered?: boolean }).hovered)]}><Tx s={13}>{c.name}</Tx></Pressable>)}
                  </View>
                ) : null}
              </View>
              <View style={{ flex: 1, gap: 6 }}>
                <Tx s={13} w={500}>Time zone</Tx>
                <Pressable accessibilityRole="button" accessibilityLabel="Change time zone" onPress={() => setZoneOpen(!zoneOpen)} style={(st) => [INPUT, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, QUICK, grow(!!(st as { hovered?: boolean }).hovered)] as never}>
                  <Tx s={15}>{zone ? tzLabel(zone) : 'Not detected'}</Tx><Tx s={13} tone="ink3">{zoneOpen ? 'Close' : 'Change'}</Tx>
                </Pressable>
              </View>
            </View>
            {zoneOpen ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {zones.map((t) => { const on = zone === t.id; return (
                  <Pressable key={t.id} accessibilityRole="button" aria-pressed={on} onPress={() => { setZone(t.id); setZoneOpen(false); }} style={(st) => [{ height: 30, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: on ? colors.ink : WEB_EXTRA.borderStrong, backgroundColor: on ? colors.ink : colors.surface, justifyContent: 'center' }, QUICK, grow(!!(st as { hovered?: boolean }).hovered)]}><Tx s={13} tone={on ? 'white' : 'ink'}>{t.label}</Tx></Pressable>); })}
              </View>
            ) : null}
            <View style={{ gap: 8, flex: 1, minHeight: 150 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Tx s={13} w={500}>Languages you work in</Tx><Meta>{languages.length} selected</Meta></View>
              {/* Equal cells that share the rest of the page's height. */}
              <View style={{ flex: 1, display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gridAutoRows: 'minmax(56px, 104px)', alignContent: 'start', gap: 10 } as never}>
                {allLanguages.map((l) => { const on = languages.includes(l); const native = NATIVE[l]; return (
                  <Pressable key={l} accessibilityRole="button" accessibilityLabel={l} aria-pressed={on} onPress={() => toggle(languages, setLanguages, l)} style={(st) => [{ paddingHorizontal: 18, borderRadius: 14, borderWidth: 1, borderColor: on ? colors.ink : WEB_EXTRA.borderStrong, backgroundColor: on ? colors.ink : colors.surface, alignItems: 'center', justifyContent: 'center', gap: 6 }, QUICK, grow(!!(st as { hovered?: boolean }).hovered)]}>
                    <Tx s={native ? 30 : 26} w={500} tone={on ? 'white' : 'ink'}>{native ?? l}</Tx>
                    <Tx s={13} tone={on ? 'white' : 'ink3'}>{on ? '✓ ' : ''}{l}</Tx>
                  </Pressable>); })}
                {/* Not on the list? Type it here and press Enter; it joins the grid, already picked. */}
                <FocusInput value={lq} onChangeText={setLq} onSubmitEditing={addLanguage} maxLength={30} placeholder="+ Add language" placeholderTextColor={colors.faint} accessibilityLabel="Add another language" style={{ borderWidth: 1, borderStyle: 'dashed', borderColor: WEB_EXTRA.borderStrong, borderRadius: 12, backgroundColor: 'transparent', paddingHorizontal: 12, textAlign: 'center', fontFamily: 'Geist_400Regular', fontSize: 16, color: colors.ink } as never} />
              </View>
            </View>
            {nav(githubOn ? 'Next: verify GitHub' : 'Next: GitHub', save, busy ? 'Saving…' : 'Continue')}
          </>) : null}

          {step === 6 && !githubOn && !gh.data?.login ? (<>
            <Title n={7} sub="Connecting a GitHub account and the verified-work badges are not switched on yet.">Connecting GitHub isn’t available yet</Title>
            <Card pad={36} style={{ gap: 12 }}>
              <Tx s={22}>There is nothing to connect right now, and nothing you need to do.</Tx>
              <Tx s={16} tone="ink3" lh={1.5}>You can add your GitHub username under Settings whenever you like. It is shown on your profile as a link you gave us, not as verified work.</Tx>
            </Card>
          </>) : null}

          {step === 6 && (githubOn || gh.data?.login) ? (<>
            {githubVerify ? <Title n={7} sub="Verified work earns a badge teams trust, and your pull requests count automatically.">Verify your work with GitHub</Title> : <Title n={7} sub="Shows teams the account is yours. Checking your pull requests against GitHub is not available yet.">Connect your GitHub account</Title>}
            <Card pad={36} style={{ flex: 1, gap: 28, minHeight: 420 }}>
              {/* Both lists share rows, so each line sits level with its partner. They are the small print; connecting is the page. */}
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', gap: 48, paddingBottom: 14 }}><View style={{ flex: 1 }}><Up>We read</Up></View><View style={{ flex: 1 }}><Up>We never</Up></View></View>
                {githubReadRows({ verify: githubVerify, sync: githubSync }).map(([yes, no]) => (
                  <View key={yes} style={{ flex: 1, minHeight: 72, flexDirection: 'row', gap: 48, alignItems: 'center', borderTopWidth: 1, borderTopColor: colors.line }}>
                    <View style={{ flex: 1 }}><Tx s={22}>✓  {yes}</Tx></View>
                    <View style={{ flex: 1 }}><Tx s={22}>✕  {no}</Tx></View>
                  </View>
                ))}
              </View>
              <GithubConnect big userId={me.id} />
            </Card>
          </>) : null}

          {step === 6 ? nav('Next: your starter matches', () => go(7), gh.data?.login || !githubOn ? 'Continue' : 'Skip for now') : null}

          </Animated.View>
        </View>

        {narrow ? null : <View><ProfilePreview width={400} name={me.name} level={level.toLowerCase()} skills={skills} hours={hours} interests={interests} headline={headline.trim()} bio={bio.trim()} place={country.trim()} languages={languages} /></View>}
      </ScrollView>
    </View>
  );
  // The last step fades a full-screen welcome in over the setup screen.
  return step === 7 ? <View style={{ flex: 1 }}>{layout}<WelcomeWeb me={me} projects={projects} users={users} picks={picks} busy={busy} onGo={finish} /></View> : layout;
}
