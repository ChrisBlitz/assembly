import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { ChevronLeft, Plus, Sparkles, X } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native';
import { Alert } from '@/lib/alert';
import { resolveTag, tagSuggestions } from '@/lib/tagCheck';
import { TagSuggest } from '@/components/TagSuggest';
import Animated, { FadeIn, FadeInRight } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { CoverArt } from '@/components/ui/CoverArt';
import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import { track } from '@/lib/activation';
import { CATEGORIES } from '@/lib/categories';
import { friendlyMessage } from '@/lib/errors';
import { deviceTimezone } from '@/lib/geo';
import { select, success, warn } from '@/lib/haptics';
import { pickStarters } from '@/lib/starterPicks';
import { actions, useStore } from '@/lib/store';
import { colors } from '@/theme';
import type { Category, ExperienceLevel } from '@/types';
import { SERIF, usePage, usePageTitle, useShell } from '@/lib/layout';
import { CreateStepper, ProfilePreview } from '@/components/CreateSide';
import { OnboardingWeb } from '@/components/OnboardingWeb';

const LEVELS: { key: ExperienceLevel; title: string; hint: string }[] = [
  { key: 'Beginner', title: 'Just starting', hint: 'New to building with a team. I want a friendly project to learn on.' },
  { key: 'Intermediate', title: 'Some experience', hint: 'I’ve built a few things and can contribute on my own.' },
  { key: 'Advanced', title: 'Experienced', hint: 'I’ve shipped real projects and can lead parts of one.' },
];
const SKILL_GROUPS: { label: string; skills: string[] }[] = [
  { label: 'Web', skills: ['JavaScript', 'TypeScript', 'React', 'Node.js', 'SQL'] },
  { label: 'Mobile', skills: ['React Native', 'Swift', 'Kotlin'] },
  { label: 'Data & AI', skills: ['Python', 'Machine Learning'] },
  { label: 'Systems', skills: ['C++', 'Rust', 'Go', 'Java'] },
  { label: 'Design', skills: ['Figma'] },
];
const KNOWN = new Set(SKILL_GROUPS.flatMap((g) => g.skills));
const SUGGESTED_SKILLS = [...KNOWN];
const HOURS = [3, 5, 8, 12, 20];

// Two questions, then three projects you can act on. Everything else (country, bio, links) lives in the profile.
// phases: 0 what & level · 1 skills & time · 2 your first projects
export default function Onboarding() {
  const { roomy } = useShell();
  return roomy ? <OnboardingWeb /> : <OnboardingMobile />;
}

