import { router } from 'expo-router';
import { ArrowDown, ArrowUp, Plus, RotateCcw, Sparkles, Trash2 } from 'lucide-react-native';
import { Stepper } from '@/components/project-form/sections';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { Alert } from '@/lib/alert';
import { CATEGORIES } from '@/lib/categories';
import {
  OPENING, clearStudio, copilotSection, copilotTurn, draftMissing, draftToProject, emptyDraft, loadStudio, saveStudio,
  type ChatMsg, type DraftSection, type ProjectDraft,
} from '@/lib/copilotDraft';
import { friendlyMessage } from '@/lib/errors';
import { success, warn } from '@/lib/haptics';
import { usePageTitle, useShell } from '@/lib/layout';
import { actions, useStore } from '@/lib/store';
import { colors } from '@/theme';
import { WEB_EXTRA } from '@/theme/webTokens';

/**
 * "Create with Copilot": a conversation on the left, the live project document on the right (tabs on phones).
 * Copilot asks one question at a time and fills the document; the person can edit any part by hand or ask Copilot to rewrite
 * one part. Nothing is created until they review it and press "Create project", which uses the same createProject as the
 * manual form. The unfinished conversation is kept on this device.
 */
export function CopilotStudio() {
  usePageTitle('Create with Copilot');
  const insets = useSafeAreaInsets();
  const { roomy } = useShell();
  const me = useStore((s) => s.me);
  const [messages, setMessages] = useState<ChatMsg[]>([{ role: 'assistant', text: OPENING }]);
  const [draft, setDraft] = useState<ProjectDraft>(emptyDraft());
  const [suggestions, setSuggestions] = useState<string[]>(['A study tool for students', 'An app for my club', 'I have a rough idea, help me shape it']);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState<false | 'chat' | DraftSection>(false);
  const [error, setError] = useState<string | null>(null);
  const [live, setLive] = useState('');   // the reply as it is being written
  const [failed, setFailed] = useState(false);   // the last message didn't get an answer; "Try again" re-sends it
  const [tab, setTab] = useState<'chat' | 'doc'>('chat');
  const [review, setReview] = useState(false);
  const [creating, setCreating] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const chatRef = useRef<any>(null);

  useEffect(() => { void loadStudio(me.id).then((s) => { if (s) { setMessages(s.messages); setDraft(s.draft); setSuggestions(s.suggestions ?? []); } setLoaded(true); }); }, [me.id]);
  useEffect(() => { if (loaded) void saveStudio(me.id, { messages, draft, suggestions }); }, [loaded, me.id, messages, draft, suggestions]);
  useEffect(() => { setTimeout(() => chatRef.current?.scrollToEnd?.({ animated: true }), 60); }, [messages.length, busy]);

  const missing = draftMissing(draft);
  const ask = async (history: ChatMsg[]) => {
    setBusy('chat'); setError(null); setFailed(false); setLive('');
    const r = await copilotTurn(history, draft, setLive);
    setBusy(false); setLive('');
    if (!r.ok) { setError(r.error); setFailed(true); return; }
    setMessages([...history, { role: 'assistant', text: r.data.reply }]);
    setDraft(r.data.draft); setSuggestions(r.data.suggestions ?? []);
  };
  const send = (text: string) => {
    const t = text.trim();
    if (!t || busy) return;
    const history = [...messages, { role: 'user' as const, text: t }];
    setMessages(history); setInput(''); setSuggestions([]);
    void ask(history);
  };
  const rewrite = async (section: DraftSection, instruction: string) => {
    setBusy(section); setError(null);
    const r = await copilotSection(draft, section, instruction);
    setBusy(false);
    if (!r.ok) { setError(r.error); return; }
    setDraft(r.data.draft); success();
  };
  const startOver = () => Alert.alert('Start over?', 'This clears the conversation and the draft on this device.', [
    { text: 'Keep it', style: 'cancel' },
    { text: 'Start over', style: 'destructive', onPress: () => { void clearStudio(me.id); setMessages([{ role: 'assistant', text: OPENING }]); setDraft(emptyDraft()); setSuggestions([]); setReview(false); setError(null); } },
  ]);
  const create = async () => {
    if (missing.length || creating) return;
    setCreating(true);
    try {
      const res = await actions.createProject(draftToProject(draft, me));
      success(); await clearStudio(me.id);
      router.replace(`/project/${res.id}` as never);
    } catch (e) { warn(); Alert.alert('Couldn’t create the project', friendlyMessage(e)); } finally { setCreating(false); }
  };

  const chat = (
    <View style={{ flex: 1, minHeight: 0 }}>
      <ScrollView ref={chatRef} style={{ flex: 1 }} contentContainerStyle={{ padding: roomy ? 24 : 16, gap: 12, paddingBottom: 24 }} keyboardShouldPersistTaps="handled">
        {messages.map((m, i) => (
          <Animated.View key={i} entering={FadeIn.duration(220)} style={{ alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start', maxWidth: '88%' }}>
            {m.role === 'assistant' ? (
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <View style={{ width: 26, height: 26, borderRadius: 8, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center', marginTop: 2 }}><Sparkles size={14} color={colors.onInk} /></View>
                <Text variant="body" className="flex-1 text-[14.5px] leading-[21px]">{m.text}</Text>
              </View>
            ) : (
              <View style={{ backgroundColor: WEB_EXTRA.sunken, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10 }}><Text variant="body" className="text-[14.5px] leading-[21px]">{m.text}</Text></View>
            )}
          </Animated.View>
        ))}
        {busy === 'chat' && live ? (
          <View style={{ flexDirection: 'row', gap: 10, maxWidth: '88%' }}>
            <View style={{ width: 26, height: 26, borderRadius: 8, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center', marginTop: 2 }}><Sparkles size={14} color={colors.onInk} /></View>
            <Text variant="body" accessibilityLiveRegion="polite" className="flex-1 text-[14.5px] leading-[21px]">{live}</Text>
          </View>
        ) : null}
        {busy === 'chat' ? <Text variant="caption" accessibilityLiveRegion="polite" className="pl-9 text-[13px]">{live ? 'Updating your project…' : 'Copilot is thinking and updating your project…'}</Text> : null}
        {error ? (
          <View accessibilityRole="alert" style={{ gap: 8, paddingLeft: 36 }}>
            <Text variant="caption" style={{ color: colors.danger }} className="text-[13px]">{error}</Text>
            {failed ? <View style={{ flexDirection: 'row' }}><Button label="Try again" size="sm" variant="secondary" onPress={() => ask(messages)} /></View> : null}
          </View>
        ) : null}
      </ScrollView>
      <View style={{ borderTopWidth: 1, borderTopColor: colors.line, padding: roomy ? 16 : 12, paddingBottom: Math.max(12, insets.bottom), gap: 10 }}>
        {suggestions.length && !busy ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {suggestions.map((s) => (
              <Pressable key={s} accessibilityRole="button" accessibilityLabel={`Answer: ${s}`} onPress={() => send(s)} style={(st) => ({ borderWidth: 1, borderColor: WEB_EXTRA.borderStrong, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6, backgroundColor: (st as { hovered?: boolean }).hovered ? WEB_EXTRA.sunken : colors.surface })}>
                <Text variant="caption" className="text-[13px] text-ink">{s}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, borderWidth: 1, borderColor: WEB_EXTRA.borderStrong, borderRadius: 14, backgroundColor: colors.surface, paddingLeft: 14, paddingRight: 6, paddingVertical: 6 }}>
          <TextInput value={input} onChangeText={setInput} placeholder="Answer, or ask Copilot to change something" placeholderTextColor={colors.faint} multiline maxLength={2000} accessibilityLabel="Message to Copilot"
            onKeyPress={(e: any) => { if (Platform.OS === 'web' && e.nativeEvent.key === 'Enter' && !e.nativeEvent.shiftKey) { e.preventDefault?.(); send(input); } }}
            style={{ flex: 1, minHeight: 34, maxHeight: 140, fontSize: 14.5, color: colors.ink, paddingVertical: 6, outlineStyle: 'none' } as never} />
          <Pressable accessibilityRole="button" accessibilityLabel="Send" disabled={!input.trim() || !!busy} onPress={() => send(input)}
            style={{ width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: input.trim() && !busy ? colors.ink : colors.raised }}>
            <ArrowUp size={17} color={input.trim() && !busy ? colors.onInk : colors.faint} />
          </Pressable>
        </View>
      </View>
    </View>
  );

  const doc = <ProjectDocument draft={draft} setDraft={setDraft} busy={busy} onRewrite={rewrite} missing={missing} onReview={() => setReview(true)} roomy={roomy} />;

  if (review) return <Review draft={draft} missing={missing} creating={creating} onBack={() => setReview(false)} onCreate={create} roomy={roomy} />;

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.bg, paddingTop: roomy ? 0 : insets.top }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingHorizontal: roomy ? 28 : 16, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.line, flexWrap: 'wrap' }}>
        <View style={{ gap: 2, flexShrink: 1, flexBasis: 240, flexGrow: 1 }}>
          <Text variant="title" accessibilityRole="header" style={{ fontSize: 20 }}>Create with Copilot</Text>
          <Text variant="caption" className="text-[12.5px]">Saved on this device as you go. Nothing is published until you create it.</Text>
        </View>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <Pressable accessibilityRole="button" onPress={startOver} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, padding: 6 }}><RotateCcw size={14} color={colors.mute} /><Text variant="caption" className="text-[13px]">Start over</Text></Pressable>
          <Button label="Start from scratch" size="sm" variant="secondary" onPress={() => router.replace('/create?manual=1' as never)} />
        </View>
      </View>
      {roomy ? (
        <View style={{ flex: 1, flexDirection: 'row', minHeight: 0 }}>
          <View style={{ width: '42%', maxWidth: 560, minWidth: 360, borderRightWidth: 1, borderRightColor: colors.line }}>{chat}</View>
          <View style={{ flex: 1, minWidth: 0 }}>{doc}</View>
        </View>
      ) : (
        <View style={{ flex: 1 }}>
          <View accessibilityRole="tablist" style={{ flexDirection: 'row', margin: 12, padding: 3, borderRadius: 10, backgroundColor: WEB_EXTRA.sunken }}>
            {([['chat', 'Conversation'], ['doc', missing.length ? 'Project' : 'Project ✓']] as const).map(([k, l]) => (
              <Pressable key={k} accessibilityRole="tab" aria-selected={tab === k} onPress={() => setTab(k)} style={{ flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 8, backgroundColor: tab === k ? colors.surface : 'transparent' }}>
                <Text variant="strong" className="text-[13.5px]">{l}</Text>
              </Pressable>
            ))}
          </View>
          {tab === 'chat' ? chat : doc}
        </View>
      )}
    </KeyboardAvoidingView>
  );
}

// ───────── The live document ─────────
const lines = (items: string[]) => items.join('\n');
const fromLines = (t: string) => t.split('\n').map((x) => x.replace(/^[-•*]\s*/, '').trimStart()).filter((x, i, a) => x || i < a.length - 1).slice(0, 8);
const inputStyle = { borderWidth: 1, borderColor: WEB_EXTRA.borderStrong, borderRadius: 10, backgroundColor: colors.surface, paddingHorizontal: 12, paddingVertical: 9, fontSize: 14, color: colors.ink } as const;

function Section({ title, section, busy, onRewrite, children, empty }: { title: string; section: DraftSection; busy: false | string; onRewrite: (s: DraftSection, i: string) => void; children: ReactNode; empty?: boolean }) {
  const [asking, setAsking] = useState(false); const [note, setNote] = useState('');
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <Text variant="label">{title}</Text>
        {!empty ? (
          busy === section ? <Text variant="caption" className="text-[12px]">Rewriting…</Text>
            : <Pressable accessibilityRole="button" accessibilityLabel={`Ask Copilot to rewrite ${title}`} disabled={!!busy} onPress={() => setAsking((v) => !v)}><Text variant="caption" className="text-[12.5px] text-ink underline">Rewrite</Text></Pressable>
        ) : null}
      </View>
      {asking ? (
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <TextInput value={note} onChangeText={setNote} placeholder="How should it change? (optional)" placeholderTextColor={colors.faint} accessibilityLabel={`How should ${title} change`} style={[inputStyle, { flex: 1, paddingVertical: 7 }] as never} />
          <Button label="Rewrite it" size="sm" disabled={!!busy} onPress={() => { onRewrite(section, note); setAsking(false); setNote(''); }} />
        </View>
      ) : null}
      {children}
    </View>
  );
}

function ProjectDocument({ draft, setDraft, busy, onRewrite, missing, onReview, roomy }: { draft: ProjectDraft; setDraft: (f: (d: ProjectDraft) => ProjectDraft) => void; busy: false | string; onRewrite: (s: DraftSection, i: string) => void; missing: string[]; onReview: () => void; roomy: boolean }) {
  const set = <K extends DraftSection>(k: K, v: ProjectDraft[K]) => setDraft((d) => ({ ...d, [k]: v }));
  const nothing = !draft.name && !draft.tagline && !draft.problem_and_solution && !draft.milestones.length;
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: roomy ? 32 : 16, gap: 22, paddingBottom: 60, maxWidth: 820, width: '100%', alignSelf: 'center' }} keyboardShouldPersistTaps="handled">
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <Text variant="label">Your project</Text>
        <Button label={missing.length ? 'Review' : 'Review and create'} size="sm" variant={missing.length ? 'secondary' : 'primary'} onPress={onReview} />
      </View>
      {nothing ? (
        <View style={{ borderWidth: 1, borderStyle: 'dashed', borderColor: WEB_EXTRA.borderStrong, borderRadius: 16, padding: 24, gap: 6 }}>
          <Text variant="strong" className="text-[15px]">Your project page appears here</Text>
          <Text variant="caption" className="text-[13px] leading-[19px]">As you answer, Copilot writes the name, pitch, problem and solution, what V1 includes, the people you need and a project plan with phases. You can edit any of it.</Text>
        </View>
      ) : null}
      <Section title="Name and pitch" section="tagline" busy={busy} onRewrite={onRewrite} empty={!draft.tagline}>
        <TextInput value={draft.name} onChangeText={(v) => set('name', v.slice(0, 60))} placeholder="Project name" placeholderTextColor={colors.faint} accessibilityLabel="Project name" style={[inputStyle, { fontSize: 22, fontWeight: '600' }] as never} />
        <TextInput value={draft.tagline} onChangeText={(v) => set('tagline', v.slice(0, 140))} placeholder="One-line pitch: what it is and who it’s for" placeholderTextColor={colors.faint} multiline accessibilityLabel="One-line pitch" style={inputStyle as never} />
        <Text variant="caption" className="text-[12px]">{draft.tagline.length}/140 · at least 30</Text>
      </Section>
      <Section title="Category" section="category" busy={busy} onRewrite={onRewrite} empty>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {CATEGORIES.map((c) => { const on = draft.category === c; return (
            <Pressable key={c} accessibilityRole="button" aria-pressed={on} onPress={() => set('category', c)} style={{ height: 30, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: on ? colors.ink : WEB_EXTRA.borderStrong, backgroundColor: on ? colors.ink : colors.surface, justifyContent: 'center' }}>
              <Text variant="caption" style={{ color: on ? colors.onInk : colors.ink }} className="text-[13px]">{c}</Text>
            </Pressable>); })}
        </View>
      </Section>
      <Section title="Problem and solution" section="problem_and_solution" busy={busy} onRewrite={onRewrite} empty={!draft.problem_and_solution}>
        <TextInput value={draft.problem_and_solution} onChangeText={(v) => set('problem_and_solution', v)} multiline placeholder="Who has the problem, what it costs them, and how the product solves it" placeholderTextColor={colors.faint} accessibilityLabel="Problem and solution" style={[inputStyle, { minHeight: 110, textAlignVertical: 'top' }] as never} />
      </Section>
      <View style={{ flexDirection: roomy ? 'row' : 'column', gap: 18 }}>
        <View style={{ flex: 1 }}><Section title="Who it’s for" section="audience" busy={busy} onRewrite={onRewrite} empty={!draft.audience}>
          <TextInput value={draft.audience} onChangeText={(v) => set('audience', v.slice(0, 300))} multiline placeholder="The people who will use it" placeholderTextColor={colors.faint} accessibilityLabel="Who it is for" style={[inputStyle, { minHeight: 64, textAlignVertical: 'top' }] as never} />
        </Section></View>
        <View style={{ flex: 1 }}><Section title="Where it could go" section="vision" busy={busy} onRewrite={onRewrite} empty={!draft.vision}>
          <TextInput value={draft.vision} onChangeText={(v) => set('vision', v.slice(0, 300))} multiline placeholder="The bigger picture after V1" placeholderTextColor={colors.faint} accessibilityLabel="Where it could go" style={[inputStyle, { minHeight: 64, textAlignVertical: 'top' }] as never} />
        </Section></View>
      </View>
      <View style={{ flexDirection: roomy ? 'row' : 'column', gap: 18 }}>
        <View style={{ flex: 1 }}><Section title="In V1" section="in_v1" busy={busy} onRewrite={onRewrite} empty={!draft.in_v1.length}>
          <TextInput value={lines(draft.in_v1)} onChangeText={(v) => set('in_v1', fromLines(v))} multiline placeholder="One feature per line" placeholderTextColor={colors.faint} accessibilityLabel="In V1, one per line" style={[inputStyle, { minHeight: 110, textAlignVertical: 'top' }] as never} />
        </Section></View>
        <View style={{ flex: 1 }}><Section title="Not in V1" section="out_of_scope" busy={busy} onRewrite={onRewrite} empty={!draft.out_of_scope.length}>
          <TextInput value={lines(draft.out_of_scope)} onChangeText={(v) => set('out_of_scope', fromLines(v))} multiline placeholder="One item per line" placeholderTextColor={colors.faint} accessibilityLabel="Not in V1, one per line" style={[inputStyle, { minHeight: 110, textAlignVertical: 'top' }] as never} />
        </Section></View>
      </View>
      <Section title="Technologies" section="tech" busy={busy} onRewrite={onRewrite} empty={!draft.tech.length}>
        <TextInput value={draft.tech.join(', ')} onChangeText={(v) => set('tech', v.split(',').map((x) => x.trimStart()).slice(0, 10))} placeholder="React, Python, Postgres" placeholderTextColor={colors.faint} accessibilityLabel="Technologies, separated by commas" style={inputStyle as never} />
      </Section>
      <Section title="People you need" section="roles" busy={busy} onRewrite={onRewrite} empty={!draft.roles.length}>
        {draft.roles.length === 0 ? <Text variant="caption" className="text-[13px]">Copilot suggests roles once it knows what you’re building.</Text> : draft.roles.map((r, i) => (
          <View key={i} style={{ backgroundColor: WEB_EXTRA.sunken, borderRadius: 12, padding: 12, gap: 6 }}>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <TextInput value={r.title} onChangeText={(v) => set('roles', draft.roles.map((x, j) => (j === i ? { ...x, title: v.slice(0, 40) } : x)))} accessibilityLabel={`Role ${i + 1} title`} style={[inputStyle, { flex: 1, fontWeight: '600' }] as never} />
              <Text variant="caption" className="text-[12.5px]">{r.hours_per_week} h/week</Text>
              <Pressable accessibilityRole="button" accessibilityLabel={`Remove role ${r.title}`} onPress={() => set('roles', draft.roles.filter((_, j) => j !== i))}><Text variant="caption" className="text-[12.5px] underline">Remove</Text></Pressable>
            </View>
            <TextInput value={r.skills.join(', ')} onChangeText={(v) => set('roles', draft.roles.map((x, j) => (j === i ? { ...x, skills: v.split(',').map((y) => y.trimStart()).slice(0, 6) } : x)))} accessibilityLabel={`Skills for ${r.title}`} placeholder="Skills, separated by commas" placeholderTextColor={colors.faint} style={inputStyle as never} />
            <TextInput value={r.why} onChangeText={(v) => set('roles', draft.roles.map((x, j) => (j === i ? { ...x, why: v.slice(0, 240) } : x)))} multiline accessibilityLabel={`What ${r.title} will do`} placeholder="What this person will do" placeholderTextColor={colors.faint} style={inputStyle as never} />
          </View>
        ))}
      </Section>
      <Section title={`Project plan · ${draft.roadmap_weeks} weeks`} section="milestones" busy={busy} onRewrite={onRewrite} empty={!draft.milestones.length}>
        {draft.milestones.length === 0 ? <Text variant="caption" className="text-[13px]">Copilot proposes the phases of your project, each with its tasks.</Text> : null}
        {draft.milestones.map((m, i) => {
          const upd = (p: Partial<ProjectDraft['milestones'][number]>) => set('milestones', draft.milestones.map((x, j) => (j === i ? { ...x, ...p } : x)));
          const swap = (d: number) => { const a = [...draft.milestones]; [a[i], a[i + d]] = [a[i + d], a[i]]; set('milestones', a); };
          const weeks = Math.max(2, draft.roadmap_weeks);
          return (
            <View key={i} accessibilityLabel={`Phase ${i + 1}`} style={{ borderWidth: 1, borderColor: colors.line, borderRadius: 12, padding: 12, gap: 8, backgroundColor: colors.surface }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Text variant="strong" className="flex-1 text-[12.5px]">{`Phase ${i + 1}`}</Text>
                <Pressable accessibilityRole="button" accessibilityLabel={`Move phase ${i + 1} up`} disabled={i === 0} onPress={() => swap(-1)} hitSlop={6}><ArrowUp size={16} color={i === 0 ? colors.faint : colors.mute} /></Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel={`Move phase ${i + 1} down`} disabled={i === draft.milestones.length - 1} onPress={() => swap(1)} hitSlop={6}><ArrowDown size={16} color={i === draft.milestones.length - 1 ? colors.faint : colors.mute} /></Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel={`Remove phase ${i + 1}`} onPress={() => set('milestones', draft.milestones.filter((_, j) => j !== i))} hitSlop={6}><Trash2 size={16} color={colors.danger} /></Pressable>
              </View>
              <TextInput value={m.title} onChangeText={(v) => upd({ title: v.slice(0, 120) })} placeholder="Phase name" placeholderTextColor={colors.faint} accessibilityLabel={`Phase ${i + 1} name`} style={[inputStyle, { fontWeight: '600' }] as never} />
              <TextInput value={m.goal} onChangeText={(v) => upd({ goal: v.slice(0, 300) })} multiline placeholder="What is this phase for?" placeholderTextColor={colors.faint} accessibilityLabel={`Phase ${i + 1} goal`} style={[inputStyle, { minHeight: 44, textAlignVertical: 'top', fontSize: 13.5 }] as never} />
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}><Text variant="caption" className="text-[12.5px]">Starts in week</Text><Stepper value={m.start_week} min={1} max={weeks} suffix="" onChange={(n) => upd({ start_week: n, end_week: Math.max(n, m.end_week) })} /></View>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}><Text variant="caption" className="text-[12.5px]">Ends in week</Text><Stepper value={m.end_week} min={m.start_week} max={weeks} suffix="" onChange={(n) => upd({ end_week: n })} /></View>
              <TextInput value={m.tasks.map((t) => t.title).join('\n')} onChangeText={(v) => upd({ tasks: v.split('\n').slice(0, 12).map((t, k) => ({ title: t.slice(0, 120), done_when: m.tasks[k]?.done_when ?? '' })) })}
                multiline placeholder="One task per line" placeholderTextColor={colors.faint} accessibilityLabel={`Tasks for phase ${i + 1}, one per line`} style={[inputStyle, { minHeight: 70, textAlignVertical: 'top', fontSize: 13.5 }] as never} />
            </View>
          );
        })}
        <Pressable accessibilityRole="button" accessibilityLabel="Add a phase" onPress={() => { const last = draft.milestones[draft.milestones.length - 1]; const st = Math.min(Math.max(2, draft.roadmap_weeks), (last?.end_week ?? 0) + 1); set('milestones', [...draft.milestones, { title: '', goal: '', start_week: st, end_week: st, tasks: [] }]); }}
          style={{ height: 44, borderRadius: 12, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.line, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6 }}><Plus size={15} color={colors.ink} /><Text variant="strong" className="text-[13.5px]">Add a phase</Text></Pressable>
      </Section>
    </ScrollView>
  );
}

