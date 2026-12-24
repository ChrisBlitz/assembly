import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AccountsPanel, CopilotUsagePanel, DecisionsPanel, ReportActions } from '@/components/AdminTrust';
import { Btn, Card, Chip, Meta, Tx } from '@/components/web/ui';
import { useAdminErrors, useAdminReports, useIsAdmin, useResolveReport, type AdminReport } from '@/lib/admin';
import { friendlyMessage } from '@/lib/errors';
import { timeAgo } from '@/lib/format';
import { usePage, usePageTitle } from '@/lib/layout';
import { useStore } from '@/lib/store';
import { colors } from '@/theme';
import { WEB_EXTRA } from '@/theme/webTokens';

type Tab = 'open' | 'closed' | 'decisions' | 'copilot' | 'accounts' | 'errors';
const STATUS_LABEL: Record<string, string> = { reviewed: 'Reviewed', actioned: 'Action taken', dismissed: 'Dismissed', open: 'Open' };

/** Owner-only: reports people sent, and the error log. The database refuses every call from someone who is not an admin. */
export default function Admin() {
  const insets = useSafeAreaInsets();
  const head = usePage('reading');
  usePageTitle('Admin');
  const { isAdmin, isLoading } = useIsAdmin();
  const [tab, setTab] = useState<Tab>('open');
  const open = useAdminReports('open', isAdmin);
  const closed = useAdminReports('closed', isAdmin && tab === 'closed');
  const errors = useAdminErrors(7, isAdmin && tab === 'errors');

  if (isLoading) return <View style={{ flex: 1, padding: 32 }}><Tx tone="ink3">Loading…</Tx></View>;
  if (!isAdmin) {
    return (
      <View style={[{ flex: 1, padding: 32, paddingTop: insets.top + 32, gap: 8 }, head]}>
        <Tx s={20} w={600}>Not available</Tx>
        <Tx tone="ink2">This page is only for the people who run Assembly.</Tx>
        <View style={{ flexDirection: 'row', marginTop: 8 }}><Btn onPress={() => router.replace('/')}>Go home</Btn></View>
      </View>
    );
  }

  const openCount = open.data?.length ?? 0;
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={[{ padding: 24, paddingTop: insets.top + 24, paddingBottom: 60, gap: 20 }, head]}>
      <View style={{ gap: 4 }}>
        <Tx s={24} w={600}>Admin</Tx>
        <Tx s={13.5} tone="ink2">Reports people sent, and errors people hit. Only admins can open this page; the database checks it on every request.</Tx>
      </View>
      <View style={{ flexDirection: 'row', gap: 18, borderBottomWidth: 1, borderBottomColor: colors.line }}>
        {([['open', `Open reports${openCount ? ` ${openCount}` : ''}`], ['closed', 'Resolved'], ['decisions', 'Decisions and appeals'], ['copilot', 'Copilot use'], ['accounts', 'Unused accounts'], ['errors', 'Error log']] as const).map(([k, l]) => (
          <Pressable key={k} onPress={() => setTab(k)} accessibilityRole="tab" aria-selected={tab === k} style={{ height: 36, justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: tab === k ? colors.ink : 'transparent', marginBottom: -1 }}>
            <Tx s={13.5} w={tab === k ? 600 : 400} tone={tab === k ? 'ink' : 'ink3'}>{l}</Tx>
          </Pressable>
        ))}
      </View>

      {tab === 'open' ? (
        open.isLoading ? <Tx tone="ink3">Loading…</Tx> : open.error ? <Tx tone="red">{friendlyMessage(open.error)}</Tx>
          : openCount === 0 ? <Card pad={20}><Tx tone="ink2">No open reports. When someone reports a person or a project, it shows up here.</Tx></Card>
          : <View style={{ gap: 12 }}>{open.data!.map((r) => <ReportCard key={r.id} r={r} />)}</View>
      ) : null}

      {tab === 'closed' ? (
        closed.isLoading ? <Tx tone="ink3">Loading…</Tx> : closed.error ? <Tx tone="red">{friendlyMessage(closed.error)}</Tx>
          : (closed.data ?? []).length === 0 ? <Card pad={20}><Tx tone="ink2">Nothing resolved yet.</Tx></Card>
          : <View style={{ gap: 12 }}>{closed.data!.map((r) => <ReportCard key={r.id} r={r} />)}</View>
      ) : null}

      {tab === 'decisions' ? <DecisionsPanel /> : null}
      {tab === 'copilot' ? <CopilotUsagePanel /> : null}
      {tab === 'accounts' ? <AccountsPanel /> : null}

      {tab === 'errors' ? (
        errors.isLoading ? <Tx tone="ink3">Loading…</Tx> : errors.error ? <Tx tone="red">{friendlyMessage(errors.error)}</Tx>
          : (errors.data ?? []).length === 0 ? <Card pad={20}><Tx tone="ink2">No errors in the last 7 days.</Tx></Card>
          : (
            <View style={{ gap: 10 }}>
              <Tx s={13} tone="ink3">Last 7 days, grouped by message. Kept for 30 days, then deleted automatically.</Tx>
              {errors.data!.map((e, i) => (
                <Card key={`${e.message}-${i}`} pad={16} gap={6}>
                  <Tx s={14} w={500}>{e.message}</Tx>
                  <Meta>{e.occurrences} {e.occurrences === 1 ? 'time' : 'times'} · {e.people} {e.people === 1 ? 'person' : 'people'} · {e.route ?? 'unknown page'} · last {timeAgo(e.lastSeen)}</Meta>
                </Card>
              ))}
            </View>
          )
      ) : null}
    </ScrollView>
  );
}

