import { resolveTag, tagSuggestions } from '@/lib/tagCheck';
import { useIsAdmin } from '@/lib/admin';
import { HANDLE_MAX, handleProblem, normalizeHandle } from '@/lib/handle';
import { publicProfileUrl } from '@/lib/publicProfile';
import { Toggle } from '@/components/web/ui';
import { openUrl } from '@/lib/links';
import { TagSuggest } from '@/components/TagSuggest';
import { MAJORS, UNIVERSITIES, expandAbbreviation, loadUniversities, suggest } from '@/lib/education';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { Camera, Clock, Globe, Minus, Plus, X } from 'lucide-react-native';
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native';
import { Alert } from '@/lib/alert';
import { PastProjectCard } from '@/components/PastProjectCard';
import { PastProjectSheet } from '@/components/PastProjectSheet';
import { ToastHost } from '@/components/ToastHost';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { DropdownField } from '@/components/ui/DropdownField';
import { COMMUNICATION, COUNTRIES, deviceTimezone, flag, LANGUAGES, tzLabel, TIMEZONES } from '@/lib/geo';
import { Field } from '@/components/ui/Field';
import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import { BlockedSheet } from '@/components/BlockedSheet';
import { FeedbackSheet } from '@/components/FeedbackSheet';
import { useGithubCapability } from '@/lib/authProviders';
import { GithubConnect } from '@/components/GithubConnect';
import { ThemeSetting } from '@/components/settings/ThemeSetting';
import { auth } from '@/lib/auth';
import { friendlyMessage } from '@/lib/errors';
import { githubUsername } from '@/lib/github';
import { select, success, warn } from '@/lib/haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { actions, useStore } from '@/lib/store';
import { toast } from '@/lib/toast';
import { colors } from '@/theme';
import type { Category, ExperienceLevel, PastProject } from '@/types';
import { CATEGORIES } from '@/lib/categories';
import { usePage, usePageTitle, useShell } from '@/lib/layout';
import { AvailabilitySettings, NotificationSettings } from '@/components/settings/AvailabilitySettings';

import { pick } from '@/theme/scheme';
const INTERESTS = CATEGORIES;
const LEVELS: ExperienceLevel[] = ['Beginner', 'Intermediate', 'Advanced', 'Any'];
const HUES = [217, 195, 172, 140, 48, 28, 0, 345, 320, 262];
const PRESETS = [4, 8, 12, 20, 30];

/** Browsers: each section reports where it is so the left menu can scroll to it. */
const SectionCtx = createContext<((name: string, y: number) => void) | null>(null);

function Heading({ children, note }: { children: string; note?: string }) {
  const report = useContext(SectionCtx);
  return (
    <View onLayout={report ? (e) => report(children, e.nativeEvent.layout.y) : undefined} className="mt-2 gap-0.5">
      <Text variant="section">{children}</Text>
      {note ? <Text variant="meta">{note}</Text> : null}
    </View>
  );
}

