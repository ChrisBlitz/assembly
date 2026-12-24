import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar } from '@/components/ui/Avatar';
import { Btn, Card, Chip, Meta, Tx } from '@/components/web/ui';
import { friendlyMessage } from '@/lib/errors';
import { timeAgo } from '@/lib/format';
import { daysLeft, isExpired, useInvitationActions, useMyInvitations, type Invitation } from '@/lib/invitations';
import { usePage, usePageTitle } from '@/lib/layout';
import { actions, useStore } from '@/lib/store';

/** Invitations sent to me: accept (I join the team in that role) or decline. */
export default function Invites() {
  const insets = useSafeAreaInsets();
  const head = usePage('reading');
  usePageTitle('Invitations');
  const q = useMyInvitations();
  const all = q.data ?? [];
  const open = all.filter((i) => i.status === 'pending' && !isExpired(i));
  const past = all.filter((i) => !(i.status === 'pending' && !isExpired(i)));
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={[{ padding: 24, paddingTop: insets.top + 24, paddingBottom: 60, gap: 18 }, head]}>
      <View style={{ gap: 4 }}>
        <Tx s={24} w={600}>Invitations</Tx>
        <Tx s={13.5} tone="ink2">Founders who asked you to join their team. Accepting puts you on the team in that role. Invitations expire after 7 days.</Tx>
      </View>
      {q.isLoading ? <Tx tone="ink3">Loading…</Tx> : q.error ? <Tx tone="red">{friendlyMessage(q.error)}</Tx>
        : open.length === 0 ? <Card pad={20}><Tx tone="ink2">No open invitations. When a founder invites you to their team, it shows up here.</Tx></Card>
        : <View style={{ gap: 12 }}>{open.map((i) => <InviteCard key={i.id} i={i} />)}</View>}
      {past.length ? (
        <View style={{ gap: 10, marginTop: 8 }}>
          <Tx s={13} w={600} tone="ink2">Earlier</Tx>
          {past.slice(0, 20).map((i) => <InviteCard key={i.id} i={i} past />)}
        </View>
      ) : null}
    </ScrollView>
  );
}

const PAST_LABEL: Record<string, string> = { accepted: 'Accepted', declined: 'Declined', cancelled: 'Withdrawn by the founder', pending: 'Expired' };

function InviteCard({ i, past }: { i: Invitation; past?: boolean }) {
  const project = useStore((s) => s.projects.find((p) => p.id === i.projectId));
  const inviter = useStore((s) => s.users.find((u) => u.id === i.inviterId));
  const role = project?.roles.find((r) => r.id === i.roleId);
  const { respond } = useInvitationActions();
  const [err, setErr] = useState<string | null>(null);
  const answer = (accept: boolean) => {
    setErr(null);
    respond.mutate({ id: i.id, accept }, {
      onSuccess: async () => { await actions.refresh(); if (accept) router.push(`/workspace/${i.projectId}` as never); },
      onError: (e) => setErr(friendlyMessage(e)),
    });
  };
  return (
    <Card pad={18} gap={10}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        {inviter ? <Avatar user={inviter} size={28} /> : null}
        <Tx s={15} w={600} style={{ flexShrink: 1 }}>{inviter?.name ?? 'A founder'} invited you to {project?.name ?? 'a project'}</Tx>
        {past ? <Chip tone="flat">{PAST_LABEL[i.status] ?? i.status}</Chip> : <Chip tone="or">{daysLeft(i)} {daysLeft(i) === 1 ? 'day' : 'days'} left</Chip>}
      </View>
      <Tx s={13.5}>Role: <Tx s={13.5} w={600}>{role?.title ?? 'a role on the team'}</Tx>{role ? <Tx s={13.5} tone="ink2">  ·  {role.hoursPerWeek} h a week</Tx> : null}</Tx>
      {project?.tagline ? <Tx s={13.5} tone="ink2">{project.tagline}</Tx> : null}
      {i.message ? <Tx s={13.5} lh={1.5}>“{i.message}”</Tx> : null}
      <Meta>Sent {timeAgo(i.createdAt)}</Meta>
      {!past ? (
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          <Btn kind="primary" disabled={respond.isPending} onPress={() => answer(true)}>Accept and join</Btn>
          <Btn disabled={respond.isPending} onPress={() => answer(false)}>Decline</Btn>
          {project ? <Btn onPress={() => router.push(`/project/${project.id}` as never)}>View project</Btn> : null}
        </View>
      ) : null}
      {err ? <Tx s={13} tone="red">{err}</Tx> : null}
    </Card>
  );
}
