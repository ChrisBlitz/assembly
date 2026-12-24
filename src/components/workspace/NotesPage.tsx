import { Sparkles } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { Btn, Card, Chip, Meta, Tx } from '@/components/web/ui';
import { askAssist } from '@/lib/copilotAssist';
import { friendlyMessage } from '@/lib/errors';
import { timeAgo } from '@/lib/format';
import { givePeerFeedback, saveCaseStudy, setWebhook, useDecisionActions, useDecisions, useDocActions, useDocs, useGivenFeedback, useHasWebhook, type Doc } from '@/lib/notes';
import { actions } from '@/lib/store';
import { colors } from '@/theme';
import { WEB_EXTRA } from '@/theme/webTokens';
import type { Project, User } from '@/types';

const field = { borderWidth: 1, borderColor: WEB_EXTRA.borderStrong, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 9, fontSize: 14, color: colors.ink, backgroundColor: colors.surface } as const;
type Tab = 'decisions' | 'docs' | 'wrapup' | 'connect';

/** One simple page for what the team writes down: decisions (why we chose), documentation, the wrap-up after shipping, and Slack/Discord. */
export function NotesPage({ project, users, meId, isOwner }: { project: Project; users: User[]; meId: string; isOwner: boolean }) {
  const [tab, setTab] = useState<Tab>('decisions');
  const tabs: [Tab, string][] = [['decisions', 'Decisions'], ['docs', 'Docs'], ['wrapup', project.shippedAt ? 'Wrap-up' : 'Wrap-up (after shipping)'], ...(isOwner ? [['connect', 'Slack or Discord'] as [Tab, string]] : [])];
  return (
    <View style={{ gap: 16 }}>
      <View style={{ gap: 4 }}><Tx s={22} w={600}>Notes</Tx><Tx s={13.5} tone="ink2">What the team decided and why, how things work, and what you took away. Only the team can see this page.</Tx></View>
      <View style={{ flexDirection: 'row', gap: 18, borderBottomWidth: 1, borderBottomColor: colors.line }}>
        {tabs.map(([k, l]) => (
          <Pressable key={k} onPress={() => setTab(k)} accessibilityRole="tab" aria-selected={tab === k} style={{ height: 36, justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: tab === k ? colors.ink : 'transparent', marginBottom: -1 }}>
            <Tx s={13.5} w={tab === k ? 600 : 400} tone={tab === k ? 'ink' : 'ink3'}>{l}</Tx>
          </Pressable>
        ))}
      </View>
      {tab === 'decisions' ? <Decisions project={project} users={users} meId={meId} isOwner={isOwner} /> : null}
      {tab === 'docs' ? <Docs project={project} users={users} /> : null}
      {tab === 'wrapup' ? <WrapUp project={project} users={users} meId={meId} isOwner={isOwner} /> : null}
      {tab === 'connect' && isOwner ? <Connect project={project} /> : null}
    </View>
  );
}

function Decisions({ project, users, meId, isOwner }: { project: Project; users: User[]; meId: string; isOwner: boolean }) {
  const q = useDecisions(project.id); const act = useDecisionActions(project.id);
  const [title, setTitle] = useState(''); const [why, setWhy] = useState(''); const [err, setErr] = useState<string | null>(null);
  const name = (id: string) => (id === meId ? 'You' : users.find((u) => u.id === id)?.name.split(' ')[0] ?? 'A teammate');
  return (
    <View style={{ gap: 12 }}>
      <Card pad={16} gap={8}>
        <Tx s={14} w={600}>Write down a decision</Tx>
        <TextInput value={title} onChangeText={setTitle} maxLength={140} placeholder="What did we decide? e.g. Use Postgres, not Mongo" placeholderTextColor={colors.faint} accessibilityLabel="Decision" style={field} />
        <TextInput value={why} onChangeText={setWhy} maxLength={2000} multiline placeholder="Why? The reasons are what you will want in three months." placeholderTextColor={colors.faint} accessibilityLabel="Why" style={[field, { minHeight: 64, textAlignVertical: 'top' }]} />
        <View style={{ flexDirection: 'row' }}><Btn size="sm" kind="primary" disabled={act.add.isPending || title.trim().length < 3} onPress={() => { setErr(null); act.add.mutate({ title, why }, { onSuccess: () => { setTitle(''); setWhy(''); }, onError: (e) => setErr(friendlyMessage(e)) }); }}>Add to the log</Btn></View>
        {err ? <Tx s={13} tone="red">{err}</Tx> : null}
      </Card>
      {q.isLoading ? <Tx tone="ink3">Loading…</Tx> : q.error ? <Tx tone="red">{friendlyMessage(q.error)}</Tx>
        : (q.data ?? []).length === 0 ? <Tx s={13.5} tone="ink2">No decisions yet. The first one you write here becomes the start of your team’s memory.</Tx>
        : q.data!.map((d) => (
          <Card key={d.id} pad={16} gap={4}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}><Tx s={14.5} w={600} style={{ flex: 1 }}>{d.title}</Tx><Meta>{new Date(d.decidedOn).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</Meta></View>
            {d.why ? <Tx s={13.5} tone="ink2" lh={1.5}>{d.why}</Tx> : null}
            <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}><Meta>{name(d.authorId)}</Meta>{d.authorId === meId || isOwner ? <Pressable accessibilityRole="button" accessibilityLabel={`Delete decision ${d.title}`} onPress={() => act.remove.mutate(d.id)}><Tx s={12} tone="ink3" style={{ textDecorationLine: 'underline' }}>Delete</Tx></Pressable> : null}</View>
          </Card>
        ))}
    </View>
  );
}

