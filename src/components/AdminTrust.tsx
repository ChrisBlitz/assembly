import { useState } from 'react';
import { TextInput, View } from 'react-native';
import { Btn, Card, Chip, Meta, Tx } from '@/components/web/ui';
import { friendlyMessage } from '@/lib/errors';
import { timeAgo } from '@/lib/format';
import { useAdminAppeals, useAdminDecisions, useCopilotUsage, useDecideAppeal, useDeleteUnfinished, useTakeAction, useUnfinishedAccounts, type ModAction } from '@/lib/trustCare';
import { colors } from '@/theme';
import { WEB_EXTRA } from '@/theme/webTokens';

const input = { borderWidth: 1, borderColor: WEB_EXTRA.borderStrong, borderRadius: 8, paddingHorizontal: 12, minHeight: 38, fontSize: 13.5, color: colors.ink, backgroundColor: colors.surface } as const;
const ACTION_LABEL: Record<ModAction, string> = { warn: 'Warning', restrict: 'Account limited', lift: 'Limit lifted', archive_project: 'Project archived', restore_project: 'Project restored' };

/** Under an open report: act on it with a written reason. The person is told the reason and can appeal. */
export function ReportActions({ kind, targetId, reportId }: { kind: 'user' | 'project' | string; targetId: string; reportId: string }) {
  const take = useTakeAction();
  const [reason, setReason] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const k = kind === 'project' ? 'project' : 'user';
  const go = (action: ModAction, days?: number) => {
    setErr(null);
    take.mutate({ kind: k, target: targetId, action, reason, days, report: reportId }, { onSuccess: () => setSent(ACTION_LABEL[action]), onError: (e) => setErr(friendlyMessage(e)) });
  };
  if (sent) return <Tx s={13} tone="ink2">Done: {sent}. The person has been told, and can appeal.</Tx>;
  return (
    <View style={{ gap: 8 }}>
      <TextInput value={reason} onChangeText={setReason} maxLength={500} multiline placeholder="Reason (the person will read this)" placeholderTextColor={colors.faint} accessibilityLabel="Reason for the action" style={input} />
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        {k === 'user' ? (
          <>
            <Btn size="sm" disabled={take.isPending || reason.trim().length < 5} onPress={() => go('warn')}>Warn</Btn>
            <Btn size="sm" disabled={take.isPending || reason.trim().length < 5} onPress={() => go('restrict', 7)}>Limit for 7 days</Btn>
            <Btn size="sm" disabled={take.isPending || reason.trim().length < 5} onPress={() => go('restrict', 30)}>Limit for 30 days</Btn>
          </>
        ) : <Btn size="sm" disabled={take.isPending || reason.trim().length < 5} onPress={() => go('archive_project')}>Archive the project</Btn>}
      </View>
      <Tx s={12} tone="ink3">Limited = can still read and appeal, but can’t post projects, apply, message or post updates. Archived = hidden from Discover; the team keeps its record. Both can be undone below.</Tx>
      {err ? <Tx s={13} tone="red">{err}</Tx> : null}
    </View>
  );
}

/** Appeals waiting for an answer, then every decision taken (with a one-tap undo). */
export function DecisionsPanel() {
  const appeals = useAdminAppeals(true);
  const decisions = useAdminDecisions(true);
  const decide = useDecideAppeal();
  const take = useTakeAction();
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);
  return (
    <View style={{ gap: 14 }}>
      <Tx s={14} w={600}>Appeals waiting for you{appeals.data?.length ? ` (${appeals.data.length})` : ''}</Tx>
      {appeals.isLoading ? <Tx tone="ink3">Loading…</Tx> : (appeals.data ?? []).length === 0 ? <Card pad={16}><Tx tone="ink2">No appeals waiting.</Tx></Card> : appeals.data!.map((a) => (
        <Card key={a.id} pad={16} gap={8}>
          <Meta>{a.userName ?? 'A member'} · {ACTION_LABEL[a.action]} · {timeAgo(a.createdAt)}</Meta>
          <Tx s={13} tone="ink2">Your reason was: {a.actionReason}</Tx>
          <Tx s={14}>“{a.message}”</Tx>
          <TextInput value={answers[a.id] ?? ''} onChangeText={(t) => setAnswers((x) => ({ ...x, [a.id]: t }))} maxLength={500} placeholder="Your answer (they will read it)" placeholderTextColor={colors.faint} accessibilityLabel="Answer to the appeal" style={input} />
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            <Btn size="sm" disabled={decide.isPending} onPress={() => { setErr(null); decide.mutate({ id: a.id, outcome: 'reversed', response: answers[a.id] ?? '' }, { onError: (e) => setErr(friendlyMessage(e)) }); }}>Reverse the decision</Btn>
            <Btn size="sm" disabled={decide.isPending} onPress={() => { setErr(null); decide.mutate({ id: a.id, outcome: 'upheld', response: answers[a.id] ?? '' }, { onError: (e) => setErr(friendlyMessage(e)) }); }}>Keep the decision</Btn>
          </View>
        </Card>
      ))}
      {err ? <Tx s={13} tone="red">{err}</Tx> : null}
      <Tx s={14} w={600} style={{ marginTop: 6 }}>Every decision taken</Tx>
      {decisions.isLoading ? <Tx tone="ink3">Loading…</Tx> : (decisions.data ?? []).length === 0 ? <Card pad={16}><Tx tone="ink2">No decisions yet.</Tx></Card> : decisions.data!.map((d) => (
        <Card key={d.id} pad={14} gap={6}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <Chip tone="flat">{ACTION_LABEL[d.action]}</Chip>
            <Tx s={13.5} w={600}>{d.targetName ?? 'removed'}</Tx>
            <Meta>{timeAgo(d.createdAt)}{d.expiresAt ? ` · ends ${new Date(d.expiresAt).toLocaleDateString()}` : ''}{d.reversedAt ? ' · reversed' : ''}{d.appealStatus ? ` · appeal ${d.appealStatus}` : ''}</Meta>
          </View>
          <Tx s={13} tone="ink2">{d.reason}</Tx>
          {!d.reversedAt && (d.action === 'restrict' || d.action === 'archive_project') ? (
            <View style={{ flexDirection: 'row' }}>
              <Btn size="sm" disabled={take.isPending} onPress={() => take.mutate({ kind: d.targetKind === 'project' ? 'project' : 'user', target: d.targetId, action: d.action === 'restrict' ? 'lift' : 'restore_project', reason: 'Decision undone by an administrator' })}>{d.action === 'restrict' ? 'Lift the limit' : 'Restore the project'}</Btn>
            </View>
          ) : null}
        </Card>
      ))}
    </View>
  );
}