function ReportCard({ r }: { r: AdminReport }) {
  const users = useStore((s) => s.users);
  const reporter = users.find((u) => u.id === r.reporterId)?.name;
  const resolve = useResolveReport();
  const [note, setNote] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const target = r.kind === 'project' ? `/project/${r.targetId}` : `/u/${r.targetId}`;
  const act = (status: 'reviewed' | 'actioned' | 'dismissed') => {
    setErr(null);
    resolve.mutate({ id: r.id, status, note }, { onError: (e) => setErr(friendlyMessage(e)) });
  };
  return (
    <Card pad={18} gap={10}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <Chip tone={r.status === 'open' ? 'or' : 'flat'}>{STATUS_LABEL[r.status] ?? r.status}</Chip>
        <Chip tone="flat">{r.kind === 'project' ? 'Project' : 'Person'}</Chip>
        <Meta>{timeAgo(r.createdAt)}</Meta>
      </View>
      <Tx s={15} w={600}>{r.reason}</Tx>
      {r.detail ? <Tx s={13.5} tone="ink2" lh={1.5}>{r.detail}</Tx> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <Tx s={13}>About: <Tx s={13} w={600}>{r.targetName ?? 'no longer exists'}</Tx></Tx>
        {r.targetName ? <Pressable accessibilityRole="link" onPress={() => router.push(target as never)}><Tx s={13} tone="ink2" style={{ textDecorationLine: 'underline' }}>Open</Tx></Pressable> : null}
      </View>
      <Meta>Sent by {reporter ?? 'a member'}</Meta>
      {r.status === 'open' ? (
        <View style={{ gap: 8 }}>
          <TextInput value={note} onChangeText={setNote} maxLength={500} placeholder="What you did (kept with the report, optional)" placeholderTextColor={colors.faint} accessibilityLabel="Resolution note"
            style={{ borderWidth: 1, borderColor: WEB_EXTRA.borderStrong, borderRadius: 8, paddingHorizontal: 12, height: 38, fontSize: 13.5, color: colors.ink, backgroundColor: colors.surface }} />
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            <Btn size="sm" kind="primary" disabled={resolve.isPending} onPress={() => act('actioned')}>Action taken</Btn>
            <Btn size="sm" disabled={resolve.isPending} onPress={() => act('reviewed')}>Reviewed, no action</Btn>
            <Btn size="sm" disabled={resolve.isPending} onPress={() => act('dismissed')}>Dismiss</Btn>
          </View>
          {r.targetName ? <ReportActions kind={r.kind} targetId={r.targetId} reportId={r.id} /> : null}
          {err ? <Tx s={13} tone="red">{err}</Tx> : null}
        </View>
      ) : r.resolutionNote ? <Tx s={13} tone="ink2">Note: {r.resolutionNote}</Tx> : null}
    </Card>
  );
}