// ───────── Final review ─────────
function Review({ draft, missing, creating, onBack, onCreate, roomy }: { draft: ProjectDraft; missing: string[]; creating: boolean; onBack: () => void; onCreate: () => void; roomy: boolean }) {
  const insets = useSafeAreaInsets();
  const row = (label: string, value: ReactNode) => <View style={{ gap: 4 }}><Text variant="label">{label}</Text>{typeof value === 'string' ? <Text variant="body" className="text-[14.5px] leading-[21px]">{value || '—'}</Text> : value}</View>;
  const list = (items: string[]) => items.length ? <View style={{ gap: 2 }}>{items.map((x, i) => <Text key={i} variant="body" className="text-[14px]">• {x}</Text>)}</View> : <Text variant="caption">—</Text>;
  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.bg }} contentContainerStyle={{ padding: roomy ? 40 : 18, paddingTop: roomy ? 32 : insets.top + 18, gap: 22, maxWidth: 820, width: '100%', alignSelf: 'center', paddingBottom: 80 }}>
      <View style={{ gap: 4 }}>
        <Text variant="title" accessibilityRole="header" style={{ fontSize: 24 }}>Review your project</Text>
        <Text variant="caption" className="text-[13.5px]">This is what people will see. Creating it publishes it so people can find it and apply. You can edit everything afterwards.</Text>
      </View>
      {missing.length ? (
        <View accessibilityRole="alert" style={{ borderWidth: 1, borderColor: colors.danger, borderRadius: 12, padding: 14, gap: 4 }}>
          <Text variant="strong" className="text-[14px]">Still needed before it can be created</Text>
          {missing.map((m) => <Text key={m} variant="caption" className="text-[13px]">• {m}</Text>)}
          <Text variant="caption" className="text-[12.5px]">Go back and tell Copilot, or fill these in on the project document.</Text>
        </View>
      ) : null}
      {row('Name', draft.name)}{row('Pitch', draft.tagline)}{row('Category', draft.category)}
      {row('Problem and solution', draft.problem_and_solution)}{row('Who it’s for', draft.audience)}{row('Where it could go', draft.vision)}
      {row('In V1', list(draft.in_v1))}{row('Not in V1', list(draft.out_of_scope))}{row('Technologies', draft.tech.join(', '))}
      {row('People you need', list(draft.roles.map((r) => `${r.title} (${r.hours_per_week} h/week, ${r.skills.join(', ')}): ${r.why}`)))}
      {row(`Phases (${draft.roadmap_weeks} weeks)`, list(draft.milestones.map((m, i) => `${m.title} · ${m.tasks.length} ${m.tasks.length === 1 ? 'task' : 'tasks'}`)))}
      <Text variant="caption" className="text-[12.5px]">Defaults you can change on the project page later: remote, open to people in any country, English, idea stage. Written with AI help: check it says what you mean.</Text>
      <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
        <Button label={creating ? 'Creating…' : 'Create project'} disabled={!!missing.length || creating} onPress={onCreate} />
        <Button label="Keep editing" variant="secondary" disabled={creating} onPress={onBack} />
      </View>
    </ScrollView>
  );
}