const money = (n: number) => `$${n.toFixed(2)}`;
export function CopilotUsagePanel() {
  const [days, setDays] = useState(30);
  const u = useCopilotUsage(days, true);
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', gap: 8 }}>{[7, 30, 90].map((d) => <Btn key={d} size="sm" kind={days === d ? 'primary' : undefined} onPress={() => setDays(d)}>{`${d} days`}</Btn>)}</View>
      {u.isLoading ? <Tx tone="ink3">Loading…</Tx> : u.error ? <Tx tone="red">{friendlyMessage(u.error)}</Tx> : u.data ? (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
            {([[String(u.data.calls), 'Copilot requests'], [String(u.data.people), 'People using it'], [String(u.data.failed), 'Failed requests'], [money(u.data.costUsd), `Cost, last ${days} days`], [money(u.data.monthCostUsd), 'Cost this month (cap is set on the server)']] as const).map(([n, l]) => (
              <Card key={l} pad={16} style={{ flexGrow: 1, flexBasis: 150, gap: 4 }}><Tx s={22} w={600}>{n}</Tx><Tx s={12} tone="ink2">{l}</Tx></Card>
            ))}
          </View>
          <Card pad={16} gap={8}>
            <Tx s={14} w={600}>By job</Tx>
            {u.data.byKind.length === 0 ? <Tx tone="ink2">No requests in this period.</Tx> : u.data.byKind.map((k) => <View key={k.kind} style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Tx s={13.5}>{k.kind}</Tx><Meta>{k.calls} requests · {money(k.costUsd)}</Meta></View>)}
          </Card>
        </>
      ) : null}
    </View>
  );
}

export function AccountsPanel() {
  const days = 45;
  const list = useUnfinishedAccounts(days, true);
  const del = useDeleteUnfinished();
  const [confirm, setConfirm] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const n = list.data?.length ?? 0;
  return (
    <View style={{ gap: 12 }}>
      <Tx s={13.5} tone="ink2">Accounts that signed up more than {days} days ago and never finished setting up: no project, no team, no application, no message. Nothing is deleted unless you press the button, and only these accounts are touched.</Tx>
      {list.isLoading ? <Tx tone="ink3">Loading…</Tx> : list.error ? <Tx tone="red">{friendlyMessage(list.error)}</Tx> : (
        <Card pad={16} gap={10}>
          <Tx s={22} w={600}>{n}</Tx><Tx s={12} tone="ink2">{n === 1 ? 'account would be removed' : 'accounts would be removed'}</Tx>
          {n > 0 && !confirm ? <View style={{ flexDirection: 'row' }}><Btn size="sm" onPress={() => setConfirm(true)}>Remove them…</Btn></View> : null}
          {confirm ? (
            <View style={{ gap: 8 }}>
              <Tx s={13} w={600}>This cannot be undone. Remove {n} {n === 1 ? 'account' : 'accounts'} now?</Tx>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Btn size="sm" kind="primary" disabled={del.isPending} onPress={() => del.mutate(days, { onSuccess: (c) => { setConfirm(false); setMsg(`Removed ${c}.`); }, onError: (e) => setMsg(friendlyMessage(e)) })}>Yes, remove</Btn>
                <Btn size="sm" onPress={() => setConfirm(false)}>Cancel</Btn>
              </View>
            </View>
          ) : null}
          {msg ? <Tx s={13} tone="ink2">{msg}</Tx> : null}
        </Card>
      )}
    </View>
  );
}
