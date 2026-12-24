import { useDialogLabel } from '@/lib/dialogLabel';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, useLocalSearchParams } from 'expo-router';
import { Check, ChevronLeft, Code, Cpu, Gamepad2, GraduationCap, Globe, HeartPulse, Layers, Leaf, MapPin, MessageCircle, Plus, Rocket, Wallet, Wrench, X } from 'lucide-react-native';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, ScrollView, Switch, TextInput, View } from 'react-native';
import { Alert } from '@/lib/alert';
import Animated, { FadeIn, FadeInRight, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Stepper } from '@/components/project-form/sections';
import { hasContent, parseStudioDraft, STUDIO_DRAFT_VERSION, studioDraftKey, type StudioDraft } from '@/components/project-form/studioDraft';
import { SprintTimeline } from '@/components/studio/SprintTimeline';
import { StudioPreview } from '@/components/studio/StudioPreview';
import { TeamBoard } from '@/components/studio/TeamBoard';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { CoverArt } from '@/components/ui/CoverArt';
import { DropdownField } from '@/components/ui/DropdownField';
import { Field, FieldHelp } from '@/components/ui/Field';
import { PressableScale } from '@/components/ui/PressableScale';
import { Tag } from '@/components/ui/Tag';
import { Text } from '@/components/ui/Text';
import { friendlyMessage } from '@/lib/errors';
import { TEMPLATES, type ProjectTemplate } from '@/lib/templates';
import { select, success, warn } from '@/lib/haptics';
import { pickImage, uploadCover } from '@/lib/images';
import { toast } from '@/lib/toast';
import { COMMUNICATION, COUNTRIES, flag, LANGUAGES } from '@/lib/geo';
import { useStore } from '@/lib/store';
import { stageWord } from '@/lib/stageWords';
import { actions } from '@/lib/store';
import { colors } from '@/theme';
import { WEB_EXTRA } from '@/theme/webTokens';
import type { Category, ExperienceLevel, Stage } from '@/types';
import { CATEGORIES } from '@/lib/categories';
import { askForPush } from '@/lib/push';
import { CopilotPanel } from '@/components/CopilotPanel';
import { planToForm, type Plan } from '@/lib/copilot';
import { blueprintErrors, httpsLink, LIMITS, SPRINT_MAX_DAYS, SPRINT_MIN_DAYS, sprintEnd, wordCount } from '@/lib/blueprint';
import { RoadmapEditor } from '@/components/roadmap/RoadmapEditor';
import { roadmapErrors, spreadWeeks, suggestRoadmap, weeksLabel, type MilestoneDraft, type SoftwareKind } from '@/lib/roadmapPlan';
import { useTopBarActions } from '@/lib/topBar';
import { SERIF, usePage, usePageTitle, useBarInset, useShell } from '@/lib/layout';

const STEPS = ['Idea', 'Vision', 'Team', 'Collaboration', 'Launch'];
const LAUNCH = 4;
/** Studio asks for real answers: these minimum lengths keep one-word projects out. (Edit project keeps the older, shorter rules.) */
const MIN = { pitch: 30, problem: 60, mvpIn: 15, mvpOut: 10, role: 20 } as const;
const TITLES = ['Start with the idea', 'Shape the vision', 'Assemble your team', 'How you will work together', 'Ready to launch'];
const SUBS = [
  'Name it and say what it does in one sentence. You can change anything until you launch.',
  'What problem does it solve, what ships first, and what stays out. Teammates read this before they apply.',
  'Add the roles this project needs. Each role is one seat: what the person does, which skills it needs, and the hours it takes.',
  'Set expectations now so the right people apply. Everything here is shown on your project page.',
  'This is the page teammates will see. Read it as an applicant would.',
];
const CATEGORY_ICON: Record<string, typeof Code> = { Software: Code, 'AI / ML': Cpu, 'Developer Tools': Wrench, Fintech: Wallet, Health: HeartPulse, Climate: Leaf, Education: GraduationCap, Games: Gamepad2, Social: MessageCircle };
const LEVELS: { v: ExperienceLevel; hint: string }[] = [
  { v: 'Any', hint: 'Anyone can apply' }, { v: 'Beginner', hint: 'Newer builders welcome' }, { v: 'Intermediate', hint: 'Some projects behind them' }, { v: 'Advanced', hint: 'Experienced builders' },
];
const STAGES: { v: Stage; label: string; hint: string }[] = [
  { v: 'idea', label: 'Early Stage', hint: 'Validating a concept' }, { v: 'building', label: 'In Progress', hint: 'Actively building' }, { v: 'live', label: 'Live', hint: 'Shipped and in use' },
];

/** A big, selectable option: used for stage, working style, who can join and experience level. */
function Tile({ label, hint, on, onPress }: { label: string; hint?: string; on: boolean; onPress: () => void }) {
  // The chosen option turns solid black (no tick), like the options in the builder set-up.
  return (
    <PressableScale onPress={onPress} haptic={false} to={0.985} accessibilityLabel={`${label}${hint ? `. ${hint}` : ''}${on ? '. Selected' : ''}`} style={{ flexGrow: 1, flexBasis: 150 }}>
      <View style={{ borderWidth: 1, borderColor: on ? colors.ink : colors.line, borderRadius: 14, backgroundColor: on ? colors.ink : colors.surface, paddingHorizontal: 16, paddingVertical: 14, minHeight: 66, justifyContent: 'center', gap: 2 }}>
        <Text variant="strong" style={{ fontSize: 15.5, color: on ? colors.onInk : colors.ink }}>{label}</Text>
        {hint ? <Text variant="caption" style={{ fontSize: 13, color: on ? colors.onInk : undefined, opacity: on ? 0.8 : 1 }}>{hint}</Text> : null}
      </View>
    </PressableScale>
  );
}

/** A titled part of a stage. */
function Block({ title, sub, children, roomy }: { title: string; sub?: string; children: ReactNode; roomy: boolean }) {
  return (
    <View style={{ gap: 12 }}>
      <View style={{ gap: 3 }}>
        <Text variant="heading" accessibilityRole="header" style={[roomy ? SERIF : undefined, { fontSize: roomy ? 25 : 19 }]}>{title}</Text>
        {sub ? <Text variant="body" style={{ fontSize: roomy ? 15 : 14 }}>{sub}</Text> : null}
      </View>
      {children}
    </View>
  );
}