function OnboardingMobile() {
  const insets = useSafeAreaInsets();
  // Browser layout (no-ops on phones): centred page width.
  const head = usePage('form');
  const body = usePage('form', false);
  const bodyWide = usePage('detail', false);
  const { roomy } = useShell();
  usePageTitle('Set up your profile');
  const me = useStore((s) => s.me);
  const projects = useStore((s) => s.projects);
  const applications = useStore((s) => s.applications);

  const [phase, setPhase] = useState(0);
  const [interests, setInterests] = useState<Category[]>(me.interests as Category[]);
  const [skills, setSkills] = useState<string[]>(me.skills);
  const [skillInput, setSkillInput] = useState('');
  const [level, setLevel] = useState<ExperienceLevel>(me.experience === 'Any' ? 'Beginner' : me.experience);
  const [hours, setHours] = useState(me.weeklyHours !== 5 ? me.weeklyHours : 5);
  const [busy, setBusy] = useState(false);

  const toggle = <T,>(set: (f: (l: T[]) => T[]) => void, v: T) => { select(); set((l) => (l.includes(v) ? l.filter((x) => x !== v) : [...l, v])); };
  const [skillErr, setSkillErr] = useState<{ reason: string; suggestable?: boolean } | null>(null);
  const skillHits = useMemo(() => tagSuggestions('skill', skillInput.replace(/,$/, ''), SUGGESTED_SKILLS, skills), [skillInput, skills]);
  const addSkill = (pick?: string) => {
    const text = (pick ?? skillInput).replace(/,$/, '');
    if (!text.trim()) { setSkillInput(''); return; }
    let r = resolveTag('skill', text, [...skills, ...SUGGESTED_SKILLS]);
    if (!r.ok && !pick && r.suggestable && skillHits[0]) r = { ok: true, value: skillHits[0] };
    if (!r.ok) { setSkillErr(r); return; }
    if (skills.length < 20 && !skills.some((s) => s.toLowerCase() === r.value.toLowerCase())) setSkills((l) => [...l, r.value]);
    setSkillErr(null); setSkillInput('');
  };
  const beginner = level === 'Beginner';

  const saveAll = async () => {
    setBusy(true);
    try {
      await actions.updateMe({ interests, skills, timezone: deviceTimezone() ?? undefined, languages: me.languages.length ? me.languages : ['English'], experience: level, weeklyHours: hours });
      success();
      setPhase(2);
    } catch (e) { warn(); Alert.alert('Couldn’t save', friendlyMessage(e)); } finally { setBusy(false); }
  };

  /** Leave onboarding, optionally landing straight on a project or its application. */
  const finish = async (target?: string) => {
    setBusy(true);
    try {
      await actions.updateMe({ onboarded: true });
      track(me.id, 'onboarding_completed');
      success();
      router.replace('/');
      if (target) setTimeout(() => router.push(target as never), 350); // after the tabs have mounted, so Back returns to the feed
    } catch (e) { warn(); Alert.alert('Something went wrong', friendlyMessage(e)); setBusy(false); }
  };

  const picks = useMemo(() => (phase === 2 ? pickStarters(projects, me, applications) : []), [phase, projects, me, applications]);

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} className="flex-1 bg-bg">
      <LinearGradient colors={['rgba(23,23,26,0.10)', 'transparent']} style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 300 }} />

      <View style={[{ paddingTop: insets.top + 8 }, head]} className="flex-row items-center justify-between px-5 pb-2">
        <View className="w-16">
          {phase === 1 ? (
            <PressableScale onPress={() => { select(); setPhase(0); }} hitSlop={10} to={0.92} accessibilityLabel="Back"><View className="h-10 w-10 justify-center"><ChevronLeft size={26} color={colors.ink} /></View></PressableScale>
          ) : null}
        </View>
        <View style={roomy ? { opacity: 0 } : undefined} className="flex-row gap-2" accessibilityLabel={`Step ${phase + 1} of 3`}>
          {[0, 1, 2].map((i) => <View key={i} className={`h-[6px] rounded-full ${i === phase ? 'w-7 bg-ink' : i < phase ? 'w-[6px] bg-ink/60' : 'w-[6px] bg-line'}`} />)}
        </View>
        <View className="w-16" />
      </View>

      <View style={roomy ? [{ flex: 1, flexDirection: 'row', gap: 40 }, bodyWide] : { flex: 1 }}>
      {roomy ? <CreateStepper title="Set up your builder profile" steps={['Interests and level', 'Skills and time', 'Starter matches']} step={phase} /> : null}
      <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={[{ flexGrow: 1, paddingHorizontal: 24, paddingTop: 16, paddingBottom: 24 }, roomy ? { paddingHorizontal: 0, maxWidth: 620 } : body]}>
        {phase === 0 && (
          <Animated.View key="s0" entering={FadeInRight.duration(280)} className="gap-6">
            <View>
              <Text variant="hero" style={roomy ? [SERIF, { fontSize: 36, lineHeight: 40 }] : undefined} className="text-[27px] leading-[33px]">What do you want to build?</Text>
              <Text variant="soft" className="mt-2 text-[15px] leading-[22px]">Assembly matches you with teams building real projects. Pick what interests you and we’ll find three to start with.</Text>
            </View>
            <View className="flex-row flex-wrap gap-2.5">{CATEGORIES.map((c) => <Chip key={c} label={c} tone="brand" active={interests.includes(c)} onPress={() => toggle(setInterests as never, c)} />)}</View>

            <View className="gap-3">
              <Text variant="strong" className="text-[15px]">Where are you at?</Text>
              {LEVELS.map((l) => (
                <PressableScale key={l.key} onPress={() => { select(); setLevel(l.key); }} to={0.985} haptic={false}>
                  <View className={`rounded-2xl border p-4 ${level === l.key ? 'border-ink bg-ink/5' : 'border-line bg-surface'}`}>
                    <Text variant="strong" className="text-[15.5px]">{l.title}</Text>
                    <Text variant="meta" className="mt-0.5 text-[13.5px] leading-[19px]">{l.hint}</Text>
                  </View>
                </PressableScale>
              ))}
              {beginner ? <Text variant="caption" className="px-1 text-[12.5px] leading-[18px]">You don’t need experience collaborating. Many teams are happy to teach, and we’ll look for projects that say so.</Text> : null}
            </View>
          </Animated.View>
        )}

        {phase === 1 && (
          <Animated.View key="s1" entering={FadeInRight.duration(280)} className="gap-6">
            <View>
              <Text variant="hero" style={roomy ? [SERIF, { fontSize: 36, lineHeight: 40 }] : undefined} className="text-[27px] leading-[33px]">What can you do?</Text>
              <Text variant="soft" className="mt-2 text-[15px] leading-[22px]">{beginner ? 'Tap anything you’ve tried, even a little. No skills yet? That’s fine — skip ahead.' : 'Tap the skills you’d bring to a team.'}</Text>
            </View>

            {SKILL_GROUPS.map((g) => (
              <View key={g.label} className="gap-2.5">
                <Text variant="caption" className="text-[12px] uppercase tracking-wide">{g.label}</Text>
                <View className="flex-row flex-wrap gap-2">{g.skills.map((s) => <Chip key={s} label={s} tone="brand" active={skills.includes(s)} onPress={() => toggle(setSkills as never, s)} />)}</View>
              </View>
            ))}

            <View className="gap-2.5">
              <Text variant="caption" className="text-[12px] uppercase tracking-wide">Something else?</Text>
              {skills.filter((s) => !KNOWN.has(s)).length > 0 ? (
                <View className="flex-row flex-wrap gap-2">{skills.filter((s) => !KNOWN.has(s)).map((s) => <Chip key={s} label={s} tone="accent" active icon={<X size={13} color={colors.ink} />} onPress={() => toggle(setSkills as never, s)} />)}</View>
              ) : null}
              <View className="h-[50px] flex-row items-center rounded-xl border border-line bg-surface pl-4 pr-2">
                <TextInput value={skillInput} onChangeText={(v) => { setSkillErr(null); if (v.endsWith(',')) { setSkillInput(v); addSkill(); } else setSkillInput(v); }} onSubmitEditing={() => addSkill()} blurOnSubmit={false} returnKeyType="done" autoCapitalize="words" autoCorrect={false}
                  placeholder="Add your own" placeholderTextColor={colors.faint} selectionColor={colors.ink} maxFontSizeMultiplier={1.25} className="flex-1 text-[15px] text-ink" />
                <PressableScale onPress={() => addSkill()} hitSlop={6} accessibilityLabel="Add skill"><View className="h-9 w-9 items-center justify-center rounded-lg bg-raised"><Plus size={18} color={colors.ink} /></View></PressableScale>
              </View>
              <TagSuggest kind="skill" hits={skillHits} error={skillErr} typed={skillInput.replace(/,$/, '')} onPick={(n) => addSkill(n)} route="/onboarding" />
            </View>

            <View className="gap-3">
              <Text variant="strong" className="text-[15px]">How much time each week?</Text>
              <View className="flex-row flex-wrap gap-2">{HOURS.map((h) => <Chip key={h} label={`${h}h`} tone="brand" active={hours === h} onPress={() => { select(); setHours(h); }} />)}</View>
              <Text variant="caption" className="px-1 text-[12.5px]">A rough guess is fine. You can change it any time.</Text>
            </View>
          </Animated.View>
        )}

        {phase === 2 && (
          <Animated.View key="s2" entering={FadeIn.duration(300)} className="gap-5">
            <View>
              <Text variant="hero" style={roomy ? [SERIF, { fontSize: 36, lineHeight: 40 }] : undefined} className="text-[27px] leading-[33px]">{picks.length ? `${['', 'A project', 'Two projects', 'Three projects'][Math.min(picks.length, 3)]} for you, ${me.name.split(' ')[0]}.` : `You’re all set, ${me.name.split(' ')[0]}.`}</Text>
              <Text variant="soft" className="mt-2 text-[15px] leading-[22px]">
                {picks.length ? `${picks.length === 1 ? 'It is' : 'Each one is'} active and has a role open right now. Applying takes about a minute.` : 'Nothing matches perfectly yet — browse what’s open, or start your own project and let people come to you.'}
              </Text>
            </View>

            {picks.map(({ project: p, role, why }, i) => (
              <Animated.View key={p.id} entering={FadeIn.delay(i * 90).duration(300)}>
                <View className="overflow-hidden rounded-[16px] border border-line bg-surface p-4">
                  <PressableScale onPress={() => finish(`/project/${p.id}`)} disabled={busy} to={0.985}>
                    <View className="flex-row gap-3.5">
                      <CoverArt category={p.category} name={p.name} uri={p.coverUrl} size={64} radius={14} />
                      <View className="flex-1">
                        <Text variant="heading" className="text-[17px]" numberOfLines={1}>{p.name}</Text>
                        <Text variant="soft" className="mt-0.5 text-[13.5px] leading-[19px]" numberOfLines={2}>{p.tagline}</Text>
                      </View>
                    </View>
                  </PressableScale>
                  <View className="mt-3 gap-1.5 rounded-2xl bg-bg/60 p-3.5">
                    <View className="flex-row items-center gap-1.5"><Sparkles size={14} color={colors.accent} /><Text variant="caption" className="text-[12px] font-semibold text-accent">Why this fits you</Text></View>
                    {why.map((w) => <Text key={w} variant="soft" className="text-[13.5px] leading-[19px]">{w}</Text>)}
                  </View>
                  <View className="mt-3 flex-row items-center justify-between">
                    <Text variant="caption" className="flex-1 pr-3 text-[12.5px]" numberOfLines={1}>{role.title} · {role.hoursPerWeek}h/week</Text>
                    <View className="flex-row gap-2">
                      <Button label="View" variant="secondary" size="sm" disabled={busy} onPress={() => finish(`/project/${p.id}`)} />
                      <Button label="Apply" size="sm" disabled={busy} onPress={() => finish(`/apply/${p.id}?role=${role.id}`)} />
                    </View>
                  </View>
                </View>
              </Animated.View>
            ))}
          </Animated.View>
        )}
      </ScrollView>
      {roomy ? <ProfilePreview name={me.name} level={level} skills={skills} hours={hours} interests={interests} /> : null}
      </View>

      <View style={[{ paddingBottom: Math.max(insets.bottom, 16) }, roomy ? { alignItems: 'flex-end' } : null, roomy ? bodyWide : null]} className={`bg-bg px-6 pt-3 ${roomy ? '' : 'border-t border-line'}`}>
        {phase === 0 ? <Button label={interests.length ? 'Continue' : 'Not sure yet — continue'} full={!roomy} variant={interests.length ? 'primary' : 'secondary'} onPress={() => { select(); setPhase(1); }} />
          : phase === 1 ? <Button label={busy ? 'Finding projects…' : skills.length ? 'Find my projects' : 'Skip and find my projects'} full={!roomy} disabled={busy} onPress={saveAll} />
          : (
            <View className="gap-3">
              <Button label={busy ? 'One moment…' : 'Browse all projects'} full={!roomy} variant={picks.length ? 'secondary' : 'primary'} disabled={busy} onPress={() => finish()} />
              <PressableScale onPress={() => finish('/create')} disabled={busy} hitSlop={8} haptic={false}><Text variant="strong" className="text-center text-[14px] text-ink">Or start your own project</Text></PressableScale>
            </View>
          )}
      </View>
    </KeyboardAvoidingView>
  );
}