export default function EditProfile() {
  const insets = useSafeAreaInsets();
  // Browser layout (no-ops on phones): centred page width.
  const head = usePage('reading');
  usePageTitle('Settings');
  const { roomy } = useShell();
  const body = { width: '100%', maxWidth: 1560, paddingHorizontal: 40, alignSelf: 'flex-start' } as const; // left-aligned at the page margin, as in the design
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const sections = useRef<Record<string, number>>({});
  const me = useStore((s) => s.me);
  const [name, setName] = useState(me.name);
  const [handle, setHandle] = useState(me.handle);
  const [publicProfile, setPublicProfile] = useState(!!me.publicProfile);
  const [passportVisible, setPassportVisible] = useState(me.passportVisible !== false);
  const [headline, setHeadline] = useState(me.headline);
  const [bio, setBio] = useState(me.bio);
  const [github, setGithub] = useState(me.github ?? '');
  const [figma, setFigma] = useState(me.figma ?? '');
  const [hours, setHours] = useState(me.weeklyHours);
  const [experience, setExperience] = useState<ExperienceLevel>(me.experience);
  const [skills, setSkills] = useState(me.skills);
  const [interests, setInterests] = useState(me.interests);
  const [hue, setHue] = useState(me.hue);
  const [country, setCountry] = useState(me.country ?? '');
  const [communication, setCommunication] = useState(me.communication ?? '');
  const [timezone, setTimezone] = useState(me.timezone ?? deviceTimezone() ?? '');
  const [languages, setLanguages] = useState(me.languages);
  const [university, setUniversity] = useState(me.university);
  const [degree, setDegree] = useState(me.degree);
  const [skillInput, setSkillInput] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);

  const pickPhoto = async () => {
    if (uploading) return;
    try {
      const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.9 });
      if (res.canceled) return;
      setUploading(true);
      // Square-crop is done by the picker; shrink to 512px so uploads are fast and cheap.
      const small = await manipulateAsync(res.assets[0].uri, [{ resize: { width: 512 } }], { compress: 0.8, format: SaveFormat.JPEG });
      await actions.setAvatar(small.uri);
      success();
      toast.show({ title: 'Profile photo updated' });
    } catch (err) {
      warn();
      Alert.alert('Couldn’t update photo', friendlyMessage(err));
    } finally {
      setUploading(false);
    }
  };

  const removePhoto = () =>
    Alert.alert('Remove profile photo?', 'Your colored initials will be shown instead.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove', style: 'destructive',
        onPress: async () => {
          setUploading(true);
          try { await actions.clearAvatar(); toast.show({ title: 'Photo removed', tone: 'info' }); }
          catch (err) { Alert.alert('Couldn’t remove photo', friendlyMessage(err)); }
          finally { setUploading(false); }
        },
      },
    ]);
  const [sheet, setSheet] = useState<{ open: boolean; item?: PastProject }>({ open: false });
  const [blockedOpen, setBlockedOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const githubConnect = useGithubCapability('connect'); const githubVerify = useGithubCapability('verify');

  const dirty = useMemo(
    () =>
      name !== me.name || normalizeHandle(handle) !== me.handle || publicProfile !== !!me.publicProfile || passportVisible !== (me.passportVisible !== false) || headline !== me.headline || bio !== me.bio || github !== (me.github ?? '') || figma !== (me.figma ?? '') ||
      hours !== me.weeklyHours || experience !== me.experience || hue !== me.hue ||
      skills.join('|') !== me.skills.join('|') || interests.join('|') !== me.interests.join('|') ||
      country !== (me.country ?? '') || timezone !== (me.timezone ?? deviceTimezone() ?? '') || languages.join('|') !== me.languages.join('|') ||
      university !== me.university || degree !== me.degree || communication !== (me.communication ?? ''),
    [communication, name, handle, publicProfile, passportVisible, headline, bio, github, figma, hours, experience, hue, skills, interests, country, timezone, languages, university, degree, me],
  );

  const [allUnis, setAllUnis] = useState(UNIVERSITIES);
  useEffect(() => { let on = true; loadUniversities().then((l) => { if (on) setAllUnis(l); }); return () => { on = false; }; }, []);
  const uniHits = useMemo(() => { const v = university.trim(); return v && !allUnis.some(([n]) => n.toLowerCase() === v.toLowerCase()) ? suggest(allUnis, v) : []; }, [university, allUnis]);
  const degreeHits = useMemo(() => { const v = degree.trim(); return v && !MAJORS.some(([n]) => n.toLowerCase() === v.toLowerCase()) ? suggest(MAJORS, v) : []; }, [degree]);
  const { isAdmin } = useIsAdmin();
  const [skillErr, setSkillErr] = useState<{ reason: string; suggestable?: boolean } | null>(null);
  const skillHits = useMemo(() => tagSuggestions('skill', skillInput.replace(/,$/, ''), skills, skills), [skillInput, skills]);
  const addSkill = (pick?: string) => {
    const text = (pick ?? skillInput).replace(/,$/, '');
    if (!text.trim()) { setSkillInput(''); return; }
    let r = resolveTag('skill', text, skills);
    if (!r.ok && !pick && r.suggestable && skillHits[0]) r = { ok: true, value: skillHits[0] };
    if (!r.ok) { setSkillErr(r); return; }
    if (skills.length < 20 && !skills.some((s) => s.toLowerCase() === r.value.toLowerCase())) setSkills([...skills, r.value]);
    setSkillErr(null); setSkillInput('');
  };

  // Two steps on purpose: this can't be undone.
  const confirmDelete = () =>
    Alert.alert('Delete your account?', 'This permanently removes your profile, track record and saved items. Projects you own pass to your longest-standing teammate, or are deleted if you’re the only member.', [
      { text: 'Keep my account', style: 'cancel' },
      { text: 'Continue', style: 'destructive', onPress: () =>
        Alert.alert('Are you absolutely sure?', 'There is no way to undo this.', [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Delete forever', style: 'destructive', onPress: async () => {
            const res = await auth.deleteAccount(me.id);
            if (!res.ok) { warn(); Alert.alert('Couldn’t delete your account', res.message); }
          } },
        ]) },
    ]);

  const cancel = () => {
    if (!dirty) return router.back();
    Alert.alert('Discard changes?', 'Your edits haven’t been saved.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: () => router.back() },
    ]);
  };

  const save = async () => {
    if (busy) return;
    const e: Record<string, string> = {};
    if (name.trim().length < 2) e.name = 'Enter your name.';
    const newHandle = normalizeHandle(handle);
    if (newHandle !== me.handle) { const hp = handleProblem(newHandle); if (hp) e.handle = hp; }
    if (github.trim() && !githubUsername(github)) e.github = 'Enter a GitHub username or profile link.';
    setErrors(e);
    if (Object.keys(e).length) { warn(); return; }

    const user = githubUsername(github);
    setBusy(true);
    try {
      await actions.updateMe({
        ...(newHandle !== me.handle ? { handle: newHandle } : {}),
        ...(publicProfile !== !!me.publicProfile ? { publicProfile } : {}),
        ...(passportVisible !== (me.passportVisible !== false) ? { passportVisible } : {}),
        name: name.trim(), headline: headline.trim(), bio: bio.trim(), weeklyHours: hours,
        experience, hue, skills, interests, github: user ? `github.com/${user}` : undefined, figma: figma.trim(),
        country, timezone, languages, university: university.trim(), degree: degree.trim(), communication,
      });
      success();
      router.back();
    } catch (err) {
      warn();
      const msg = friendlyMessage(err);
      if (/handle is already taken/i.test(msg)) setErrors({ handle: msg });
      else Alert.alert('Couldn’t save', msg);
    } finally {
      setBusy(false);
    }
  };

  const confirmDeletePast = (p: PastProject) =>
    Alert.alert(`Remove “${p.name}”?`, undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => actions.deletePastProject(p.id).catch((err) => Alert.alert('Couldn’t remove', friendlyMessage(err))) },
    ]);

  const stepper = (delta: number, Icon: typeof Plus) => (
    <PressableScale onPress={() => setHours(Math.min(40, Math.max(1, hours + delta)))} to={0.9} accessibilityLabel={delta < 0 ? 'Decrease hours per week' : 'Increase hours per week'}>
      <View className="h-10 w-10 items-center justify-center rounded-xl border border-line bg-raised"><Icon size={18} color={colors.ink} /></View>
    </PressableScale>
  );

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} className="flex-1 bg-bg">
      {roomy ? null : <View className="mt-3 h-1 w-10 self-center rounded-full bg-line" />}
      <View style={roomy ? [{ paddingTop: 32, paddingHorizontal: 0 }, body] : undefined} className="flex-row items-center justify-between px-5 pb-2 pt-4">
        <Text variant="title" style={roomy ? { fontSize: 22, lineHeight: 29 } : undefined}>{roomy ? 'Settings' : 'Edit profile'}</Text>
        {dirty ? <Text variant="meta" className="text-idea">Unsaved changes</Text> : null}
      </View>

      <View style={roomy ? [{ flex: 1, flexDirection: 'row', gap: 32 }, body] : { flex: 1 }}>
      {roomy ? (
        <View style={{ width: 200, paddingTop: 8, gap: 2 }} accessibilityRole={'navigation' as never} accessibilityLabel="Settings sections">
          {[['Profile', 0], ['Location & languages', null], ['Availability', null], ['Notifications', null], ['Availability & absences', null], ['GitHub', null], ['Skills', null], ['Interests', null], ['Previous work', null], ['Delete account', Infinity]].map(([label]) => (
            <PressableScale key={label as string} to={0.99} haptic={false} onPress={() => scroller.current?.scrollTo({ y: label === 'Profile' ? 0 : label === 'Delete account' ? 99999 : Math.max(0, (sections.current[label as string] ?? 0) - 8), animated: true })}>
              <View style={{ height: 34, borderRadius: 8, justifyContent: 'center', paddingHorizontal: 10, backgroundColor: label === 'Profile' ? pick('#ECE8DF', '#2A2926') : 'transparent' }}><Text variant="strong" className={`text-[14px] ${label === 'Profile' ? 'font-medium text-ink' : 'font-normal text-mute'}`}>{label as string}</Text></View>
            </PressableScale>
          ))}
        </View>
      ) : null}
      <SectionCtx.Provider value={(name, y) => { sections.current[name] = y; }}>
      <ScrollView ref={scroller} style={{ flex: 1 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={[{ padding: 20, gap: 22, paddingBottom: 40 }, roomy ? { paddingHorizontal: 0, maxWidth: 1240 } : head]}>
        {isAdmin ? (
          <PressableScale to={0.99} haptic={false} onPress={() => router.push('/admin' as never)} accessibilityLabel="Open admin: reports and error log">
            <View className="flex-row items-center justify-between rounded-xl border border-line bg-surface px-4 py-3">
              <View><Text variant="strong" className="text-[14px]">Admin</Text><Text variant="caption" className="text-[12.5px]">Reports and the error log (only you see this)</Text></View>
              <Text variant="strong" className="text-[13px]">Open</Text>
            </View>
          </PressableScale>
        ) : null}
        {/* Photo */}
        <View className="flex-row items-center gap-4">
          <PressableScale onPress={pickPhoto} to={0.96} accessibilityLabel="Change profile photo">
            <View>
              <Avatar user={{ name: name || me.name, hue, avatarUrl: me.avatarUrl }} size={84} />
              {uploading ? (
                <View className="absolute inset-0 items-center justify-center rounded-full bg-black/55"><ActivityIndicator color="#fff" /></View>
              ) : (
                <View className="absolute -bottom-1 -right-1 h-8 w-8 items-center justify-center rounded-full border-2 border-bg bg-ink">
                  <Camera size={16} color="#fff" />
                </View>
              )}
            </View>
          </PressableScale>
          <View className="flex-1 gap-2.5">
            <View className="flex-row gap-2">
              <Button label={me.avatarUrl ? 'Change photo' : 'Add photo'} size="sm" variant="secondary" onPress={pickPhoto} disabled={uploading} />
              {me.avatarUrl ? <Button label="Remove" size="sm" variant="ghost" onPress={removePhoto} disabled={uploading} /> : null}
            </View>
            <Text variant="caption">Photos save instantly. Shown to teams and applicants.</Text>
          </View>
        </View>

        <View className="gap-2">
          <Text variant="label">Fallback color</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
            {HUES.map((h, i) => (
              <PressableScale key={h} onPress={() => { select(); setHue(h); }} to={0.9} haptic={false} accessibilityLabel={`Colour ${i + 1}`} pressed={hue === h}>
                <View style={{ backgroundColor: `hsl(${h}, 60%, 48%)`, borderColor: hue === h ? pick('#17171A', '#EFEDE8') : 'transparent' }} className="h-8 w-8 rounded-full border-2" />
              </PressableScale>
            ))}
          </ScrollView>
        </View>

        <Field label="Name" value={name} onChangeText={setName} error={errors.name} maxLength={50} />
        <Field label="Handle" help="Your @name on Assembly. Letters, numbers and _ only, 3 to 20 characters. People can find you by it." value={handle} onChangeText={(v) => { setHandle(v.replace(/\s/g, '')); if (errors.handle) setErrors((x) => ({ ...x, handle: '' })); }} autoCapitalize="none" autoCorrect={false} maxLength={HANDLE_MAX + 1} error={errors.handle || undefined} />
        <View className="gap-2 rounded-xl border border-line bg-surface p-4">
          <View className="flex-row items-center justify-between gap-3">
            <View className="flex-1 gap-0.5">
              <Text variant="strong" className="text-[14px]">Public builder profile</Text>
              <Text variant="caption" className="text-[12.5px] leading-[17px]">A page anyone can open, even without an account, to put on a CV or LinkedIn. It shows only your name, @handle, headline, skills, photo, badge and shipped work with what teammates acknowledged. Never your email, bio, university, country or messages. Off unless you switch it on.</Text>
            </View>
            <Toggle on={publicProfile} onPress={() => setPublicProfile((v) => !v)} label="Public builder profile" />
          </View>
          {me.publicProfile ? (
            <PressableScale to={0.99} haptic={false} onPress={() => openUrl(publicProfileUrl(me.handle))} accessibilityLabel="Open your public profile">
              <Text variant="caption" className="text-[12.5px] text-ink underline">{publicProfileUrl(me.handle).replace('https://', '')}</Text>
            </PressableScale>
          ) : publicProfile ? <Text variant="caption" className="text-[12.5px]">Save changes to switch it on. Your link will be {publicProfileUrl(normalizeHandle(handle) || me.handle).replace('https://', '')}</Text> : null}
        </View>
        <View className="flex-row items-center justify-between gap-3 rounded-xl border border-line bg-surface p-4">
          <View className="flex-1 gap-0.5">
            <Text variant="strong" className="text-[14px]">Show my Verified Builder badge</Text>
            <Text variant="caption" className="text-[12.5px] leading-[17px]">The badge you earn by shipping a project. When this is off, other people (founders reading your application, and your public page) don’t see it. You keep it.</Text>
          </View>
          <Toggle on={passportVisible} onPress={() => setPassportVisible((v) => !v)} label="Show my Verified Builder badge" />
        </View>
        <Field label="Headline" help="Your role or focus in a few words." value={headline} onChangeText={setHeadline} placeholder="e.g. Full-stack engineer" maxLength={60} />
        <Field label="Bio" help="What you build, and what you are looking for." multiline value={bio} onChangeText={setBio} maxLength={280} counter={280} />

        {/* Availability */}
        <Heading note="Helps teammates know when you're around.">Location & languages</Heading>
        <View className="gap-4">
          <DropdownField label="Country" value={country || null} placeholder="Choose your country" icon={<Globe size={16} color={colors.ink} />}
            options={COUNTRIES.map((c) => ({ value: c.name, label: `${flag(c.name)}  ${c.name}` }))} onChange={setCountry} />
          <DropdownField label="Time zone" value={timezone || null} placeholder="Choose your time zone" icon={<Clock size={16} color={colors.ink} />}
            options={[...(timezone && !TIMEZONES.some((t) => t.id === timezone) ? [{ value: timezone, label: tzLabel(timezone) }] : []), ...TIMEZONES.map((t) => ({ value: t.id, label: tzLabel(t.id) }))]}
            onChange={setTimezone} />
          <DropdownField label="Preferred way to communicate" value={communication || null} placeholder="Discord, Slack, email…"
            options={[{ value: '', label: 'No preference' }, ...COMMUNICATION.map((c) => ({ value: c, label: c }))]} onChange={setCommunication} />
          <View className="gap-2">
            <Text variant="strong" className="text-[14px] text-mute">Languages</Text>
            <View className="flex-row flex-wrap gap-2">
              {LANGUAGES.slice(0, 12).map((l) => <Chip key={l} size="sm" tone="brand" label={l} active={languages.includes(l)} onPress={() => setLanguages(languages.includes(l) ? languages.filter((x) => x !== l) : [...languages, l])} />)}
            </View>
          </View>
        </View>

        <Heading note="Where you study.">Education</Heading>
        <View className="gap-4">
          <Field label="University" value={university} onChangeText={setUniversity} onSubmitEditing={() => { if (uniHits[0]) setUniversity(uniHits[0]); }} onBlur={() => { const x = expandAbbreviation(allUnis, university); if (x) setUniversity(x); }} placeholder="e.g. IIT Bombay" maxLength={80} />
          {uniHits.length ? <View className="-mt-2 flex-row flex-wrap gap-2">{uniHits.map((n) => <Chip key={n} size="sm" label={n} onPress={() => setUniversity(n)} />)}</View> : null}
          <Field label="Degree / major" value={degree} onChangeText={setDegree} onSubmitEditing={() => { if (degreeHits[0]) setDegree(degreeHits[0]); }} onBlur={() => { const x = expandAbbreviation(MAJORS, degree); if (x) setDegree(x); }} placeholder="e.g. B.Tech, Electronics" maxLength={80} />
          {degreeHits.length ? <View className="-mt-2 flex-row flex-wrap gap-2">{degreeHits.map((n) => <Chip key={n} size="sm" label={n} onPress={() => setDegree(n)} />)}</View> : null}
        </View>

        <Heading note="How much time you can give a team.">Availability</Heading>
        <View className="gap-3">
          <View className="flex-row items-center gap-4">
            {stepper(-1, Minus)}
            <Text variant="strong" className="min-w-[96px] text-center text-[17px]">{hours} h / week</Text>
            {stepper(1, Plus)}
          </View>
          <View className="flex-row flex-wrap gap-2">
            {PRESETS.map((h) => <Chip key={h} label={`${h}h`} size="sm" active={hours === h} onPress={() => setHours(h)} />)}
          </View>
        </View>
        <View className="gap-2">
          <Text variant="label">Experience level</Text>
          <View className="flex-row flex-wrap gap-2">
            {LEVELS.map((l) => <Chip key={l} label={l} active={experience === l} onPress={() => setExperience(l)} />)}
          </View>
        </View>

        <ThemeSetting />

        {/* Proof of work */}
        <Heading note="Choose which alerts also buzz your phone.">Notifications</Heading>
        <NotificationSettings />

        <Heading note="When you like to work, and when you'll be away.">Availability & absences</Heading>
        <AvailabilitySettings userId={me.id} />

        <Heading note={githubConnect ? (githubVerify ? 'Connecting proves the account is yours; your pull requests can then be verified on GitHub.' : 'Connecting proves the account is yours. Checking pull requests on GitHub is not available yet.') : 'Shown on your portfolio. Connecting a GitHub account is not available yet.'}>GitHub</Heading>
        <GithubConnect userId={me.id} onLogin={(l) => setGithub(`github.com/${l}`)} />
        <Field label="Username or link (shown on your portfolio)" value={github} onChangeText={setGithub} autoCapitalize="none" autoCorrect={false} placeholder="github.com/yourname" error={errors.github} />

        <Heading note="Optional. Shown to creators when you apply.">Figma</Heading>
        <Field label="Handle or profile link" value={figma} onChangeText={setFigma} autoCapitalize="none" autoCorrect={false} placeholder="@yourname or figma.com/@yourname" maxLength={100} />

        <Heading>Skills</Heading>
        <View className="gap-2">
          <View className="h-[52px] flex-row items-center rounded-2xl border border-line bg-surface pl-4 pr-2">
            <TextInput
              value={skillInput}
              onChangeText={(v) => { setSkillErr(null); if (v.endsWith(',')) { setSkillInput(v); addSkill(); } else setSkillInput(v); }}
              onSubmitEditing={() => addSkill()}
              blurOnSubmit={false}
              placeholder="Add a skill, press return"
              placeholderTextColor={colors.faint}
              selectionColor={colors.ink}
              className="flex-1 text-[16px] text-ink"
              returnKeyType="done"
            />
            <PressableScale to={0.92} onPress={() => addSkill()} hitSlop={6} accessibilityLabel="Add skill">
              <View className="h-9 w-9 items-center justify-center rounded-xl bg-raised"><Plus size={18} color={colors.ink} /></View>
            </PressableScale>
          </View>
          <TagSuggest kind="skill" hits={skillHits} error={skillErr} typed={skillInput.replace(/,$/, '')} onPick={(n) => addSkill(n)} route="/edit-profile" />
          {skills.length > 0 && (
            <View className="mt-1 flex-row flex-wrap gap-2">
              {skills.map((s) => <Chip key={s} label={s} active tone="accent" icon={<X size={13} color={colors.ink} />} onPress={() => setSkills(skills.filter((x) => x !== s))} />)}
            </View>
          )}
        </View>

        <Heading note="Used to recommend projects.">Interests</Heading>
        <View className="flex-row flex-wrap gap-2">
          {INTERESTS.map((i) => (
            <Chip key={i} label={i} active={interests.includes(i)} onPress={() => setInterests(interests.includes(i) ? interests.filter((x) => x !== i) : [...interests, i])} />
          ))}
        </View>

        <Heading note="Saved instantly — independent of the Save button.">Previous work</Heading>
        <View className="gap-3">
          {(me.pastProjects ?? []).map((p) => (
            <PastProjectCard key={p.id} item={p} onEdit={() => setSheet({ open: true, item: p })} onDelete={() => confirmDeletePast(p)} />
          ))}
          <Button label="Add past project" variant="secondary" size="sm" icon={<Plus size={14} color={colors.ink} />} onPress={() => setSheet({ open: true })} />
        </View>

        <View className="mt-10 gap-4 border-t border-line pt-5">
          <PressableScale onPress={() => setFeedbackOpen(true)} hitSlop={8} haptic={false}><Text variant="strong" className="text-[14.5px]">Send feedback</Text></PressableScale>
          <PressableScale onPress={() => setBlockedOpen(true)} hitSlop={8} haptic={false}><Text variant="strong" className="text-[14.5px]">Blocked people</Text></PressableScale>
          <PressableScale onPress={() => router.push('/legal/privacy')} hitSlop={8} haptic={false}><Text variant="strong" className="text-[14.5px]">Privacy Policy</Text></PressableScale>
          <PressableScale onPress={() => router.push('/legal/terms')} hitSlop={8} haptic={false}><Text variant="strong" className="text-[14.5px]">Terms of Service</Text></PressableScale>
        </View>

        <View className="mt-6 border-t border-line pt-5">
          <PressableScale onPress={confirmDelete} hitSlop={8} haptic={false}>
            <Text variant="strong" className="text-[14px] text-danger">Delete account</Text>
          </PressableScale>
          <Text variant="caption" className="mt-1">Removes your profile and track record. Projects you own pass to your longest-standing teammate.</Text>
        </View>
      </ScrollView>
      </SectionCtx.Provider>
      </View>

      <View style={roomy ? { borderTopWidth: 1, borderTopColor: colors.line } : undefined}>
      <View style={[{ paddingBottom: Math.max(insets.bottom, 16) }, roomy ? [{ justifyContent: 'flex-start', paddingHorizontal: 0 }, body, { paddingLeft: 40 + 232 }] : null]} className={`flex-row gap-3 px-5 pt-3 ${roomy ? '' : 'border-t border-line'}`}>
        <View className={roomy ? '' : 'w-[110px]'}><Button label="Cancel" variant="secondary" full={!roomy} onPress={cancel} /></View>
        <View className={roomy ? '' : 'flex-1'}><Button label={busy ? 'Saving…' : 'Save changes'} full={!roomy} disabled={busy || !dirty} onPress={save} /></View>
      </View>
      </View>

      <BlockedSheet visible={blockedOpen} onClose={() => setBlockedOpen(false)} />
      <FeedbackSheet visible={feedbackOpen} onClose={() => setFeedbackOpen(false)} />
      {Platform.OS !== 'web' && <ToastHost />}
      <PastProjectSheet visible={sheet.open} initial={sheet.item} onClose={() => setSheet({ open: false })} />
    </KeyboardAvoidingView>
  );
}