/** Create a Project: Project Studio. Idea → Vision (with the first sprint) → Team → Collaboration → Launch. Publishing is unchanged. */
export default function Create() {
  const insets = useSafeAreaInsets();
  const head = usePage('detail');
  const pageBody = usePage('detail', false);
  const { roomy } = useShell();
  const bar = useBarInset('detail');
  const me = useStore((s) => s.me);
  usePageTitle('New project');

  const [step, setStep] = useState(0);
  const [maxStep, setMaxStep] = useState(0);
  const [visionTab, setVisionTab] = useState(0);   // inside the Vision stage: 0 the vision, 1 your first sprint
  const [fromReview, setFromReview] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<Category | null>(null);
  const [pitch, setPitch] = useState('');
  const [description, setDescription] = useState('');
  const [mvpIn, setMvpIn] = useState('');
  const [mvpOut, setMvpOut] = useState('');
  const [sprintDays, setSprintDays] = useState(SPRINT_MAX_DAYS);
  const [links, setLinks] = useState({ github: '', figma: '', discord: '' });
  const [stage, setStage] = useState<Stage>('idea');
  const [roles, setRoles] = useState<string[]>([]);
  const [roleInfo, setRoleInfo] = useState<Record<string, { hours: number; description: string; skills: string }>>({});
  const [selectedRole, setSelectedRole] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [coverUri, setCoverUri] = useState<string | null>(null);
  const [collab, setCollab] = useState<StudioDraft['collab']>({ isRemote: true, acceptsInternational: true, communication: '', languages: ['English'], country: me.country ?? null });
  const [roadmapWeeks, setRoadmapWeeks] = useState(8);
  const [drafts, setDrafts] = useState<MilestoneDraft[]>([]);
  const [roadmapTouched, setRoadmapTouched] = useState(false);
  const [kind, setKind] = useState<SoftwareKind>();
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<{ id: string; name: string; draft?: boolean } | null>(null);
  const [tpl, setTpl] = useState<ProjectTemplate | null>(null);
  const [tech, setTech] = useState<string[]>([]);
  const [techInput, setTechInput] = useState('');
  const [projHours, setProjHours] = useState(8);
  const [level, setLevel] = useState<ExperienceLevel>('Any');
  const [previewOpen, setPreviewOpen] = useState(false);
  const [bigPreview, setBigPreview] = useState(false);
  const previewLabel = useDialogLabel('Live preview', bigPreview);
  // Local draft: kept on this device only, per signed-in user.
  const dKey = studioDraftKey(me.id);
  const [hydrated, setHydrated] = useState(false);
  // Create Project first offers "Create with Copilot" or "Start from scratch" (this form). ?manual=1 opens the form directly.
  const { manual } = useLocalSearchParams<{ manual?: string }>();
  const [chosen, setChosen] = useState(manual === '1');
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [restoredAt, setRestoredAt] = useState<number | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const publishedRef = useRef(false);
  const scrollRef = useRef<ScrollView | any>(null);
  // Every stage starts at its top, whichever way you arrived (Continue, Back, a tab, or Edit from the review).
  useEffect(() => { scrollRef.current?.scrollTo?.({ y: 0, animated: false }); }, [step]);

  const infoOf = (r: string) => roleInfo[r] ?? { hours: 5, description: '', skills: '' };
  const setInfo = (r: string, p: Partial<{ hours: number; description: string; skills: string }>) => setRoleInfo((m) => ({ ...m, [r]: { ...infoOf(r), ...p } }));

  const applyDraft = (d: StudioDraft) => {
    setStep(d.step); setMaxStep(Math.max(d.maxStep, d.step)); setTitle(d.title); setPitch(d.pitch); setCategory(d.category); setDescription(TEMPLATES.some((t) => t.description === d.description) ? '' : d.description);   // a draft saved before this change may hold a template's wording: drop it
    setMvpIn(d.mvpIn); setMvpOut(d.mvpOut);
    setSprintDays(d.sprintDays); setLinks(d.links); setStage(d.stage); setRoles(d.roles); setRoleInfo(d.roleInfo); setCollab(d.collab); setRoadmapWeeks(d.roadmapWeeks);
    setDrafts(d.drafts); setRoadmapTouched(d.roadmapTouched); setTech(d.tech); setProjHours(d.projHours); setLevel(d.level); setTpl(TEMPLATES.find((t) => t.id === d.templateId) ?? null);
    setRestoredAt(d.at); setSavedAt(d.at);
  };
  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(dKey).then((raw) => {
      if (!alive || !raw) return;
      const d = parseStudioDraft(raw);
      if (d) applyDraft(d); else AsyncStorage.removeItem(dKey).catch(() => {});   // unreadable or from another version: drop it
    }).catch(() => {}).finally(() => { if (alive) setHydrated(true); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dKey]);

  const snapshot = (): StudioDraft => ({
    v: STUDIO_DRAFT_VERSION, at: Date.now(), step, maxStep, title, pitch, category, description, mvpIn, mvpOut, sprintDays, links, stage, roles, roleInfo, collab, roadmapWeeks, drafts, roadmapTouched, tech, projHours, level, templateId: tpl?.id ?? null,
  });
  const sig = JSON.stringify({ ...snapshot(), at: 0 });
  useEffect(() => {
    if (!hydrated || created || publishedRef.current) return;
    const t = setTimeout(() => {
      if (publishedRef.current) return;
      const d = snapshot();
      if (!hasContent(d)) { AsyncStorage.removeItem(dKey).catch(() => {}); setSavedAt(null); return; }
      AsyncStorage.setItem(dKey, JSON.stringify(d)).then(() => { setSavedAt(d.at); setSaveFailed(false); }).catch(() => setSaveFailed(true));
    }, 500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, hydrated, created, dKey]);

  const applyTemplate = (t: ProjectTemplate) => {
    select();
    setTpl(t); setCategory(t.category);
    // The problem-and-solution box is never pre-filled: that text has to come from the person (a template cannot know their project).
    if (pitch.trim().length < 10) setPitch(t.blurb.slice(0, LIMITS.pitch));
    setRoles(t.roles.map((r) => r.title));
    setRoleInfo(Object.fromEntries(t.roles.map((r) => [r.title, { hours: r.hours, description: r.description, skills: r.skills.join(', ') }])));
    setTech(t.techStack); setProjHours(t.weeklyHours); setLevel(t.difficulty);
    setErrors({});
  };
  const clearTemplate = () => {
    select();
    if (tpl) setRoles((l) => l.filter((r) => !tpl.roles.some((x) => x.title === r)));
    setTpl(null); setTech([]); setProjHours(8); setLevel('Any');
  };

  const removeRole = (r: string) => { select(); setErrors({}); setRoles((l) => l.filter((x) => x !== r)); };
  const addRole = (r: string) => {
    const v = r.trim();
    if (roles.some((x) => x.toLowerCase() === v.toLowerCase())) { setSelectedRole(roles.find((x) => x.toLowerCase() === v.toLowerCase()) ?? null); return; }
    if (roles.length >= LIMITS.roles) { warn(); setErrors({ roles: `A project can have up to ${LIMITS.roles} roles.` }); return; }
    select(); setErrors({}); setRoles((l) => [...l, v]); setSelectedRole(v);
  };
  const addTech = () => { const v = techInput.trim().slice(0, 30); if (v && !tech.some((t) => t.toLowerCase() === v.toLowerCase()) && tech.length < 20) setTech((l) => [...l, v]); setTechInput(''); };

  /** What must be true before leaving a stage (the same rules as before, grouped by where the fields now live). */
  const errorsFor = (s: number) => {
    const e: Record<string, string> = {};
    if (s === 0) {
      const b = blueprintErrors({ title, pitch, problem: description, mvpIn, mvpOut });
      if (b.title) e.title = b.title; if (b.pitch) e.pitch = b.pitch;
      if (!e.pitch && pitch.trim().length < MIN.pitch) e.pitch = `Say what it is in one line (at least ${MIN.pitch} characters), so people understand it at a glance.`;
      if (!category) e.category = 'Choose a category.';
      if (tech.length === 0) e.tech = 'Add at least one technology, so teammates with those skills can find your project.';
    }
    if (s === 1) {
      const b = blueprintErrors({ title, pitch, problem: description, mvpIn, mvpOut });
      if (b.problem) e.problem = b.problem; if (b.mvpIn) e.mvpIn = b.mvpIn; if (b.mvpOut) e.mvpOut = b.mvpOut;
      if (!e.problem && description.trim().length < MIN.problem) e.problem = `Describe the problem and how you’ll solve it in a few sentences (at least ${MIN.problem} characters).`;
      if (!e.mvpIn && mvpIn.trim().length < MIN.mvpIn) e.mvpIn = `List what is in V1 (at least ${MIN.mvpIn} characters).`;
      if (!e.mvpOut && mvpOut.trim().length < MIN.mvpOut) e.mvpOut = `List what is out of scope, so people know where V1 stops (at least ${MIN.mvpOut} characters).`;
      for (const [k, label] of [['figma', 'Figma'], ['discord', 'Discord']] as const) if (links[k].trim() && !httpsLink(links[k])) e[k] = `That doesn’t look like a valid ${label} link.`;
      if (links.github.trim() && !httpsLink(links.github)) e.github = 'That doesn’t look like a valid GitHub link.';
      const r = roadmapErrors(drafts, roadmapWeeks); if (r) e.roadmap = r;
    }
    if (s === 2) {
      if (roles.length === 0) e.roles = 'Pick at least one role you need.';
      else for (const r of roles) {
        if (!infoOf(r).skills.split(',').some((x) => x.trim())) { e.roles = `Add at least one tech tag to ${r}. Tap its card to add skills.`; e.roleName = r; break; }
        if (infoOf(r).description.trim().length < MIN.role) { e.roles = `Say what the ${r} will do (at least ${MIN.role} characters). Tap its card to write it.`; e.roleName = r; break; }
      }
    }
    if (s === 3) {
      if (!collab.communication) e.communication = 'Choose how the team will communicate.';
      if (!collab.isRemote && !collab.country) e.country = 'Choose a country, since this project meets in person.';
      if (collab.languages.length === 0) e.languages = 'Choose at least one language the team works in.';
    }
    return e;
  };
  const check = (s: number) => {
    const e = errorsFor(s);
    setErrors(e);
    if (e.roleName) setSelectedRole(e.roleName);
    if (s === 1) { if (e.problem || e.mvpIn || e.mvpOut || e.github || e.figma || e.discord) setVisionTab(0); else if (e.roadmap) setVisionTab(1); }
    if (Object.keys(e).length) warn();
    return Object.keys(e).length === 0;
  };

  const suggest = (weeks = roadmapWeeks) => {
    const r = suggestRoadmap({ name: title, tagline: pitch, description, category: category ?? undefined, techStack: tech, roles: roles.map((t) => ({ title: t, skills: infoOf(t).skills.split(',').map((x) => x.trim()) })), weeks });
    setKind(r.kind); setDrafts(r.milestones);
  };
  /** A new timeline keeps the founder's milestones and order, and re-spreads their weeks across it. */
  const changeWeeks = (w: number) => {
    setRoadmapWeeks(w);
    setDrafts((ds) => { const spans = spreadWeeks(ds.map((d) => Math.max(1, d.endWeek - d.startWeek + 1)), w); return ds.map((d, i) => ({ ...d, ...spans[i] })); });
  };
  const goTo = (to: number) => { setErrors({}); setStep(to); setMaxStep((m) => Math.max(m, to)); };
  const next = () => {
    if (step === 1 && visionTab === 0) {   // the vision first, then the first sprint, both inside this stage
      const e = errorsFor(1); const mine: Record<string, string> = {};
      for (const k of ['problem', 'mvpIn', 'mvpOut', 'github', 'figma', 'discord']) if (e[k]) mine[k] = e[k];
      setErrors(mine);
      if (Object.keys(mine).length) { warn(); return; }
      select(); if (!roadmapTouched) suggest(); setVisionTab(1); scrollRef.current?.scrollTo?.({ y: 0, animated: false }); return;
    }
    if (!check(step)) return;
    select();
    if (!roadmapTouched && step <= 2) suggest();   // an untouched suggestion follows the idea, the team and the timeline as they take shape
    const to = fromReview ? LAUNCH : step + 1;
    setFromReview(false); goTo(to);
  };
  const back = () => { if (step === 1 && visionTab === 1) { setVisionTab(0); scrollRef.current?.scrollTo?.({ y: 0, animated: false }); return; } if (step > 0) goTo(step - 1); else router.navigate('/'); };
  const edit = (to: number, sub?: number) => { setFromReview(true); setVisionTab(sub ?? 0); goTo(to); };

  const publish = async (asDraft = false) => {
    if (busy || !category) return;
    // Everything is checked again here, so an unfinished or edited-after-review draft can never publish invalid data.
    for (const s of [0, 1, 2, 3]) { const e = errorsFor(s); if (Object.keys(e).length) { warn(); goTo(s); setErrors(e); if (s === 1) setVisionTab(e.problem || e.mvpIn || e.mvpOut || e.github || e.figma || e.discord ? 0 : 1); return; } }
    setBusy(true);
    try {
      let coverUrl: string | undefined;
      if (coverUri) {
        try { coverUrl = await uploadCover(coverUri); }
        catch { toast.show({ title: 'Cover upload failed', message: 'Publishing without it — add one later in Manage Project.', tone: 'info' }); }
      }
      const res = await actions.createProject({
        draft: asDraft,
        name: title.trim(), tagline: pitch.trim(), description: description.trim(), category, stage,
        mvpIn: mvpIn.trim(), mvpOut: mvpOut.trim(), sprintEndsOn: sprintEnd(sprintDays),
        githubUrl: links.github.trim() ? httpsLink(links.github) ?? undefined : undefined, figmaUrl: links.figma.trim() ? httpsLink(links.figma) ?? undefined : undefined, discordUrl: links.discord.trim() ? httpsLink(links.discord) ?? undefined : undefined,
        techStack: tech, weeklyHours: projHours, experience: level, roadmapWeeks,
        milestones: drafts.map((d) => ({ title: d.title.trim(), target: weeksLabel(d.startWeek, d.endWeek), done: false, details: d.details.trim(), startWeek: d.startWeek, endWeek: d.endWeek, tasks: d.tasks })),
        isRemote: collab.isRemote, acceptsInternational: collab.acceptsInternational, communication: collab.communication,
        languages: collab.languages.length ? collab.languages : ['English'], country: collab.country ?? undefined, coverUrl,
        roles: roles.map((t) => { const i = infoOf(t); return { title: t, description: i.description.trim(), skills: i.skills.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 8), hoursPerWeek: i.hours, workMode: 'remote' as const }; }),
      });
      success();
      publishedRef.current = true;
      AsyncStorage.removeItem(dKey).catch(() => {});   // the saved draft goes only after the server accepted the project
      setSavedAt(null); setRestoredAt(null);
      setCreated({ id: res.id, name: res.name, draft: asDraft });
      if (!asDraft) askForPush(me.id); // applications will start arriving
    } catch (e) {
      warn();
      Alert.alert('Couldn’t publish', friendlyMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const lastFill = useRef<{ description: string; mvpIn: string; mvpOut: string } | null>(null);
  // The Copilot's plan fills the vision and the roadmap. Roles are added only if the founder has none yet.
  const applyPlan = (plan: Plan) => {
    const f = planToForm(plan);
    setDescription(f.description); setMvpIn(f.mvpIn); setMvpOut(f.mvpOut);
    setRoadmapWeeks(f.roadmapWeeks); setDrafts(f.drafts); setRoadmapTouched(true); setErrors({});
    lastFill.current = { description: f.description, mvpIn: f.mvpIn, mvpOut: f.mvpOut };
    if (roles.length === 0 && f.roles.length) {
      const picked = f.roles.slice(0, LIMITS.roles);
      setRoles(picked.map((r) => r.title));
      setRoleInfo(Object.fromEntries(picked.map((r) => [r.title, { hours: r.hours, description: r.description, skills: r.skills }])));
    }
    success(); toast.show({ title: 'Plan added', message: 'Check the problem, scope and milestones, then continue.' });
  };
  const choosePlan = (plan: Plan) => {
    // Generating again over the Copilot's own unedited text needs no question; replacing what the founder wrote does.
    const untouched = lastFill.current && lastFill.current.description === description && lastFill.current.mvpIn === mvpIn && lastFill.current.mvpOut === mvpOut;
    const hasText = !untouched && (description.trim() || mvpIn.trim() || mvpOut.trim());
    if (!hasText) { applyPlan(plan); return; }
    Alert.alert('Replace what you have written?', 'The Copilot’s plan replaces the problem, scope, timeline and milestones you wrote. Roles you added stay.', [
      { text: 'Keep mine', style: 'cancel' }, { text: 'Replace with the plan', onPress: () => applyPlan(plan) },
    ]);
  };

  const reset = () => {
    setRoleInfo({}); setSelectedRole(null); setCoverUri(null); setStep(0); setMaxStep(0); setVisionTab(0); setFromReview(false); setTitle(''); setCategory(null); setPitch(''); setMvpIn(''); setMvpOut(''); setSprintDays(SPRINT_MAX_DAYS); setRoadmapWeeks(8);
    setDrafts([]); setRoadmapTouched(false); setKind(undefined); setLinks({ github: '', figma: '', discord: '' }); setDescription(''); setStage('idea'); setRoles([]); setTpl(null); setTech([]); setTechInput('');
    setProjHours(8); setLevel('Any'); setCollab({ isRemote: true, acceptsInternational: true, communication: '', languages: ['English'], country: me.country ?? null }); setErrors({}); setCreated(null); setSavedAt(null); setRestoredAt(null); publishedRef.current = false;
  };
  const discardDraft = () => Alert.alert('Discard this draft?', 'Everything you have entered here will be removed from this device. This can’t be undone.', [
    { text: 'Keep editing', style: 'cancel' },
    { text: 'Discard draft', style: 'destructive', onPress: () => { AsyncStorage.removeItem(dKey).catch(() => {}); reset(); } },
  ]);

  const clock = (n: number) => new Date(n).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  useTopBarActions(roomy ? (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 18 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }} accessibilityLiveRegion="polite">
        {savedAt && !saveFailed ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.live }} /> : null}
        <Text variant="caption" style={{ fontSize: 12.5, color: saveFailed ? colors.danger : colors.faint }}>{saveFailed ? 'Couldn’t save a draft on this device' : savedAt ? `Draft saved locally · ${clock(savedAt)}` : 'Saves automatically on this device'}</Text>
      </View>
      <PressableScale onPress={() => router.navigate('/')} haptic={false} hitSlop={8}><Text variant="strong" className="text-[13px]">Save and close</Text></PressableScale>
    </View>
  ) : null);

  if (created) {
    return (
      <View className="flex-1 items-center justify-center bg-bg px-8" style={{ paddingTop: insets.top }}>
        <Animated.View entering={ZoomIn.duration(350)} className="h-24 w-24 items-center justify-center rounded-full border border-live/30 bg-live/10"><Check size={44} color={colors.live} strokeWidth={2.6} /></Animated.View>
        <Animated.View entering={FadeIn.delay(150)} className="items-center">
          <Text variant="hero" className="mt-7 text-center text-[26px]">{created.draft ? `${created.name} is saved as a draft` : `${created.name} is live`}</Text>
          <Text variant="soft" className="mt-2 text-center">{created.draft ? 'Only you can see it. Publish it from its page when you’re ready.' : 'People can now find it and apply to your roles.'}</Text>
        </Animated.View>
        <View className="mt-9 w-full gap-3">
          <Button label="View project" full onPress={() => { const id = created.id; reset(); router.push(`/project/${id}`); }} />
          <Button label="Create another" variant="secondary" full onPress={reset} />
        </View>
      </View>
    );
  }

  const serif = roomy ? SERIF : undefined;
  const previewRoles = roles.map((r) => ({ title: r, hours: infoOf(r).hours, skills: infoOf(r).skills.split(',').map((x) => x.trim()).filter(Boolean) }));
  const preview = (
    <StudioPreview title={title} pitch={pitch} category={category} stage={stage} level={level} coverUri={coverUri} tech={tech} roles={previewRoles} isRemote={collab.isRemote} international={collab.acceptsInternational} country={collab.country} weeks={roadmapWeeks} milestones={drafts.length} hours={projHours} />
  );
  const previewBig = (
    <StudioPreview large title={title} pitch={pitch} category={category} stage={stage} level={level} coverUri={coverUri} tech={tech} roles={previewRoles} isRemote={collab.isRemote} international={collab.acceptsInternational} country={collab.country} weeks={roadmapWeeks} milestones={drafts.length} hours={projHours} />
  );
  const time = (n: number) => new Date(n).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const draftLine = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, flexWrap: 'wrap' }} accessibilityLiveRegion="polite">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        {savedAt && !saveFailed ? <Check size={14} color={colors.live} strokeWidth={3} /> : null}
        <Text variant="caption" style={{ fontSize: 13, color: saveFailed ? colors.danger : colors.faint }}>{saveFailed ? 'Couldn’t save a draft on this device' : savedAt ? `Draft saved locally · ${time(savedAt)}` : 'Your progress saves automatically on this device'}</Text>
      </View>
      {savedAt ? <PressableScale onPress={discardDraft} hitSlop={8} haptic={false} accessibilityLabel="Discard draft"><Text variant="strong" style={{ fontSize: 13, textDecorationLine: 'underline' }}>Discard draft</Text></PressableScale> : null}
    </View>
  );

  const big = (invalid?: boolean) => ({ borderBottomWidth: 1, borderBottomColor: invalid ? colors.danger : WEB_EXTRA.borderStrong, paddingVertical: 8, color: colors.ink, fontFamily: 'Geist_400Regular', ...(serif ?? {}) } as const);
  const kicker = (t: string) => <Text variant="label" style={{ marginBottom: 4 }}>{t}</Text>;

  const stages: ReactNode[] = [
    // 0 — Idea
    <View key="idea" style={{ flexDirection: roomy ? 'row' : 'column', gap: roomy ? 48 : 24, alignItems: 'flex-start' }}>
      <View style={{ flex: 1, minWidth: 0, width: '100%', gap: roomy ? 28 : 24 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 }} accessibilityLabel="Start from a template">
        <Text variant="label">Start from</Text>
        {TEMPLATES.map((t) => <Chip key={t.id} size="sm" label={t.name} active={tpl?.id === t.id} onPress={() => (tpl?.id === t.id ? clearTemplate() : applyTemplate(t))} />)}
        <Chip size="sm" label="Blank" active={!tpl} onPress={() => { if (tpl) clearTemplate(); }} />
        <Text variant="caption" className="text-[12.5px]">optional</Text>
      </View>
      <Field label="Project name *" big value={title} onChangeText={(v) => { setTitle(v); setErrors({}); }} placeholder="e.g. AI Study Assistant" maxLength={LIMITS.title} counter={LIMITS.title} error={errors.title} help="Short and easy to say, 2 to 60 characters." />
      <View style={{ gap: 6 }}>
        <Text variant="strong" style={{ fontSize: 15, fontFamily: 'Geist_600SemiBold' }}>One-line pitch *</Text>
        <FieldHelp big text="What it is and who it is for, in one sentence." />
        <TextInput value={pitch} onChangeText={(v) => { setPitch(v); setErrors({}); }} placeholderTextColor={colors.faint} selectionColor={colors.ink} maxLength={LIMITS.pitch} maxFontSizeMultiplier={1.25} accessibilityLabel="One-line pitch" multiline textAlignVertical="top"
          style={{ minHeight: 84, borderWidth: 1, borderColor: errors.pitch ? colors.danger : WEB_EXTRA.borderStrong, borderRadius: 12, padding: 16, fontSize: 16, lineHeight: 24, color: colors.ink, backgroundColor: colors.surface, fontFamily: 'Geist_400Regular' }} />
        <View className="flex-row justify-between gap-3"><Text variant="caption" className={`flex-1 text-[12.5px] ${errors.pitch ? 'text-danger' : ''}`}>{errors.pitch ?? `Shown on every card. At least ${MIN.pitch} characters.`}</Text><Text variant="caption" className="font-mono text-[12.5px]">{pitch.length} / {LIMITS.pitch}</Text></View>
      </View>
      <View style={{ gap: 8 }}>
        <Text variant="strong" style={{ fontSize: 15, fontFamily: 'Geist_600SemiBold' }}>Cover image <Text variant="caption">optional</Text></Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16, borderWidth: 1, borderColor: colors.line, borderRadius: 14, backgroundColor: colors.surface, padding: 14 }}>
          <CoverArt category={category ?? 'Software'} name={title || 'P'} uri={coverUri ?? undefined} size={88} radius={12} />
          <View style={{ flex: 1, gap: 10 }}>
            <Text variant="body" style={{ fontSize: 14.5 }}>{coverUri ? 'Your image will be the cover.' : `${title.trim() || 'Your project'} uses a generated cover until you add one.`}</Text>
            <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
              <Button label="Upload image" size="sm" variant="secondary" onPress={async () => { try { const u = await pickImage([16, 9], 1080); if (u) setCoverUri(u); } catch { warn(); Alert.alert('Couldn’t open photos', 'Please try again.'); } }} />
              {coverUri ? <Button label="Use generated" size="sm" variant="secondary" onPress={() => setCoverUri(null)} /> : null}
            </View>
          </View>
        </View>
      </View>
      </View>
      <View style={{ flex: 1, minWidth: 0, width: '100%', gap: roomy ? 28 : 24 }}>
      <View style={{ gap: 10 }}>
        <Text variant="strong" style={{ fontSize: 15, fontFamily: 'Geist_600SemiBold' }}>Category *</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }} accessibilityLabel="Category">
          {CATEGORIES.map((c) => {
            const Icon = CATEGORY_ICON[c] ?? Layers; const on = category === c;
            return (
              <PressableScale key={c} onPress={() => { setCategory(c); setErrors({}); }} haptic={false} to={0.985} accessibilityLabel={`${c}${on ? ', selected' : ''}`} style={{ flexGrow: 1, flexBasis: roomy ? 150 : '46%' }}>
                <View style={{ borderWidth: 1, borderColor: on ? colors.ink : colors.line, borderRadius: 14, backgroundColor: on ? colors.ink : colors.surface, padding: 16, gap: 14, minHeight: 92 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Icon size={20} color={on ? colors.onInk : colors.mute} /></View>
                  <Text variant="strong" style={{ fontSize: 15, color: on ? colors.onInk : colors.ink }}>{c}</Text>
                </View>
              </PressableScale>
            );
          })}
        </View>
        <Text variant="caption" className={`text-[12.5px] ${errors.category ? 'text-danger' : ''}`}>{errors.category ?? 'Pick the one that best describes who it is for.'}</Text>
      </View>
      <View style={{ gap: 8 }}>
        <Text variant="strong" style={{ fontSize: 15, fontFamily: 'Geist_600SemiBold' }}>Technologies and tags *</Text>
        <FieldHelp big text="Type one and press return. Add as many as the project uses." />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, minHeight: 54, borderWidth: 1, borderColor: WEB_EXTRA.borderStrong, borderRadius: 12, backgroundColor: colors.surface, paddingHorizontal: 12, paddingVertical: 8 }}>
          {tech.map((t) => (
            <PressableScale key={t} onPress={() => setTech((l) => l.filter((x) => x !== t))} haptic={false} hitSlop={6} accessibilityLabel={`Remove ${t}`}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: colors.line, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5, backgroundColor: colors.bg }}><Text variant="strong" style={{ fontSize: 14 }}>{t}</Text><X size={13} color={colors.mute} /></View>
            </PressableScale>
          ))}
          <TextInput value={techInput} onChangeText={setTechInput} onSubmitEditing={addTech} onBlur={addTech} blurOnSubmit={false} returnKeyType="done" maxLength={30} accessibilityLabel="Add a technology" placeholder={tech.length ? 'Add more' : 'e.g. React'} placeholderTextColor={colors.faint} selectionColor={colors.ink} maxFontSizeMultiplier={1.25} style={{ flex: 1, minWidth: 140, height: 34, fontSize: 15, color: colors.ink, fontFamily: 'Geist_400Regular' }} />
        </View>
        <Text variant="caption" className={`text-[12.5px] ${errors.tech ? 'text-danger' : ''}`}>{errors.tech ?? 'These are matched against teammates’ skills.'}</Text>
      </View>
      </View>
    </View>,

    // 1 — Vision (and the first sprint)
    <View key="vision" style={{ gap: roomy ? 30 : 24 }}>
      <View style={{ flexDirection: 'row', gap: 6, padding: 5, borderRadius: 14, backgroundColor: WEB_EXTRA.sunken, alignSelf: 'flex-start' }} accessibilityLabel="Parts of this stage">
        {['The vision', 'Your first sprint'].map((n, i) => (
          <PressableScale key={n} onPress={() => { setVisionTab(i); }} haptic={false} accessibilityLabel={i === 0 ? 'Show the vision' : 'Show your first sprint'}>
            <View style={{ paddingHorizontal: 18, paddingVertical: 10, borderRadius: 10, backgroundColor: visionTab === i ? colors.surface : 'transparent', borderWidth: visionTab === i ? 1 : 0, borderColor: colors.line }}><Text variant="strong" style={{ fontSize: 14.5, fontWeight: visionTab === i ? '600' : '400', color: visionTab === i ? colors.ink : colors.mute }}>{n}</Text></View>
          </PressableScale>
        ))}
      </View>
      {visionTab === 0 ? (
        <View style={{ gap: roomy ? 34 : 28 }}>
      <CopilotPanel roomy={roomy} onPlan={choosePlan}
        ctx={{ name: title.trim(), pitch: pitch.trim(), category: category ?? '', description: description.trim(), tech, weeks: roadmapWeeks, hoursPerWeek: projHours, skills: me.skills ?? [] }} />
      <Field label="The problem and your solution *" big multiline value={description} onChangeText={(v) => { setDescription(v); setErrors({}); }} help="What problem are you solving, and how will you solve it?" maxLength={2400} error={errors.problem} hint={`${wordCount(description)} of ${LIMITS.problemWords} words`} />
      <View style={{ flexDirection: roomy ? 'row' : 'column', gap: 20 }}>
        <View style={{ flex: 1 }}><Field label="In V1 *" big multiline value={mvpIn} onChangeText={(v) => { setMvpIn(v); setErrors({}); }} help="The features the first version must have." maxLength={LIMITS.scope} error={errors.mvpIn} /></View>
        <View style={{ flex: 1 }}><Field label="Out of scope *" big multiline value={mvpOut} onChangeText={(v) => { setMvpOut(v); setErrors({}); }} help="What you will not build in V1." maxLength={LIMITS.scope} error={errors.mvpOut} /></View>
      </View>
      <Block roomy={roomy} title="Where is it today?">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>{STAGES.map((s) => <Tile key={s.v} label={s.label} hint={s.hint} on={stage === s.v} onPress={() => setStage(s.v)} />)}</View>
      </Block>
      <Block roomy={roomy} title="Where the work lives" sub="All optional. Add whichever your project uses; you can add or change them later.">
        <Field label="GitHub repository" value={links.github} onChangeText={(v) => setLinks((l) => ({ ...l, github: v }))} placeholder="github.com/you/repo" autoCapitalize="none" autoCorrect={false} keyboardType="url" error={errors.github} />
        <Field label="Figma canvas" value={links.figma} onChangeText={(v) => setLinks((l) => ({ ...l, figma: v }))} placeholder="figma.com/file/…" autoCapitalize="none" autoCorrect={false} keyboardType="url" error={errors.figma} />
        <Field label="Discord or Slack invite" value={links.discord} onChangeText={(v) => setLinks((l) => ({ ...l, discord: v }))} placeholder="discord.gg/…" autoCapitalize="none" autoCorrect={false} keyboardType="url" error={errors.discord} />
      </Block>
        </View>
      ) : (
      <View accessibilityLabel="Your first sprint" style={{ backgroundColor: WEB_EXTRA.sunken, borderRadius: 20, padding: roomy ? 28 : 18, gap: 20 }}>
        <View style={{ gap: 4 }}>
          <Text variant="label">Your first sprint</Text>
          <Text variant="hero" accessibilityRole="header" style={[serif, { fontSize: roomy ? 32 : 24, lineHeight: roomy ? 36 : 29 }]}>How you’ll get started</Text>
          <Text variant="body" style={{ fontSize: roomy ? 15.5 : 14 }}>Assembly suggests milestones from your idea. Change anything; you approve the plan by publishing.</Text>
        </View>
        <View style={{ flexDirection: roomy ? 'row' : 'column', gap: 12 }}>
          <View style={{ flex: 1, backgroundColor: colors.surface, borderRadius: 14, padding: 16, gap: 6 }}>
            <View className="flex-row items-center justify-between"><Text variant="strong" className="text-[14.5px]">Expected timeline</Text><Stepper value={roadmapWeeks} min={1} max={104} suffix="wk" onChange={changeWeeks} /></View>
            <Text variant="caption" className="text-[12.5px]">Any length. You work through it in sprints of up to {SPRINT_MAX_DAYS} days{roadmapWeeks * 7 > SPRINT_MAX_DAYS ? `, about ${Math.ceil((roadmapWeeks * 7) / SPRINT_MAX_DAYS)} sprints` : ''}, with a short review between them.</Text>
          </View>
          <View style={{ flex: 1, backgroundColor: colors.surface, borderRadius: 14, padding: 16, gap: 6 }}>
            <View className="flex-row items-center justify-between"><Text variant="strong" className="text-[14.5px]">Proposed sprint length</Text><Stepper value={sprintDays} min={SPRINT_MIN_DAYS} max={SPRINT_MAX_DAYS} suffix="days" onChange={setSprintDays} /></View>
            <Text variant="caption" className="text-[12.5px]">A proposal. The clock starts only when you press Start sprint · up to {SPRINT_MAX_DAYS} days</Text>
          </View>
        </View>
        <SprintTimeline drafts={drafts} weeks={roadmapWeeks} />
        <RoadmapEditor drafts={drafts} onChange={(d) => { setDrafts(d); setRoadmapTouched(true); setErrors({}); }} weeks={roadmapWeeks} kind={kind} onRegenerate={() => { select(); suggest(); setRoadmapTouched(false); }} error={errors.roadmap} />
      </View>
      )}
    </View>,

    // 2 — Team
    <TeamBoard key="team" roomy={roomy} roles={roles} info={infoOf} onInfo={setInfo} onToggle={removeRole} onAdd={addRole} selected={selectedRole} onSelect={setSelectedRole} error={errors.roles} />,

    // 3 — Collaboration
    <View key="collab" style={{ flexDirection: roomy ? 'row' : 'column', gap: roomy ? 48 : 26, alignItems: 'flex-start' }}>
      <View style={{ flex: 1, minWidth: 0, width: '100%', gap: roomy ? 30 : 26 }}>
      <Block roomy={false} title="Where does the team work">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
          {([[true, 'Remote', 'Anywhere, async first', Globe], [false, 'On-site', 'Meet on a campus or in a city', MapPin]] as const).map(([v, label, hint, Icon]) => {
            const on = collab.isRemote === v;
            return (
              <PressableScale key={label} onPress={() => setCollab((c) => ({ ...c, isRemote: v }))} haptic={false} to={0.985} accessibilityLabel={`${label}. ${hint}${on ? '. Selected' : ''}`} style={{ flexGrow: 1, flexBasis: 220 }}>
                <View style={{ borderWidth: 1, borderColor: on ? colors.ink : colors.line, borderRadius: 14, backgroundColor: on ? colors.ink : colors.surface, padding: 18, gap: 14 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <View style={{ width: 36, height: 36, borderRadius: 9, backgroundColor: on ? 'rgba(255,255,255,0.14)' : WEB_EXTRA.sunken, alignItems: 'center', justifyContent: 'center' }}><Icon size={18} color={on ? colors.onInk : colors.mute} /></View>
                  </View>
                  <View><Text variant="strong" style={{ fontSize: 16, color: on ? colors.onInk : colors.ink }}>{label}</Text><Text variant="caption" style={{ fontSize: 13, color: on ? colors.onInk : undefined, opacity: on ? 0.8 : 1 }}>{hint}</Text></View>
                </View>
              </PressableScale>
            );
          })}
        </View>
      </Block>
      <DropdownField big label={collab.isRemote ? 'Country (optional for remote projects)' : 'Country *'} error={errors.country} value={collab.country} placeholder="Choose a country" icon={<Globe size={16} color={colors.ink} />}
        options={[{ value: '', label: 'Not specified' }, ...COUNTRIES.map((c) => ({ value: c.name, label: `${flag(c.name)}  ${c.name}` }))]} onChange={(v) => setCollab((c) => ({ ...c, country: v || null }))} />
      <View style={{ gap: 10 }}>
        <Text variant="strong" style={{ fontSize: 15, fontFamily: 'Geist_600SemiBold' }}>How the team communicates *</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {COMMUNICATION.map((c) => <Chip key={c} label={c} active={collab.communication === c} onPress={() => { setErrors({}); setCollab((x) => ({ ...x, communication: x.communication === c ? '' : c })); }} />)}
        </View>
        {errors.communication ? <Text variant="caption" className="text-danger" style={{ fontSize: 13 }}>{errors.communication}</Text> : null}
      </View>
      <View style={{ gap: 10 }}>
        <Text variant="strong" style={{ fontSize: 15, fontFamily: 'Geist_600SemiBold' }}>Languages *</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {LANGUAGES.slice(0, 10).map((l) => <Chip key={l} label={l} tone="brand" active={collab.languages.includes(l)} onPress={() => setCollab((c) => ({ ...c, languages: c.languages.includes(l) ? c.languages.filter((x) => x !== l) : [...c.languages, l] }))} />)}
        </View>
      </View>
      </View>
      <View style={{ flex: 1, minWidth: 0, width: '100%', gap: roomy ? 30 : 26 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16, borderWidth: 1, borderColor: colors.line, borderRadius: 14, backgroundColor: colors.surface, padding: 18 }}>
        <View style={{ flex: 1 }}>
          <Text variant="strong" style={{ fontSize: 16 }}>{`Open to teammates outside ${collab.country ?? 'your country'}`}</Text>
          <Text variant="caption" style={{ fontSize: 13 }}>{collab.acceptsInternational ? 'Applicants from other countries can apply.' : 'Only applicants from your country can apply.'}</Text>
        </View>
        <Switch value={collab.acceptsInternational} onValueChange={(v) => { select(); setCollab((c) => ({ ...c, acceptsInternational: v })); }} accessibilityLabel="International applicants welcome" trackColor={{ false: colors.line, true: colors.ink }} thumbColor={colors.surface} ios_backgroundColor={colors.line} />
      </View>
      <Block roomy={false} title="Weekly commitment, whole project" sub="About how many hours a week you hope each teammate can give. Every seat has its own hours too.">
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderWidth: 1, borderColor: colors.line, borderRadius: 14, backgroundColor: colors.surface, padding: 16 }}>
          <Text variant="strong" style={{ fontSize: 15.5 }}>Hours per person, per week</Text>
          <Stepper value={projHours} min={1} max={40} suffix="h/week" onChange={setProjHours} />
        </View>
      </Block>
      <Block roomy={false} title="Experience level for the project">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>{LEVELS.map((l) => <Tile key={l.v} label={l.v === 'Beginner' ? 'Beginner friendly' : l.v} hint={l.hint} on={level === l.v} onPress={() => setLevel(l.v)} />)}</View>
        <Text variant="caption" style={{ fontSize: 12.5 }}>This sets expectations for the project as a whole. It is never a requirement on a single role.</Text>
      </Block>
      </View>
    </View>,

    // 4 — Launch
    category ? (() => {
      const ok = (e: Record<string, string>, ...keys: string[]) => keys.every((k) => !e[k]);
      const e0 = errorsFor(0), e1 = errorsFor(1), e2 = errorsFor(2), e3 = errorsFor(3);
      const checks: [string, boolean][] = [
        ['Name and pitch', ok(e0, 'title', 'pitch', 'category', 'tech')],
        ['Problem and solution', ok(e1, 'problem', 'mvpIn', 'mvpOut')],
        [`${roles.length} role${roles.length === 1 ? '' : 's'} with skills and hours`, ok(e2, 'roles')],
        [`First sprint has ${drafts.length} milestone${drafts.length === 1 ? '' : 's'}`, ok(e1, 'roadmap')],
        ['Collaboration settings', ok(e3, 'communication', 'country', 'languages')],
      ];
      return (
        <View key="launch" style={{ flexDirection: roomy ? 'row' : 'column', gap: roomy ? 40 : 20, alignItems: 'flex-start' }}>
          <View style={{ flex: 1, minWidth: 0, width: roomy ? undefined : '100%', borderWidth: 1, borderColor: colors.line, borderRadius: 16, backgroundColor: colors.surface, overflow: 'hidden' }}>
            <CoverArt category={category} name={title} uri={coverUri ?? undefined} height={roomy ? 180 : 140} radius={0} />
            <View style={{ paddingHorizontal: roomy ? 32 : 18, paddingBottom: 12 }}>
              <Review label="Idea" to={0} edit={edit} roomy={false}>
                <View className="flex-row flex-wrap gap-2"><Tag label={category} /><Tag tone="accent" label={stageWord(stage)} />{level !== 'Any' ? <Tag label={level === 'Beginner' ? 'Beginner friendly' : level} /> : null}</View>
                <Text variant="hero" style={[serif, { fontSize: roomy ? 34 : 26, lineHeight: roomy ? 38 : 31 }]}>{title}</Text>
                <Text variant="body" style={{ fontSize: 16, lineHeight: 24 }}>{pitch}</Text>
                <Text variant="caption" style={{ fontSize: 13 }}>Founder {me.name}</Text>
              </Review>
              <Review label="Vision" to={1} edit={edit} roomy={false}>
                <Text variant="body" style={{ fontSize: 15.5, lineHeight: 23 }}>{description}</Text>
                <View className="gap-1"><Text variant="strong" className="text-[13px] text-mute">In V1</Text><Text variant="body" style={{ fontSize: 15 }}>{mvpIn}</Text></View>
                <View className="gap-1"><Text variant="strong" className="text-[13px] text-mute">Out of scope</Text><Text variant="body" style={{ fontSize: 15 }}>{mvpOut}</Text></View>
              </Review>
              <Review label="Technologies" to={0} edit={edit} roomy={false}>
                {tech.length > 0 ? <View className="flex-row flex-wrap gap-2">{tech.map((t) => <Chip key={t} size="sm" label={t} icon={<X size={12} color={colors.mute} />} onPress={() => setTech((l) => l.filter((x) => x !== t))} />)}</View> : <Text variant="caption" className="text-[14px]">None added</Text>}
              </Review>
              <Review label="Roles" to={2} edit={edit} roomy={false}>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
                  {roles.map((r) => <View key={r} style={{ flexGrow: 1, flexBasis: 220, borderWidth: 1, borderColor: colors.line, borderRadius: 12, padding: 14, gap: 2 }}><Text variant="strong" style={{ fontSize: 15.5 }}>{r}</Text><Text variant="caption" className="font-mono" style={{ fontSize: 12.5 }}>{infoOf(r).hours} h/wk</Text>{infoOf(r).description.trim() ? <Text variant="body" style={{ fontSize: 14 }} numberOfLines={2}>{infoOf(r).description.trim()}</Text> : null}<Text variant="caption" style={{ fontSize: 12.5 }}>{infoOf(r).skills}</Text></View>)}
                </View>
              </Review>
              <Review label="First sprint" to={1} sub={1} edit={edit} roomy={false}>
                <Text variant="caption" style={{ fontSize: 13.5 }}>{roadmapWeeks}-week roadmap · first sprint {sprintDays} days · the clock starts when you start it</Text>
                <SprintTimeline drafts={drafts} weeks={roadmapWeeks} />
              </Review>
              <Review label="Collaboration" to={3} edit={edit} roomy={false} last>
                <View className="flex-row flex-wrap gap-2">
                  {collab.isRemote ? <Tag label="Remote" /> : <Tag label="On-site" />}
                  {collab.acceptsInternational ? <Tag tone="live" label="International welcome" /> : <Tag label="Local applicants only" />}
                  {collab.country ? <Tag label={`${flag(collab.country)} ${collab.country}`} /> : null}
                  {collab.communication ? <Tag label={collab.communication} /> : null}
                </View>
                <Text variant="body" style={{ fontSize: 15 }}>About {projHours} hours a week per person · {collab.languages.join(', ') || 'English'}</Text>
              </Review>
            </View>
          </View>
          <View style={{ width: roomy ? 300 : '100%', gap: 14 }}>
            <View style={{ borderWidth: 1, borderColor: colors.line, borderRadius: 14, backgroundColor: colors.surface, padding: 20, gap: 12 }} accessibilityLabel="Before you launch">
              <Text variant="heading" style={[serif, { fontSize: 20 }]}>Before you launch</Text>
              {checks.map(([label, done]) => (
                <View key={label} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  {done ? <Check size={16} color={colors.live} strokeWidth={3} /> : <X size={16} color={colors.danger} strokeWidth={3} />}
                  <Text variant="body" style={{ fontSize: 14.5, flex: 1 }}>{label}{done ? '' : ' (needs attention)'}</Text>
                </View>
              ))}
            </View>
            <View style={{ backgroundColor: WEB_EXTRA.sunken, borderRadius: 14, padding: 20, gap: 6 }}>
              <Text variant="strong" style={{ fontSize: 15 }}>What happens next</Text>
              <Text variant="body" style={{ fontSize: 14 }}>Your project goes live in Discover. Applicants appear in Manage, under Roles and applicants. You approve each one.</Text>
              <Text variant="caption" style={{ fontSize: 13, marginTop: 4 }}>Launching also approves your first-sprint roadmap. You can change the roadmap, tech and links any time after posting.{tpl ? ` Started from the ${tpl.name} template.` : ''}</Text>
            </View>
          </View>
        </View>
      );
    })() : null,
  ];

  const nextName = STEPS[step + 1];
  const launchLabel = `Launch ${title.trim() || 'project'}`;
  const primaryLabel = step === LAUNCH ? (busy ? 'Publishing…' : launchLabel) : fromReview ? 'Back to review' : step === 1 && visionTab === 0 ? (roomy ? 'Continue to your first sprint' : 'Continue') : roomy ? `Continue to ${nextName}` : 'Continue';
  const onPrimary = step === LAUNCH ? () => publish(false) : next;
  const backLabel = step === 0 ? 'Cancel' : step === 1 && visionTab === 1 ? 'Back to the vision' : roomy ? `Back to ${STEPS[step - 1]}` : 'Back';

  const tabs = roomy ? (
    <View style={{ flexDirection: 'row' }} accessibilityLabel="Stages">
      {STEPS.map((n, i) => {
        const on = i === step, done = i < step, reach = i <= maxStep;
        return (
          <PressableScale key={n} onPress={() => reach && goTo(i)} disabled={!reach} haptic={false} accessibilityLabel={`Stage ${i + 1}, ${n}${on ? ', current' : done ? ', done' : ''}`} style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 14, paddingHorizontal: 4, borderBottomWidth: 2, borderBottomColor: on || done ? colors.ink : colors.line }}>
              <View style={{ width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: on || done ? colors.ink : 'transparent', borderWidth: on || done ? 0 : 1, borderColor: WEB_EXTRA.borderStrong }}>
                {done ? <Check size={13} color={colors.onInk} strokeWidth={3} /> : <Text variant="strong" style={{ fontSize: 12, color: on ? colors.onInk : colors.faint }}>{i + 1}</Text>}
              </View>
              <Text variant="strong" style={{ fontSize: 15, color: on ? colors.ink : reach ? colors.mute : colors.faint, fontWeight: on ? '600' : '400' }}>{n}</Text>
            </View>
          </PressableScale>
        );
      })}
    </View>
  ) : null;

  const heading = (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <Text variant="label">{`Step ${step + 1} of ${STEPS.length}`}</Text>
        {roomy ? <PressableScale onPress={() => setBigPreview(true)} haptic={false} hitSlop={8} accessibilityLabel="View live preview"><Text variant="strong" style={{ fontSize: 14, textDecorationLine: 'underline' }}>View live preview</Text></PressableScale> : null}
      </View>
      <Text variant="hero" accessibilityRole="header" style={[serif, roomy ? { fontSize: 44, lineHeight: 48, letterSpacing: -1 } : { fontSize: 28, lineHeight: 33 }]}>{TITLES[step]}</Text>
      <Text variant="body" style={{ fontSize: roomy ? 17 : 15, maxWidth: 640 }}>{SUBS[step]}</Text>
    </View>
  );
  const banner = restoredAt && hydrated ? (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, backgroundColor: colors.accentSoft, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 12 }}>
      <Text variant="body" style={{ fontSize: 14, flex: 1 }}>Welcome back. We restored your unfinished project from {new Date(restoredAt).toLocaleDateString([], { month: 'short', day: 'numeric' })} {time(restoredAt)}.</Text>
      <PressableScale onPress={() => setRestoredAt(null)} hitSlop={8} haptic={false} accessibilityLabel="Dismiss"><X size={16} color={colors.ink} /></PressableScale>
    </View>
  ) : null;
  const content = (
    <Animated.View key={step} entering={FadeInRight.duration(260)}>
      {stages[step]}
    </Animated.View>
  );
  const width = step === 1 ? (visionTab === 1 ? 900 : 760) : step === 2 ? 900 : 1040;

  if (!chosen && hydrated && !restoredAt && step === 0) return <CreateChooser roomy={roomy} onScratch={() => setChosen(true)} />;

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} className="flex-1 bg-bg">
      {roomy ? (
        <ScrollView ref={scrollRef} style={{ flex: 1 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ width: '100%', maxWidth: 1180, alignSelf: 'center', paddingHorizontal: 48, paddingBottom: 80 }}>
          {tabs}
          <View style={{ width: '100%', maxWidth: width, alignSelf: 'center', paddingTop: 36, gap: 28 }}>
            {banner}
            {heading}
            {content}
            <View style={{ borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <PressableScale onPress={back} haptic={false} hitSlop={8}><Text variant="strong" className="text-[14px]">‹  {backLabel}</Text></PressableScale>
              {step === LAUNCH ? <Text variant="caption" style={{ fontSize: 13 }}>Visible to everyone once launched</Text> : null}
              <View style={{ flexDirection: 'row', gap: 10 }}>
                {step === LAUNCH ? <Button label="Save as draft" variant="secondary" disabled={busy} onPress={() => publish(true)} /> : null}
                <Button label={primaryLabel} disabled={busy} onPress={onPrimary} />
              </View>
            </View>
            {draftLine}
          </View>
        </ScrollView>
      ) : (
        <>
          <View style={[{ paddingTop: insets.top + 8 }, head]} className="px-5 pb-2">
            <View className="flex-row items-center justify-between">
              <PressableScale onPress={back} hitSlop={8} to={0.92} accessibilityLabel="Back"><View className="h-10 w-10 justify-center"><ChevronLeft size={26} color={colors.ink} /></View></PressableScale>
              <Text variant="strong" style={{ fontSize: 15 }}>Create project</Text>
              <Text variant="caption" style={{ fontSize: 13, color: saveFailed ? colors.danger : colors.faint }}>{saveFailed ? 'Not saved' : savedAt ? 'Saved' : ''}</Text>
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 }}>
              <Text variant="strong" style={{ fontSize: 15 }}>{STEPS[step]}</Text>
              <Text variant="label">{`Step ${step + 1} of ${STEPS.length}`}</Text>
            </View>
            <View accessibilityRole="image" style={{ flexDirection: 'row', gap: 4, marginTop: 8 }} accessibilityLabel={`Stage ${step + 1} of ${STEPS.length}, ${STEPS[step]}`}>
              {STEPS.map((n, i) => <View key={n} style={{ flex: 1, height: 3, borderRadius: 2, backgroundColor: i <= step ? colors.ink : colors.line }} />)}
            </View>
          </View>
          <ScrollView ref={scrollRef} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={[{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: step === LAUNCH ? 200 : 140, gap: 18 }, pageBody]}>
            {banner}
            {heading}
            {previewOpen ? preview : null}
            <PressableScale onPress={() => setPreviewOpen((v) => !v)} hitSlop={8} haptic={false} accessibilityLabel={previewOpen ? 'Hide preview' : 'Show preview'}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderWidth: 1, borderColor: colors.line, borderRadius: 14, backgroundColor: colors.surface, paddingHorizontal: 16, height: 52 }}><Text variant="body" style={{ fontSize: 15 }}>Preview in Discover</Text><Text variant="strong" style={{ fontSize: 15 }}>{previewOpen ? 'Hide' : 'Show'}  ›</Text></View>
            </PressableScale>
            {content}
            {draftLine}
          </ScrollView>
          <View style={[{ paddingBottom: Math.max(insets.bottom, 14) }, bar]} className="absolute bottom-0 left-0 right-0 border-t border-line bg-bg px-5 pt-3">
            {step === LAUNCH ? <View style={{ marginBottom: 10 }}><Button label="Save as draft (only you see it)" variant="secondary" full disabled={busy} onPress={() => publish(true)} /></View> : null}
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <View style={{ width: 110 }}><Button label="Back" variant="secondary" full onPress={back} /></View>
              <View style={{ flex: 1 }}><Button label={primaryLabel} full disabled={busy} onPress={onPrimary} /></View>
            </View>
          </View>
        </>
      )}
      <Modal visible={bigPreview} transparent animationType="fade" onRequestClose={() => setBigPreview(false)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(20,20,19,0.55)', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <PressableScale onPress={() => setBigPreview(false)} haptic={false} accessibilityLabel="Close preview" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}><View style={{ flex: 1 }} /></PressableScale>
          <View ref={previewLabel as never} accessibilityViewIsModal style={{ width: '100%', maxWidth: 820, maxHeight: '92%', backgroundColor: colors.bg, borderRadius: 22, overflow: 'hidden' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 26, paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: colors.line }}>
              <Text variant="label">Live preview · how it looks in Discover</Text>
              <Button label="Close preview" size="sm" variant="secondary" onPress={() => setBigPreview(false)} />
            </View>
            <ScrollView contentContainerStyle={{ padding: 26, gap: 12 }}>
              {previewBig}
              <Text variant="caption" style={{ fontSize: 13 }}>It updates as you build. Nothing is published until you launch.</Text>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

/** One part of the launch review, with a way back to its stage. */
function Review({ label, to, sub, edit, children, roomy, last }: { label: string; to: number; sub?: number; edit: (to: number, sub?: number) => void; children: ReactNode; roomy: boolean; last?: boolean }) {
  return (
    <View style={{ flexDirection: roomy ? 'row' : 'column', gap: roomy ? 28 : 8, paddingVertical: 22, borderBottomWidth: last ? 0 : 1, borderBottomColor: colors.line }}>
      <View style={{ width: roomy ? 150 : undefined, flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text variant="label">{label}</Text>
        {roomy ? null : <PressableScale onPress={() => edit(to, sub)} hitSlop={10} haptic={false} accessibilityLabel={`Edit ${label}`}><Text variant="strong" style={{ color: colors.accentInk, fontSize: 14, textDecorationLine: 'underline' }}>Edit in {STEPS[to]}</Text></PressableScale>}
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 10 }}>{children}</View>
      {roomy ? <PressableScale onPress={() => edit(to, sub)} hitSlop={10} haptic={false} accessibilityLabel={`Edit ${label}`}><Text variant="strong" style={{ color: colors.accentInk, fontSize: 14, textDecorationLine: 'underline' }}>Edit</Text></PressableScale> : null}
    </View>
  );
}

/** The first thing Create Project shows: build it with the Copilot (recommended), or the manual form. */
function CreateChooser({ roomy, onScratch }: { roomy: boolean; onScratch: () => void }) {
  const insets = useSafeAreaInsets();
  const card = (title: string, body: string, cta: string, onPress: () => void, primary?: boolean) => (
    <PressableScale onPress={onPress} to={0.99} haptic={false} accessibilityLabel={`${title}. ${body}`} style={{ flex: 1, minWidth: 260 }}>
      <View style={{ flex: 1, borderWidth: primary ? 2 : 1, borderColor: primary ? colors.ink : colors.line, borderRadius: 20, backgroundColor: colors.surface, padding: roomy ? 28 : 20, gap: 10 }}>
        {primary ? <Text variant="label" style={{ color: colors.ink }}>Recommended</Text> : null}
        <Text variant="title" style={{ fontSize: roomy ? 22 : 19 }}>{title}</Text>
        <Text variant="body" style={{ fontSize: 14.5, lineHeight: 21 }}>{body}</Text>
        <View style={{ marginTop: 'auto', paddingTop: 8, flexDirection: 'row' }}><Button label={cta} variant={primary ? 'primary' : 'secondary'} onPress={onPress} /></View>
      </View>
    </PressableScale>
  );
  return (
    <ScrollView className="flex-1 bg-bg" contentContainerStyle={{ padding: roomy ? 48 : 20, paddingTop: roomy ? 56 : insets.top + 24, gap: 24, maxWidth: 1000, width: '100%', alignSelf: 'center' }}>
      <View style={{ gap: 6 }}>
        <Text variant="hero" accessibilityRole="header" style={{ fontSize: roomy ? 34 : 26 }}>Create a project</Text>
        <Text variant="body" style={{ fontSize: 15 }}>Turn an idea into a project people can understand, join and build with you.</Text>
      </View>
      <View style={{ flexDirection: roomy ? 'row' : 'column', gap: 16, alignItems: 'stretch' }}>
        {card('Create with Copilot', 'Tell Copilot your idea in a short conversation. It writes the pitch, the problem and solution, what V1 includes, the people you need and your first sprint, and you edit everything before it goes live.', 'Create with Copilot', () => router.push('/create-copilot' as never), true)}
        {card('Start from scratch', 'Fill in the project form yourself, step by step. AI is optional there: you can ignore it completely.', 'Start from scratch', onScratch)}
      </View>
    </ScrollView>
  );
}