function Docs({ project, users }: { project: Project; users: User[] }) {
  const q = useDocs(project.id); const act = useDocActions(project.id);
  const [editing, setEditing] = useState<Doc | 'new' | null>(null);
  const [title, setTitle] = useState(''); const [body, setBody] = useState(''); const [err, setErr] = useState<string | null>(null);
  const open = (d: Doc | 'new') => { setEditing(d); setTitle(d === 'new' ? '' : d.title); setBody(d === 'new' ? '' : d.body); setErr(null); };
  if (editing) {
    return (
      <Card pad={16} gap={8}>
        <TextInput value={title} onChangeText={setTitle} maxLength={120} placeholder="Page title, e.g. How to run it locally" placeholderTextColor={colors.faint} accessibilityLabel="Page title" style={field} />
        <TextInput value={body} onChangeText={setBody} maxLength={20000} multiline placeholder="Write it plainly. Anyone on the team can edit this page." placeholderTextColor={colors.faint} accessibilityLabel="Page text" style={[field, { minHeight: 240, textAlignVertical: 'top' }]} />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Btn size="sm" kind="primary" disabled={act.save.isPending || title.trim().length < 2} onPress={() => { setErr(null); act.save.mutate({ id: editing === 'new' ? undefined : editing.id, title, body }, { onSuccess: () => setEditing(null), onError: (e) => setErr(friendlyMessage(e)) }); }}>Save</Btn>
          <Btn size="sm" onPress={() => setEditing(null)}>Cancel</Btn>
          {editing !== 'new' ? <Btn size="sm" danger onPress={() => act.remove.mutate(editing.id, { onSuccess: () => setEditing(null), onError: (e) => setErr(friendlyMessage(e)) })}>Delete</Btn> : null}
        </View>
        {err ? <Tx s={13} tone="red">{err}</Tx> : null}
      </Card>
    );
  }
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row' }}><Btn size="sm" kind="primary" onPress={() => open('new')}>New page</Btn></View>
      {q.isLoading ? <Tx tone="ink3">Loading…</Tx> : q.error ? <Tx tone="red">{friendlyMessage(q.error)}</Tx>
        : (q.data ?? []).length === 0 ? <Tx s={13.5} tone="ink2">No pages yet. Good first pages: how to run the project, how the pieces fit, and what a new teammate should read first.</Tx>
        : q.data!.map((d) => (
          <Pressable key={d.id} accessibilityRole="button" accessibilityLabel={`Open page ${d.title}`} onPress={() => open(d)}>
            <Card pad={16} gap={4}><Tx s={14.5} w={600}>{d.title}</Tx><Meta>Updated {timeAgo(d.updatedAt)}{d.updatedBy ? ` by ${users.find((u) => u.id === d.updatedBy)?.name.split(' ')[0] ?? 'a teammate'}` : ''}</Meta><Tx s={13} tone="ink2" numberOfLines={2}>{d.body}</Tx></Card>
          </Pressable>
        ))}
    </View>
  );
}

function WrapUp({ project, users, meId, isOwner }: { project: Project; users: User[]; meId: string; isOwner: boolean }) {
  if (!project.shippedAt) return <Card pad={18}><Tx s={14} tone="ink2">This opens once the project has shipped: a short case study of what you built, and private feedback for each teammate.</Tx></Card>;
  const mates = project.team.map((t) => users.find((u) => u.id === t.userId)).filter((u): u is User => !!u && u.id !== meId);
  return <View style={{ gap: 16 }}>{isOwner ? <CaseStudy project={project} /> : null}<Feedback projectId={project.id} mates={mates} /></View>;
}

