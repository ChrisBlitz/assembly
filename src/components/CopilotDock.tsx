import { useGlobalSearchParams, usePathname } from 'expo-router';
import { Sparkles, X } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, TextInput, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AssistResultView } from '@/components/AssistResult';
import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { askAssist, copyText, pageContext, type AssistAction, type AssistResult } from '@/lib/copilotAssist';
import { createTask } from '@/lib/roadmapPlan';
import { actions, useStore } from '@/lib/store';
import { colors } from '@/theme';
import { WEB_EXTRA } from '@/theme/webTokens';

/** Pages that already have their own Copilot, or where a floating button would get in the way. */
const HIDE = /^\/(create-copilot|create|apply|onboarding|sign-in|welcome|reset-password|legal|admin)(\/|$)/;

/**
 * The Copilot button available on every signed-in page. It opens a panel that knows which page you are on and offers the help that
 * fits it (find projects, fit for this project, draft an update, plan a sprint, draft a message, improve your profile, next steps).
 * The server loads the real data as you; everything comes back as a suggestion you read, copy or tick. It never acts for you.
 */
export function CopilotDock() {
  const pathname = usePathname();
  const params = useGlobalSearchParams<{ id?: string }>();
  const insets = useSafeAreaInsets();
  const roomy = useWindowDimensions().width >= 900;
  const [open, setOpen] = useState(false);
  if (HIDE.test(pathname)) return null;
  const ctx = pageContext(pathname, { id: typeof params.id === 'string' ? params.id : undefined });
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel="Open Copilot" onPress={() => setOpen(true)}
        style={(s) => ({ position: 'absolute', right: roomy ? 24 : 16, bottom: (roomy ? 24 : 16) + (roomy ? 0 : insets.bottom + 56), zIndex: 50, flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, paddingHorizontal: 16, borderRadius: 22, backgroundColor: colors.ink, opacity: (s as { hovered?: boolean }).hovered ? 0.92 : 1, shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } })}>
        <Sparkles size={16} color={colors.onInk} /><Text variant="strong" style={{ color: colors.onInk }} className="text-[14px]">Copilot</Text>
      </Pressable>
      {open ? <Panel key={pathname} ctx={ctx} roomy={roomy} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function Panel({ ctx, roomy, onClose }: { ctx: ReturnType<typeof pageContext>; roomy: boolean; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const me = useStore((s) => s.me);
  const project = useStore((s) => s.projects.find((p) => p.id === ctx.projectId));
  const isOwner = !!project && project.ownerId === me.id;
  const isMember = isOwner || !!project?.team.some((t) => t.userId === me.id);
  const [active, setActive] = useState<AssistAction | null>(null);
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AssistResult | null>(null);
  const [copied, setCopied] = useState(false);
  const [live, setLive] = useState('');
  const ctrl = useRef<AbortController | null>(null);

  const acts = ctx.actions.filter((a) => (!a.founderOnly || isOwner) && (ctx.page !== 'workspace' || isMember));
  const run = async (a: AssistAction, q = '') => {
    setActive(a); setBusy(true); setError(null); setResult(null); setLive('');
    const ac = new AbortController(); ctrl.current = ac;
    const r = await askAssist({ kind: a.kind, question: q, projectId: ctx.projectId }, setLive, ac.signal);
    if (ac.signal.aborted) return; // stopped: stop() already reset the panel
    ctrl.current = null; setBusy(false); setLive('');
    if (!r.ok) { setError(r.error); return; }
    setResult(r.result); setCopied(false);
  };
  const stop = () => { ctrl.current?.abort(); ctrl.current = null; setBusy(false); setLive(''); setError('Stopped. Pick something to try again.'); };
  const addToBoard = async (titles: string[]) => {
    if (!project) return;
    const ms = [...project.milestones].sort((a, b) => (a.position ?? 0) - (b.position ?? 0)); const target = ms.find((m) => !m.done) ?? ms[0];
    for (const title of titles) await createTask(project.id, { title, milestoneId: target?.id ?? null });
    await actions.refresh();
  };
  const press = (a: AssistAction) => { if (a.ask) { setActive(a); setResult(null); setError(null); } else void run(a); };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable accessibilityLabel="Close Copilot" onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(23,23,26,0.35)', justifyContent: roomy ? 'flex-end' : 'flex-end', alignItems: roomy ? 'flex-end' : 'stretch' }}>
        <Pressable onPress={() => {}} accessibilityViewIsModal style={{ backgroundColor: colors.bg, width: roomy ? 440 : '100%', maxHeight: '88%', minHeight: roomy ? 360 : 300, borderRadius: roomy ? 20 : 0, borderTopLeftRadius: 20, borderTopRightRadius: 20, margin: roomy ? 24 : 0, paddingBottom: Math.max(16, insets.bottom), borderWidth: roomy ? 1 : 0, borderColor: colors.line, overflow: 'hidden' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 16, borderBottomWidth: 1, borderBottomColor: colors.line }}>
            <View style={{ width: 28, height: 28, borderRadius: 8, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' }}><Sparkles size={15} color={colors.onInk} /></View>
            <View style={{ flex: 1 }}><Text variant="strong" accessibilityRole="header" className="text-[15px]">Copilot</Text><Text variant="caption" className="text-[12.5px]">{ctx.title}</Text></View>
            <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} hitSlop={10}><X size={20} color={colors.mute} /></Pressable>
          </View>
          <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }} keyboardShouldPersistTaps="handled">
            {ctx.page === 'workspace' && !isMember ? <Text variant="body" className="text-[14px]">Copilot help for a project’s workspace is for people on its team.</Text> : (
              <>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {acts.map((a) => { const on = active?.kind === a.kind; return (
                    <Pressable key={a.kind} accessibilityRole="button" aria-pressed={on} disabled={busy} onPress={() => press(a)} style={{ borderWidth: 1, borderColor: on ? colors.ink : WEB_EXTRA.borderStrong, backgroundColor: on ? colors.ink : colors.surface, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 }}>
                      <Text variant="caption" style={{ color: on ? colors.onInk : colors.ink }} className="text-[13.5px]">{a.label}</Text>
                    </Pressable>); })}
                </View>
                {active?.ask && !busy ? (
                  <View style={{ gap: 8 }}>
                    <Text variant="caption" className="text-[13px]">{active.ask}</Text>
                    <TextInput value={question} onChangeText={setQuestion} multiline maxLength={1200} placeholder={ctx.placeholder} placeholderTextColor={colors.faint} accessibilityLabel={active.ask}
                      style={{ minHeight: 70, borderWidth: 1, borderColor: WEB_EXTRA.borderStrong, borderRadius: 12, backgroundColor: colors.surface, padding: 12, fontSize: 14.5, color: colors.ink, textAlignVertical: 'top' }} />
                    <View style={{ flexDirection: 'row' }}><Button label="Ask Copilot" size="sm" disabled={question.trim().length < 5} onPress={() => run(active, question)} /></View>
                  </View>
                ) : null}
                {busy && live ? <Text variant="body" accessibilityLiveRegion="polite" className="text-[14.5px] leading-[21px]">{live}</Text> : null}
                {busy ? <View style={{ gap: 8 }}><Text variant="caption" accessibilityLiveRegion="polite" className="text-[13px]">{live ? 'Finishing the details…' : 'Copilot is reading the page and thinking…'}</Text><View style={{ flexDirection: 'row' }}><Button label="Stop" size="sm" variant="secondary" onPress={stop} /></View></View> : null}
                {error ? <View accessibilityRole="alert" style={{ gap: 8 }}><Text variant="caption" style={{ color: colors.danger }} className="text-[13px]">{error}</Text>{active ? <View style={{ flexDirection: 'row' }}><Button label="Try again" size="sm" variant="secondary" onPress={() => run(active, question)} /></View> : null}</View> : null}
                {result ? <AssistResultView key={`${active?.kind}-${result.answer.length}-${result.tasks.map((t) => t.title).join('|')}`} result={result} onAddTasks={isOwner && active?.kind === 'sprint_plan' ? addToBoard : undefined} addNote="Added to your first unfinished milestone; move or edit them on the board." onCopy={async (t) => setCopied(await copyText(t))} copied={copied} onNavigate={onClose} /> : null}
                {!active && !result ? <Text variant="caption" className="text-[13px] leading-[19px]">Pick something above. Copilot reads what’s on this page, as you, and only suggests: you decide what to use.</Text> : null}
              </>
            )}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

