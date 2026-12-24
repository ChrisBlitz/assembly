import { CopilotApplyHelp } from '@/components/CopilotApplyHelp';
import { router, useLocalSearchParams } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Check, Globe, GitBranch, Pencil, Plus, X } from 'lucide-react-native';
import type React from 'react';
import { useEffect, useMemo, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native';
import { Alert } from '@/lib/alert';
import Animated, { FadeInRight, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BackButton } from '@/components/ui/BackButton';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { CoverArt } from '@/components/ui/CoverArt';
import { EmptyState } from '@/components/ui/EmptyState';
import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import { friendlyMessage } from '@/lib/errors';
import { success, warn } from '@/lib/haptics';
import { actions, useStore } from '@/lib/store';
import { colors } from '@/theme';
import { askForPush } from '@/lib/push';
import { wordCount } from '@/lib/blueprint';
import { ANSWER_HOURS } from '@/lib/pipeline';
import { CONTRIBUTION_MAX, hoursFit } from '@/lib/applyHelp';
import { Stepper } from '@/components/project-form/sections';
import { SERIF, usePage, usePageTitle, useBarInset, useShell } from '@/lib/layout';
import { WEB_EXTRA } from '@/theme/webTokens';
import { ApplyAside } from '@/components/detail/ApplyAside';
import { toast } from '@/lib/toast';
import { useTopBarActions } from '@/lib/topBar';

const MAX = 400;
const WEEK1_WORDS = 100;
/** What counts as a real answer. The founder reads these, so one-word replies are not accepted. */
const MIN_NOTE = 40, MIN_CONTRIB = 20, MIN_WEEK_WORDS = 8;
const URL_RE = /^https?:\/\/[^\s/$.?#][^\s/]*\.[^\s/]{2,}(\/\S*)?$/i;
const normalize = (v: string) => (v.trim() && !/^https?:\/\//i.test(v.trim()) ? `https://${v.trim()}` : v.trim());

/**
 * Apply for a role: why you want to join, what you can bring, the hours you can honestly give, your skills and past work,
 * and one small thing you'd get done in your first week. Only the hours and the first-week plan are required.
 */
export default function Apply() {
  const { id, role } = useLocalSearchParams<{ id: string; role?: string }>();
  const insets = useSafeAreaInsets();
  // Browser layout (no-ops on phones): centred page width.
  const head = usePage('detail');
  const { roomy } = useShell();
  const users = useStore((s) => s.users);
  const body = usePage('detail', false);
  const bar = useBarInset('detail');
  const me = useStore((s) => s.me);
  const project = useStore((s) => s.projects.find((p) => p.id === id));
  usePageTitle(project ? `Apply · ${project.name}` : 'Apply');
  const applications = useStore((s) => s.applications);

  const available = (project?.roles ?? []).filter(
    (r) => !r.filled && !applications.some((a) => a.roleId === r.id && a.applicantId === me.id && a.status !== 'expired'),
  );
  const [roleId, setRoleId] = useState<string | undefined>(role ?? available[0]?.id);
  const [message, setMessage] = useState('');
  const [week1, setWeek1] = useState('');
  const [week1Error, setWeek1Error] = useState<string | undefined>();
  const [contribution, setContribution] = useState('');
  const [hours, setHours] = useState<number | null>(null); // null = suggest from profile and role
  const [links, setLinks] = useState<string[]>(me.github ? [me.github] : []);   // links already added, shown as cards
  const [linkDraft, setLinkDraft] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [contribError, setContribError] = useState<string | undefined>();
  const [skillError, setSkillError] = useState<string | undefined>();
  const [linkError, setLinkError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [skillSel, setSkillSel] = useState<string[] | null>(null); // null = use the relevant ones
  const [workSel, setWorkSel] = useState<string[]>([]);
  const [step, setStep] = useState(1); // 1 introduction · 2 what you bring · 3 first week and work · 4 review
  const preview = step === 4;
  // Browser only: a draft kept on this device, the typical week broken into days, and the draft suggestion panel.
  const draftKey = `apply-draft:${me.id}:${id}`;
  const [draftAt, setDraftAt] = useState<number | null>(null);
  const [days, setDays] = useState<number[] | null>(null);
  useEffect(() => {
    if (!roomy) return;
    AsyncStorage.getItem(draftKey).then((raw) => {
      if (!raw) return;
      try {
        const d = JSON.parse(raw) as { message?: string; contribution?: string; week1?: string; hours?: number; days?: number[]; at?: number; roleId?: string; links?: string[]; skillSel?: string[]; workSel?: string[] };
        if (d.message) setMessage(d.message);
        if (d.contribution) setContribution(d.contribution);
        if (d.week1) setWeek1(d.week1);
        if (typeof d.hours === 'number') setHours(d.hours);
        if (Array.isArray(d.days) && d.days.length === 7) setDays(d.days);
        if (d.roleId && !role) setRoleId(d.roleId);
        if (Array.isArray(d.links)) setLinks(d.links.filter((x) => typeof x === 'string').slice(0, 3));
        if (Array.isArray(d.skillSel)) setSkillSel(d.skillSel.filter((x) => typeof x === 'string').slice(0, 5));
        if (Array.isArray(d.workSel)) setWorkSel(d.workSel.filter((x) => typeof x === 'string').slice(0, 3));
        if (d.at) setDraftAt(d.at);
      } catch { /* a draft that can't be read is ignored */ }
    }).catch(() => {});
  }, [roomy, draftKey, role]);
  // Browser: saved as you go, on this device, until you send. (Runs before any early return: hooks must be in the same order every render.)
  const sig = JSON.stringify({ message, contribution, week1, hours, days, roleId, links, skillSel, workSel });
  useEffect(() => {
    if (!roomy || sent || !(message || contribution || week1 || links.length)) return;
    const t = setTimeout(() => {
      const at = Date.now();
      AsyncStorage.setItem(draftKey, JSON.stringify({ message, contribution, week1, hours: hours ?? undefined, days: days ?? undefined, roleId, at, links, skillSel, workSel })).then(() => setDraftAt(at)).catch(() => {});
    }, 600);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, roomy, sent]);
  useTopBarActions(roomy && !sent ? (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }} accessibilityLiveRegion="polite">
      {draftAt ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.live }} /> : null}
      <Text variant="caption" style={{ fontSize: 12.5 }}>{draftAt ? 'Saved just now' : 'Saved as you go'}</Text>
    </View>
  ) : null);
  // Hooks live above the early returns below (React requires the same hooks on every render).
  const relevant = useMemo(() => {
    const r = project?.roles.find((x) => x.id === roleId);
    const wanted = new Set((r?.skills.length ? r.skills : project?.techStack ?? []).map((s) => s.toLowerCase()));
    return me.skills.filter((s) => wanted.has(s.toLowerCase())).slice(0, 3);
  }, [project, roleId, me.skills]);

  const PROMPTS = [['What drew me to this', 'What drew me to this: '], ['Something I have built', 'Something I have built: '], ['What I want to learn', 'What I want to learn: '], ['How I work with others', 'How I work with others: ']] as const;
  const addPrompt = (t: string) => { setMessage((m) => `${m.trim() ? `${m.trim()}\n\n` : ''}${t}`.slice(0, MAX)); setError(undefined); };

  if (!project) {
    return (
      <View className="flex-1 bg-bg px-5" style={{ paddingTop: insets.top + 8 }}>
        <BackButton /><EmptyState icon={Check} title="Project not found" body="It may have been removed." actionLabel="Back" onAction={() => router.back()} />
      </View>
    );
  }
  const current = project.roles.find((r) => r.id === roleId);

  const founder = users.find((u) => u.id === project.ownerId)?.name.split(' ')[0] ?? 'the founder';
  if (sent) {
    return (
      <View className="flex-1 items-center bg-bg px-6" style={{ paddingTop: insets.top + (roomy ? 90 : 60), paddingBottom: insets.bottom }}>
        <Animated.View entering={ZoomIn.duration(350)} className="h-20 w-20 items-center justify-center rounded-full bg-live/10"><Check size={36} color={colors.live} strokeWidth={2.6} /></Animated.View>
        <Text variant="hero" className="mt-6 text-center" style={[SERIF, { fontSize: roomy ? 40 : 30 }]} accessibilityRole="header">Sent to {founder}</Text>
        <Text variant="body" className="mt-2 text-center" style={{ fontSize: 16, maxWidth: 520 }}>Your note for the {current?.title ?? 'role'} role on {project.name} is on its way.</Text>
        <View style={{ width: '100%', maxWidth: 520, borderWidth: 1, borderColor: colors.line, borderRadius: 14, backgroundColor: colors.surface, padding: 20, gap: 8, marginTop: 22 }}>
          <Text variant="label">What happens next</Text>
          <Text variant="body" style={{ fontSize: 15 }}>{founder} reads your note and decides whether to accept.</Text>
          <Text variant="body" style={{ fontSize: 15 }}>You get a notification when they do.</Text>
          <Text variant="body" style={{ fontSize: 15 }}>They have {ANSWER_HOURS} hours to reply. If they don’t, it expires and you’re free to apply again. Until then you can withdraw from your applications.</Text>
        </View>
        <View className="mt-7 w-full flex-row justify-center gap-3" style={{ maxWidth: 520 }}>
          <Button label="View my applications" onPress={() => router.navigate('/applications')} />
          <Button label="Keep exploring" variant="secondary" onPress={() => router.navigate('/discover')} />
        </View>
      </View>
    );
  }

  const chosenSkills = skillSel ?? relevant;
  const pickSkill = (s: string) => setSkillSel((cur) => { const base = cur ?? relevant; return base.includes(s) ? base.filter((x) => x !== s) : base.length < 5 ? [...base, s] : base; });
  const pickWork = (id: string) => setWorkSel((l) => (l.includes(id) ? l.filter((x) => x !== id) : l.length < 3 ? [...l, id] : l));
  const filledLinks = links.map((l) => l.trim()).filter(Boolean).map(normalize);
  const addLink = () => {
    const v = normalize(linkDraft);
    if (!linkDraft.trim()) return;
    if (!URL_RE.test(v)) { warn(); setLinkError('That is not a full web address. Try https://your-site.com'); return; }
    if (links.map(normalize).includes(v)) { setLinkDraft(''); return; }
    if (links.length >= 3) { setLinkError('You can add up to 3 links.'); return; }
    setLinks([...links, v]); setLinkDraft(''); setLinkError(undefined);
  };
  const linkLabel = (u: string) => (/github\.com/i.test(u) ? 'GitHub' : /figma\.com/i.test(u) ? 'Figma' : /linkedin\.com/i.test(u) ? 'LinkedIn' : 'Link');
  const asked = current?.hoursPerWeek ?? project.weeklyHours;
  const myHours = hours ?? Math.max(1, Math.min(80, me.weeklyHours || asked || 5));
  const fit = hoursFit(myHours, asked);
  const week = days ?? Array.from({ length: 7 }, (_, i) => Math.floor(myHours / 7) + (i < myHours % 7 ? 1 : 0));
  const setDay = (i: number, v: number) => { const next = week.map((h, j) => (j === i ? Math.max(0, Math.min(12, v)) : h)); setDays(next); setHours(Math.max(1, next.reduce((a, b) => a + b, 0))); };

  /** Validate, then show the preview. */
  /** What must be true before leaving a step. Sets the message on the field that needs attention. */
  const checkStep = (n: number): boolean => {
    if (n === 1 && message.trim().length < MIN_NOTE) { setError(`Tell ${founder} a little about why you want to join (at least ${MIN_NOTE} characters).`); return false; }
    if (n === 2) {
      let ok = true;
      if (me.skills.length > 0 && chosenSkills.length === 0) { setSkillError('Pick at least one skill you would bring.'); ok = false; }
      if (contribution.trim().length < MIN_CONTRIB) { setContribError(`Say what you could contribute (at least ${MIN_CONTRIB} characters).`); ok = false; }
      return ok;
    }
    if (n === 3) {
      const w = wordCount(week1);
      if (w < MIN_WEEK_WORDS) { setWeek1Error(`Describe one small thing you could finish in your first week (at least ${MIN_WEEK_WORDS} words).`); return false; }
      if (w > WEEK1_WORDS) { setWeek1Error(`That’s ${w} words. The limit is ${WEEK1_WORDS}.`); return false; }
    }
    return true;
  };

  /** Validate, then show the review. */
  const review = () => {
    if (!roleId) return;
    for (const n of [1, 2, 3]) if (!checkStep(n)) { warn(); setStep(n); return; }
    if (linkDraft.trim()) {   // a link typed but not added yet still counts
      const v = normalize(linkDraft);
      if (!URL_RE.test(v)) { warn(); setLinkError('That is not a full web address. Try https://your-site.com'); return; }
      if (links.length < 3 && !links.map(normalize).includes(v)) setLinks([...links, v]);
      setLinkDraft('');
    }
    if (filledLinks.some((l) => !URL_RE.test(l))) { warn(); setLinkError('One of the links doesn’t look valid.'); return; }
    setStep(4);
  };

  const submit = async () => {
    if (!roleId || busy) return;
    const body = `${message.trim()}${filledLinks.length ? `${message.trim() ? '\n\n' : ''}Links:\n${filledLinks.join('\n')}` : ''}`.slice(0, 600);
    const work = (me.pastProjects ?? []).filter((x) => workSel.includes(x.id)).map((x) => ({ name: x.name, role: x.role, year: x.year, summary: x.summary }));
    setBusy(true);
    try {
      await actions.apply({ projectId: project.id, roleId, message: body, contribution: contribution.trim(), skills: chosenSkills, work, week1Proposal: week1.trim(), stakeHours: myHours });
      success();
      AsyncStorage.removeItem(draftKey).catch(() => {});
      setSent(true);
      askForPush(me.id); // now they have a reason to want to hear back
    } catch (e) {
      warn();
      Alert.alert('Couldn’t send application', friendlyMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const serif = roomy ? SERIF : undefined;
  const box = (invalid?: boolean, min = 140) => ({ minHeight: roomy ? min + 50 : min, borderWidth: 1, borderRadius: 14, padding: roomy ? 20 : 16, fontSize: roomy ? 18 : 16, lineHeight: roomy ? 28 : 24, color: colors.ink, backgroundColor: colors.surface, borderColor: invalid ? colors.danger : WEB_EXTRA.borderStrong, fontFamily: 'Geist_400Regular', ...(serif ?? {}) } as const);
  const H = ({ t, s: sub, opt }: { t: string; s?: string; opt?: boolean }) => (
    <View style={{ marginTop: roomy ? 34 : 26, marginBottom: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 10 }}><Text variant="heading" accessibilityRole="header" style={[serif, { fontSize: roomy ? 25 : 19 }]}>{t}</Text>{opt ? <Text variant="caption" style={{ fontSize: 13 }}>Optional</Text> : null}</View>
      {sub ? <Text variant="body" className="mt-1" style={{ fontSize: roomy ? 15 : 14 }}>{sub}</Text> : null}
    </View>
  );
  const TITLES = ['Say hello', 'What you bring', 'Your first week, and your work', 'Review, then send'];
  const SUBS = [
    `Tell ${founder} why this project caught your eye. Write the way you would to a future teammate.`,
    'Pick the skills you would bring, say how you would help, and tell the team how many hours you can give.',
    'One small, real thing you could finish in your first week. Then add anything you’d like the team to see.',
    `This is exactly what ${founder} will read. Edit any part and come back here.`,
  ];
  const NAMES = ['Your introduction', 'What you bring', 'First week and work', 'Review'];
  const go = (n: number) => { setError(undefined); setStep(n); };
  const next = () => { if (step === 3) { review(); return; } if (!checkStep(step)) { warn(); return; } go(step + 1); };
  const skillsNeeded = (current?.skills.length ? current.skills : project.techStack).map((x) => x.toLowerCase());
  const Summary = ({ label, to, children }: { label: string; to: number; children: React.ReactNode }) => (
    <View style={{ flexDirection: roomy ? 'row' : 'column', gap: roomy ? 24 : 6, paddingVertical: 20, borderBottomWidth: 1, borderBottomColor: colors.line }}>
      <View style={{ width: roomy ? 150 : undefined }}><Text variant="label">{label}</Text></View>
      <View style={{ flex: 1, minWidth: 0, gap: 8 }}>{children}</View>
      <PressableScale onPress={() => go(to)} haptic={false} accessibilityLabel={`Edit ${label}`} hitSlop={10}><Text variant="strong" style={{ color: colors.accentInk, fontSize: 14, textDecorationLine: 'underline' }}>Edit</Text></PressableScale>
    </View>
  );
  const sectionLabel = (t: string, help?: string) => (<>
    <Text variant="strong" style={{ fontSize: roomy ? 15 : 14.5, fontFamily: 'Geist_600SemiBold', marginBottom: help ? 2 : 8 }}>{t}</Text>
    {help ? <Text variant="caption" style={{ fontSize: 13, lineHeight: 19, marginBottom: 8 }}>{help}</Text> : null}
  </>);

  const rail = roomy ? (
    <View style={{ width: 230, gap: 6 }}>
      <Text variant="label">Application</Text>
      <Text variant="hero" style={[serif, { fontSize: 30, lineHeight: 34, marginBottom: 10 }]}>Hello, {founder}</Text>
      {NAMES.map((n, i) => {
        const on = i + 1 === step, done = i + 1 < step;
        return (
          <PressableScale key={n} onPress={() => done && go(i + 1)} haptic={false} disabled={!done} accessibilityLabel={`${n}${done ? ', done, go back' : on ? ', current step' : ''}`}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, paddingHorizontal: 10, borderRadius: 10, backgroundColor: on ? WEB_EXTRA.sunken : 'transparent' }}>
              <View style={{ width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: done ? colors.ink : 'transparent', borderWidth: done ? 0 : 1, borderColor: WEB_EXTRA.borderStrong }}>
                {done ? <Check size={13} color={colors.onInk} strokeWidth={3} /> : <Text variant="strong" style={{ fontSize: 12, color: on ? colors.ink : colors.faint }}>{i + 1}</Text>}
              </View>
              <Text variant="strong" style={{ fontSize: 14.5, color: on || done ? colors.ink : colors.faint, fontWeight: on ? '600' : '400' }}>{n}</Text>
            </View>
          </PressableScale>
        );
      })}
      <View style={{ marginTop: 14, backgroundColor: WEB_EXTRA.sunken, borderRadius: 12, padding: 14, gap: 4 }}>
        <Text variant="strong" style={{ fontSize: 13 }}>Saved as you go</Text>
        <Text variant="caption" style={{ fontSize: 12.5 }}>Leave and come back. Nothing is sent until you press Send.</Text>
      </View>
    </View>
  ) : null;

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} className="flex-1 bg-bg">
      {roomy ? null : (
        <View style={{ paddingTop: insets.top + 8 }} className="px-5 pb-2">
          <View className="flex-row items-center justify-between"><BackButton /><Text variant="strong" style={{ fontSize: 15 }}>Apply</Text><Text variant="caption" style={{ fontSize: 13 }}>{step} of 4</Text></View>
          <View style={{ flexDirection: 'row', gap: 4, marginTop: 8 }} accessibilityLabel={`Step ${step} of 4, ${NAMES[step - 1]}`}>{NAMES.map((n, i) => <View key={n} style={{ flex: 1, height: 3, borderRadius: 2, backgroundColor: i < step ? colors.ink : colors.line }} />)}</View>
        </View>
      )}

      <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={[{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: 150 }, body]}>
        <View style={roomy ? { flexDirection: 'row', gap: 48, alignItems: 'flex-start', paddingTop: 12 } : undefined}>
        {rail}
        <Animated.View key={step} entering={FadeInRight.duration(280)} style={roomy ? { flex: 1, minWidth: 0, maxWidth: 720 } : undefined}>
          <Text variant="label">{roomy ? `Step ${step} of 4` : `Applying to ${project.name}`}</Text>
          <Text variant="hero" accessibilityRole="header" className="mt-2" style={[serif, roomy ? { fontSize: 42, lineHeight: 46, letterSpacing: -1 } : { fontSize: 28, lineHeight: 33 }]}>{TITLES[step - 1]}</Text>
          <Text variant="body" className="mt-2" style={{ fontSize: roomy ? 17 : 15, maxWidth: 620 }}>{SUBS[step - 1]}</Text>
          <View style={{ height: roomy ? 14 : 6 }} />
          {available.length === 0 ? (
            <EmptyState icon={Check} title="No open roles" body="You’ve applied to every open role here, or the team is full." actionLabel="Back" onAction={() => router.back()} />
          ) : step === 1 ? (
            <>
              {roomy ? null : (
                <View className="mb-4 flex-row items-center gap-3.5 rounded-[16px] border border-line bg-surface p-3">
                  <CoverArt category={project.category} name={project.name} uri={project.coverUrl} size={56} radius={12} />
                  <View className="flex-1"><Text variant="heading" className="text-[17px]" numberOfLines={1}>{current?.title ?? 'Choose a role'}</Text><Text variant="meta" className="mt-0.5 text-[13px]" numberOfLines={1}>{project.name}{current ? ` · ${current.hoursPerWeek} hrs/week` : ''}</Text></View>
                </View>
              )}
              {available.length > 1 && (
                <View style={{ marginBottom: 18 }}>
                  {sectionLabel('Applying for')}
                  <View className="flex-row flex-wrap gap-2">{available.map((r) => <Chip key={r.id} label={r.title} tone="brand" active={r.id === roleId} onPress={() => setRoleId(r.id)} />)}</View>
                </View>
              )}
              <CopilotApplyHelp projectId={project.id} roleId={roleId} current={{ note: message, contribution, first_week: week1 }}
                onUse={(f, t) => { if (f === 'note') { setMessage(t.slice(0, MAX)); setError(undefined); } else if (f === 'contribution') { setContribution(t.slice(0, CONTRIBUTION_MAX)); setContribError(undefined); } else { setWeek1(t); setWeek1Error(undefined); } }} />
              {sectionLabel(`Your note to ${founder} *`, 'Why this project, and why you. A few sentences is plenty.')}
              <TextInput
                value={message}
                onChangeText={(v) => { setMessage(v); setError(undefined); }}
                multiline maxLength={MAX} maxFontSizeMultiplier={1.25}
                placeholderTextColor={colors.faint} selectionColor={colors.ink} textAlignVertical="top"
                accessibilityLabel="Why do you want to join?" style={box(!!error, 150)}
              />
              <View className="mt-2 flex-row items-center justify-between gap-3">
                <Text variant="caption" className="flex-1" style={{ fontSize: 12.5 }}>A few real sentences is plenty. You can edit this any time before you send it.</Text>
                <Text variant="caption" className="font-mono" style={{ fontSize: 12.5 }}>{message.length} / {MAX}</Text>
              </View>
              {error ? <Text variant="caption" className="mt-1 text-danger">{error}</Text> : null}
              <Text variant="label" className="mb-2.5 mt-6">Need a starting point?</Text>
              <View className="flex-row flex-wrap gap-2.5">
                {PROMPTS.map(([label, text]) => <Chip key={label} label={label} icon={<Plus size={14} color={colors.mute} />} onPress={() => addPrompt(text)} />)}
              </View>
            </>
          ) : step === 2 ? (
            <>
              {me.skills.length > 0 ? (
                <>
                  {sectionLabel('Skills for this role * · from your profile, tap to include')}
                  <View className="flex-row flex-wrap gap-2.5">
                    {me.skills.slice(0, 12).map((x) => {
                      const on = chosenSkills.includes(x);
                      return <Chip key={x} label={x} tone="brand" active={on} icon={on ? undefined : <Plus size={14} color={colors.mute} />} onPress={() => { setSkillError(undefined); pickSkill(x); }} />;
                    })}
                  </View>
                  {skillError ? <View className="mt-2 flex-row items-center gap-2"><X size={14} color={colors.danger} strokeWidth={3} /><Text variant="caption" style={{ color: colors.danger, fontSize: 13.5 }}>{skillError}</Text></View> : null}
                  <Text variant="caption" className="mt-2" style={{ fontSize: 12.5 }}>Missing a skill the role asks for is fine. {founder} sees what you chose, nothing more.{skillsNeeded.length ? ` This role asks for ${skillsNeeded.join(', ')}.` : ''}</Text>
                </>
              ) : null}
              <H t="What can you contribute? *" s="Skills, experience, or just the kind of teammate you are." />
              <TextInput value={contribution} onChangeText={(v) => { setContribution(v); setContribError(undefined); }} multiline maxLength={CONTRIBUTION_MAX} maxFontSizeMultiplier={1.25}
                placeholderTextColor={colors.faint} selectionColor={colors.ink} textAlignVertical="top" accessibilityLabel="What can you contribute?" style={box(!!contribError, 90)} />
              <View className="mt-2 flex-row items-center justify-between">
                <View />
                <Text variant="caption" className="font-mono" style={{ fontSize: 12.5 }}>{contribution.length} / {CONTRIBUTION_MAX}</Text>
              </View>
              {contribError ? <View className="mt-1.5 flex-row items-center gap-2"><X size={14} color={colors.danger} strokeWidth={3} /><Text variant="caption" style={{ color: colors.danger, fontSize: 13.5 }}>{contribError}</Text></View> : null}
              {(me.pastProjects?.length ?? 0) > 0 && (
                <>
                  <H t="Experience to highlight" s="Optional: past projects from your profile." />
                  <View style={{ gap: 10 }}>
                    {me.pastProjects!.map((x) => {
                      const on = workSel.includes(x.id);
                      return (
                        <PressableScale key={x.id} onPress={() => pickWork(x.id)} to={0.985} haptic={false} accessibilityLabel={`${x.name}${on ? ', selected' : ''}`}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, borderWidth: 1, borderColor: on ? colors.ink : colors.line, borderRadius: 14, backgroundColor: on ? colors.ink : colors.surface, padding: 16 }}>
                            <View className="flex-1"><Text variant="strong" className="text-[15.5px]" style={{ color: on ? colors.onInk : colors.ink }} numberOfLines={1}>{x.name}</Text><Text variant="caption" numberOfLines={1} style={{ color: on ? colors.onInk : undefined, opacity: on ? 0.8 : 1 }}>{[x.role, x.year].filter(Boolean).join(' · ')} · from your profile</Text></View>
                          </View>
                        </PressableScale>
                      );
                    })}
                  </View>
                </>
              )}
              <H t="How many hours can you give each week? *" />
              {roomy ? (
                <View style={{ backgroundColor: WEB_EXTRA.sunken, borderRadius: 14, padding: 24, gap: 16 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-around', alignItems: 'flex-end', height: 150 }}>
                    {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d, i) => (
                      <View key={d} style={{ alignItems: 'center', gap: 8 }}>
                        <PressableScale onPress={() => setDay(i, week[i] + 1)} haptic={false} accessibilityLabel={`${d}: ${week[i]} hours, add an hour`}>
                          <View style={{ width: 38, height: 8 + week[i] * 11, borderRadius: 8, backgroundColor: week[i] ? colors.ink : colors.raised }} />
                        </PressableScale>
                        <Text variant="caption" className="font-mono text-[12.5px]">{d}</Text>
                        <PressableScale onPress={() => setDay(i, week[i] - 1)} haptic={false} accessibilityLabel={`${d}: remove an hour`}><Text variant="strong" className="font-mono text-[13px]">{week[i]}h  −</Text></PressableScale>
                      </View>
                    ))}
                  </View>
                  <View className="flex-row items-center justify-between"><Text variant="body" className="text-[14.5px]">Total for a typical week</Text><Text variant="strong" style={[serif, { fontSize: 30 }]}>{myHours} h</Text></View>
                  <Text variant="caption" className="text-[12.5px]">Click a bar to add an hour, or − to remove one. The team sees your weekly total.</Text>
                </View>
              ) : (
                <View className="flex-row items-center justify-between rounded-xl border border-line bg-surface p-3"><Stepper value={myHours} min={1} max={80} suffix="h/week" onChange={setHours} /></View>
              )}
              <Text variant="caption" className={`mt-2 text-[13px] ${fit && !fit.ok ? 'text-idea' : ''}`}>{fit && !fit.ok ? `This role asks for about ${asked} h. Fewer is fine if it’s honest; the founder decides.` : `This role asks for about ${asked} h. You’ll check in every Sunday with what you did.`}</Text>
            </>
          ) : step === 3 ? (
            <>
              {sectionLabel('Your first week *', 'What you will do in your first seven days, in plain steps.')}
              <TextInput value={week1} onChangeText={(v) => { setWeek1(v); setWeek1Error(undefined); }} multiline maxLength={800} maxFontSizeMultiplier={1.25}
                placeholderTextColor={colors.faint} selectionColor={colors.ink} textAlignVertical="top" accessibilityLabel="Your first week" style={box(!!week1Error, 110)} />
              <View className="mt-2 flex-row items-center justify-between">
                <View />
                <Text variant="caption" className="font-mono" style={{ fontSize: 12.5 }}>{wordCount(week1)} of {WEEK1_WORDS} words</Text>
              </View>
              {week1Error ? <Text variant="caption" className="mt-1.5 text-danger">{week1Error}</Text> : null}

              <H t="Show your work" s={`Share things you have built so ${founder} can see how you work. This part is optional.`} opt />
              <View style={{ gap: 10 }}>
                {links.map((l, i) => (
                  <View key={`${l}-${i}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, borderWidth: 1, borderColor: colors.line, borderRadius: 14, padding: 14, backgroundColor: colors.surface }}>
                    <View style={{ width: 40, height: 40, borderRadius: 10, backgroundColor: WEB_EXTRA.sunken, alignItems: 'center', justifyContent: 'center' }}>{/github/i.test(l) ? <GitBranch size={18} color={colors.mute} /> : <Globe size={18} color={colors.mute} />}</View>
                    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Text variant="strong" style={{ fontSize: 15 }}>{linkLabel(l)}</Text><View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.liveSoft, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2 }}><Check size={11} color={colors.liveInk} strokeWidth={3} /><Text variant="strong" style={{ fontSize: 11.5, color: colors.liveInk }}>Link format checked</Text></View></View>
                      <Text variant="caption" className="font-mono" style={{ fontSize: 12.5 }} numberOfLines={1}>{normalize(l).replace(/^https?:\/\/(www\.)?/, '')}</Text>
                    </View>
                    <PressableScale onPress={() => { setLinks(links.filter((_, j) => j !== i)); setLinkDraft(normalize(l).replace(/^https?:\/\//, '')); }} hitSlop={8} haptic={false} accessibilityLabel={`Edit link ${normalize(l)}`}><View className="flex-row items-center gap-1"><Pencil size={14} color={colors.ink} /><Text variant="strong" style={{ fontSize: 13.5 }}>Edit</Text></View></PressableScale>
                    <PressableScale onPress={() => setLinks(links.filter((_, j) => j !== i))} hitSlop={10} haptic={false} accessibilityLabel={`Remove link ${normalize(l)}`}><X size={18} color={colors.mute} /></PressableScale>
                  </View>
                ))}
              </View>
              {links.length < 3 ? (
                <View style={{ marginTop: 14 }}>
                  {sectionLabel(links.length ? 'Add another link' : 'Add a link')}
                  <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
                    <TextInput value={linkDraft} onChangeText={(v) => { setLinkDraft(v); setLinkError(undefined); }} onSubmitEditing={addLink} returnKeyType="done"
                      placeholder="github.com/you or https://your-site.com" placeholderTextColor={colors.faint} selectionColor={colors.ink} accessibilityLabel="Link address" autoCapitalize="none" autoCorrect={false} keyboardType="url" maxFontSizeMultiplier={1.25}
                      style={{ flex: 1, height: 52, borderWidth: 1, borderColor: linkError ? colors.danger : WEB_EXTRA.borderStrong, borderRadius: 12, paddingHorizontal: 16, fontSize: 15.5, color: colors.ink, backgroundColor: colors.surface, fontFamily: 'Geist_400Regular' }} />
                    <Button label="Add" onPress={addLink} />
                  </View>
                  {linkError ? <View className="mt-2 flex-row items-center gap-2"><X size={14} color={colors.danger} strokeWidth={3} /><Text variant="caption" style={{ color: colors.danger, fontSize: 13.5 }}>{linkError}</Text></View> : null}
                  <Text variant="caption" className="mt-2" style={{ fontSize: 12.5 }}>GitHub, portfolio, Figma, or any public page. We show the link as you give it and never fetch details you did not write.</Text>
                </View>
              ) : null}
            </>
          ) : (
            <View>
              <View style={{ borderWidth: 1, borderColor: colors.line, borderRadius: 14, backgroundColor: colors.surface, padding: 18, flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 6 }}>
                <CoverArt category={project.category} name={project.name} uri={project.coverUrl} size={52} radius={12} />
                <View className="flex-1"><Text variant="label">You are applying to</Text><Text variant="hero" style={[serif, { fontSize: 24, lineHeight: 28 }]}>{current?.title}</Text><Text variant="caption" style={{ fontSize: 13 }}>{project.name} · {users.find((u) => u.id === project.ownerId)?.name ?? 'the founder'}</Text></View>
              </View>
              <Summary label="Introduction" to={1}>{message.trim() ? <Text variant="body" className="text-[16px] leading-[25px] text-ink">{message.trim()}</Text> : <Text variant="caption" className="text-[14px]">Not added</Text>}</Summary>
              <Summary label="Skills" to={2}>{chosenSkills.length ? <View className="flex-row flex-wrap gap-2">{chosenSkills.map((x) => <Chip key={x} size="sm" label={x} />)}</View> : <Text variant="caption" className="text-[14px]">None highlighted</Text>}{contribution.trim() ? <Text variant="body" className="text-[16px] leading-[25px] text-ink">{contribution.trim()}</Text> : null}</Summary>
              <Summary label="Hours each week" to={2}><Text variant="body" className="text-[16px] text-ink">{fit?.text}</Text></Summary>
              <Summary label="Your first week" to={3}><Text variant="body" className="text-[16px] leading-[25px] text-ink">{week1.trim()}</Text></Summary>
              <Summary label="Experience" to={2}>{(me.pastProjects ?? []).filter((x) => workSel.includes(x.id)).map((x) => <Text key={x.id} variant="body" className="text-[15px] text-ink">{x.name}</Text>)}{!workSel.length ? <Text variant="caption" className="text-[14px]">Not added</Text> : null}</Summary>
              <Summary label="Links" to={3}>{filledLinks.map((l) => <Text key={l} variant="body" className="text-[15px] text-ink" numberOfLines={1}>{l.replace(/^https?:\/\//, '')}</Text>)}{!filledLinks.length ? <Text variant="caption" className="text-[14px]">Not added</Text> : null}</Summary>
              <Text variant="caption" className="mt-5 text-[13.5px]">{founder} gets a notification and has {ANSWER_HOURS} hours to reply. You can withdraw from your applications at any time.</Text>
            </View>
          )}
        </Animated.View>
        {roomy && available.length > 0 ? <ApplyAside project={project} role={current} draftAt={draftAt} /> : null}
        </View>
      </ScrollView>

      {available.length > 0 && (
        <View style={[{ paddingBottom: Math.max(insets.bottom, 14) }, bar]} className="absolute bottom-0 left-0 right-0 border-t border-line bg-bg px-5 pt-3.5">
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, justifyContent: roomy ? 'space-between' : undefined }}>
            <View style={roomy ? undefined : { width: 110 }}>{step > 1 ? <Button label="Back" variant="secondary" full={!roomy} onPress={() => go(step - 1)} /> : roomy ? <View /> : <Button label="Back" variant="secondary" full onPress={() => router.back()} />}</View>
            <View style={roomy ? undefined : { flex: 1 }}>
              {step < 4 ? <Button label={step === 3 ? 'Review' : 'Continue'} full={!roomy} disabled={!roleId} onPress={next} /> : <View className="flex-row items-center gap-3">{roomy ? <PressableScale onPress={() => go(3)} haptic={false} hitSlop={8}><Text variant="strong" className="text-[14px]">Keep editing</Text></PressableScale> : null}<Button label={busy ? 'Sending…' : 'Send application'} full={!roomy} disabled={busy} onPress={submit} /></View>}
            </View>
          </View>
        </View>
      )}
    </KeyboardAvoidingView>
  );
}