function CaseStudy({ project }: { project: Project }) {
  const [text, setText] = useState(project.caseStudy ?? ''); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState<string | null>(null);
  const draft = async () => {
    setBusy(true); setMsg(null);
    const r = await askAssist({ kind: 'case_study', projectId: project.id });
    setBusy(false);
    if (!r.ok) { setMsg(r.error); return; }
    const t = r.result.suggested_text || r.result.answer; if (t) { setText(t); setMsg('Copilot wrote a first version. Read it, change what is wrong, then save.'); }
  };
  const save = async () => { try { await saveCaseStudy(project.id, text); await actions.refresh(); setMsg('Saved. It shows on the public showcase if you turned that on.'); } catch (e) { setMsg(friendlyMessage(e)); } };
  return (
    <Card pad={16} gap={8}>
      <Tx s={14} w={600}>Case study</Tx>
      <Tx s={13} tone="ink2">What you built, why, what went well and what you would change. Shown on the public showcase only if you made that public. Only you can edit it.</Tx>
      <TextInput value={text} onChangeText={setText} maxLength={4000} multiline placeholder="Write a few paragraphs, or let Copilot draft a first version from your project." placeholderTextColor={colors.faint} accessibilityLabel="Case study" style={[field, { minHeight: 180, textAlignVertical: 'top' }]} />
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        <Btn size="sm" kind="primary" onPress={save}>Save</Btn>
        <Btn size="sm" icon={<Sparkles size={14} color={colors.ink} />} disabled={busy} onPress={draft}>{busy ? 'Writing…' : 'Draft with Copilot'}</Btn>
      </View>
      {msg ? <Tx s={13} tone="ink2">{msg}</Tx> : null}
    </Card>
  );
}

function Feedback({ projectId, mates }: { projectId: string; mates: User[] }) {
  const given = useGivenFeedback(projectId);
  const [to, setTo] = useState<string | null>(null); const [strengths, setStrengths] = useState(''); const [suggestion, setSuggestion] = useState(''); const [msg, setMsg] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const send = async () => { if (!to) return; setBusy(true); setMsg(null); try { await givePeerFeedback(projectId, to, strengths, suggestion); setMsg('Sent. They see it without your name, and nobody else sees it.'); setTo(null); setStrengths(''); setSuggestion(''); given.refetch(); } catch (e) { setMsg(friendlyMessage(e)); } finally { setBusy(false); } };
  if (!mates.length) return null;
  return (
    <Card pad={16} gap={8}>
      <Tx s={14} w={600}>Feedback for your teammates</Tx>
      <Tx s={13} tone="ink2">Private. They see what you write, not who wrote it, and nobody else sees it: it is never public. Be kind and specific.</Tx>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{mates.map((u) => <Chip key={u.id} tone={to === u.id ? 'or' : 'default'} onPress={() => setTo(u.id)}>{`${u.name.split(' ')[0]}${(given.data ?? []).some((g) => g.toUser === u.id) ? ' ✓' : ''}`}</Chip>)}</View>
      {to ? (
        <View style={{ gap: 8 }}>
          <TextInput value={strengths} onChangeText={setStrengths} maxLength={600} multiline placeholder="What did they do well?" placeholderTextColor={colors.faint} accessibilityLabel="What they did well" style={[field, { minHeight: 70, textAlignVertical: 'top' }]} />
          <TextInput value={suggestion} onChangeText={setSuggestion} maxLength={600} multiline placeholder="One thing that could be better (optional)" placeholderTextColor={colors.faint} accessibilityLabel="One suggestion" style={[field, { minHeight: 56, textAlignVertical: 'top' }]} />
          <View style={{ flexDirection: 'row' }}><Btn size="sm" kind="primary" disabled={busy || strengths.trim().length < 5} onPress={send}>Send</Btn></View>
        </View>
      ) : null}
      {msg ? <Tx s={13} tone="ink2">{msg}</Tx> : null}
    </Card>
  );
}

function Connect({ project }: { project: Project }) {
  const has = useHasWebhook(project.id, true);
  const [url, setUrl] = useState(''); const [msg, setMsg] = useState<string | null>(null);
  const run = async (value: string) => { setMsg(null); try { await setWebhook(project.id, value); setUrl(''); has.refetch(); setMsg(value ? 'Connected. New updates, finished milestones and new teammates will post there.' : 'Disconnected.'); } catch (e) { setMsg(friendlyMessage(e)); } };
  return (
    <Card pad={16} gap={8}>
      <Tx s={14} w={600}>Post team news to Slack or Discord</Tx>
      <Tx s={13} tone="ink2">Paste a webhook address from your Slack or Discord channel. Assembly then posts three things there: a new project update, a finished milestone, and a new teammate. Nothing else, and never private messages. The address is kept secret: nobody, including you, can read it back here.</Tx>
      <Tx s={13} w={600}>{has.data ? 'Connected' : 'Not connected'}</Tx>
      <TextInput value={url} onChangeText={setUrl} autoCapitalize="none" autoCorrect={false} placeholder="https://hooks.slack.com/services/… or https://discord.com/api/webhooks/…" placeholderTextColor={colors.faint} accessibilityLabel="Webhook address" style={field} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Btn size="sm" kind="primary" disabled={!url.trim()} onPress={() => run(url)}>{has.data ? 'Replace address' : 'Connect'}</Btn>
        {has.data ? <Btn size="sm" onPress={() => run('')}>Disconnect</Btn> : null}
      </View>
      {msg ? <Tx s={13} tone="ink2">{msg}</Tx> : null}
    </Card>
  );
}
