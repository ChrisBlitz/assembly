import { useState } from 'react';
import { ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Btn, Card, Chip, Meta, Tx } from '@/components/web/ui';
import { friendlyMessage } from '@/lib/errors';
import { timeAgo } from '@/lib/format';
import { usePage, usePageTitle } from '@/lib/layout';
import { describeDecision, useAppeal, useMyModeration, type MyDecision } from '@/lib/trustCare';
import { colors } from '@/theme';
import { WEB_EXTRA } from '@/theme/webTokens';

/** Decisions about your account or your projects, the reason for each, and one appeal per decision. */
export default function Moderation() {
  const insets = useSafeAreaInsets();
  const head = usePage('reading');
  usePageTitle('Decisions about you');
  const q = useMyModeration();
  const until = q.data?.restrictedUntil;
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={[{ padding: 24, paddingTop: insets.top + 24, paddingBottom: 60, gap: 18 }, head]}>
      <View style={{ gap: 4 }}>
        <Tx s={24} w={600}>Decisions about you</Tx>
        <Tx s={13.5} tone="ink2">When someone who runs Assembly acts on your account or a project of yours, it is listed here with the reason. You can appeal each decision once, and a person reads the appeal.</Tx>
      </View>
      {until ? <Card pad={16}><Tx s={14} w={600}>Your account is limited until {new Date(until).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}.</Tx><Tx s={13} tone="ink2">You can read everything and appeal below. You can’t post projects, apply, message or post updates until then.</Tx></Card> : null}
      {q.isLoading ? <Tx tone="ink3">Loading…</Tx> : q.error ? <Tx tone="red">{friendlyMessage(q.error)}</Tx>
        : (q.data?.actions ?? []).length === 0 ? <Card pad={20}><Tx tone="ink2">Nothing here. No decisions have been made about you or your projects.</Tx></Card>
        : <View style={{ gap: 12 }}>{q.data!.actions.map((d) => <Decision key={d.id} d={d} />)}</View>}
    </ScrollView>
  );
}

function Decision({ d }: { d: MyDecision }) {
  const appeal = useAppeal();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const done = !!d.appeal;
  return (
    <Card pad={18} gap={8}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <Tx s={15} w={600} style={{ flexShrink: 1 }}>{describeDecision(d)}</Tx>
        {d.reversed ? <Chip tone="shp">Reversed</Chip> : null}
        <Meta>{timeAgo(d.createdAt)}</Meta>
      </View>
      <Tx s={14} tone="ink2">Reason: {d.reason}</Tx>
      {d.appeal ? (
        <View style={{ gap: 4 }}>
          <Tx s={13} w={600}>{d.appeal.status === 'open' ? 'Your appeal is waiting for a person to read it.' : d.appeal.status === 'reversed' ? 'Your appeal was accepted: the decision was reversed.' : 'Your appeal was read and the decision stands.'}</Tx>
          {d.appeal.response ? <Tx s={13.5} tone="ink2">Answer: {d.appeal.response}</Tx> : null}
        </View>
      ) : null}
      {!done && !d.reversed && d.action !== 'lift' && d.action !== 'restore_project' ? (
        open ? (
          <View style={{ gap: 8 }}>
            <TextInput value={text} onChangeText={setText} multiline maxLength={1000} placeholder="Tell us what happened, in your own words" placeholderTextColor={colors.faint} accessibilityLabel="Your appeal"
              style={{ minHeight: 80, borderWidth: 1, borderColor: WEB_EXTRA.borderStrong, borderRadius: 8, padding: 12, fontSize: 14, color: colors.ink, backgroundColor: colors.surface, textAlignVertical: 'top' }} />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Btn size="sm" kind="primary" disabled={appeal.isPending || text.trim().length < 10} onPress={() => { setErr(null); appeal.mutate({ actionId: d.id, message: text }, { onError: (e) => setErr(friendlyMessage(e)) }); }}>Send appeal</Btn>
              <Btn size="sm" onPress={() => setOpen(false)}>Cancel</Btn>
            </View>
            {err ? <Tx s={13} tone="red">{err}</Tx> : null}
          </View>
        ) : <View style={{ flexDirection: 'row' }}><Btn size="sm" onPress={() => setOpen(true)}>Appeal this decision</Btn></View>
      ) : null}
    </Card>
  );
}
