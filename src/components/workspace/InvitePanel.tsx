import { useMemo, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { Avatar } from '@/components/ui/Avatar';
import { Btn, Card, Meta, Tx, Up } from '@/components/web/ui';
import { friendlyMessage } from '@/lib/errors';
import { daysLeft, isExpired, useInvitationActions, useProjectInvitations } from '@/lib/invitations';
import { colors } from '@/theme';
import { WEB_EXTRA } from '@/theme/webTokens';
import type { Project, User } from '@/types';

/** Founder only: invite a specific person to one open role, and see or withdraw the invitations still waiting for an answer. */
export function InvitePanel({ project, users, meId }: { project: Project; users: User[]; meId: string }) {
  const openRoles = project.roles.filter((r) => !r.filled);
  const [q, setQ] = useState(''); const [who, setWho] = useState<User | null>(null); const [roleId, setRoleId] = useState<string | null>(openRoles[0]?.id ?? null);
  const [msg, setMsg] = useState(''); const [err, setErr] = useState<string | null>(null); const [sent, setSent] = useState<string | null>(null);
  const list = useProjectInvitations(project.id);
  const { invite, cancel } = useInvitationActions();
  const onTeam = useMemo(() => new Set([project.ownerId, ...project.team.map((t) => t.userId)]), [project]);
  const needle = q.trim().toLowerCase().replace(/^@/, '');
  const hits = needle.length < 2 ? [] : users.filter((u) => !onTeam.has(u.id) && u.id !== meId && (u.name.toLowerCase().includes(needle) || u.handle.toLowerCase().includes(needle))).slice(0, 6);
  const pending = (list.data ?? []).filter((i) => i.status === 'pending' && !isExpired(i));
  if (project.isDraft || project.archivedAt || project.shippedAt) return null;

  const send = () => {
    setErr(null); setSent(null);
    if (!who) { setErr('Choose who to invite.'); return; }
    if (!roleId) { setErr('Choose a role.'); return; }
    invite.mutate({ projectId: project.id, roleId, inviteeId: who.id, message: msg }, {
      onSuccess: () => { setSent(`Invitation sent to ${who.name}. They have 7 days to answer.`); setWho(null); setQ(''); setMsg(''); },
      onError: (e) => setErr(friendlyMessage(e)),
    });
  };

  return (
    <View style={{ gap: 10 }}>
      <Up>Invite someone</Up>
      <Card pad={16} gap={12}>
        {openRoles.length === 0 ? <Tx s={13} tone="ink2">Every role is filled. Add or re-open a role to invite someone.</Tx> : (
          <>
            {who ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Avatar user={who} size={28} /><View style={{ flex: 1 }}><Tx s={14} w={600}>{who.name}</Tx><Meta>@{who.handle}</Meta></View>
                <Pressable accessibilityRole="button" onPress={() => setWho(null)}><Tx s={12.5} tone="ink3" style={{ textDecorationLine: 'underline' }}>Change</Tx></Pressable>
              </View>
            ) : (
              <View style={{ gap: 6 }}>
                <TextInput value={q} onChangeText={(v) => { setQ(v); setErr(null); setSent(null); }} placeholder="Search by name or @handle" placeholderTextColor={colors.faint} accessibilityLabel="Search people to invite" autoCapitalize="none"
                  style={{ height: 38, borderWidth: 1, borderColor: WEB_EXTRA.borderStrong, borderRadius: 8, paddingHorizontal: 12, fontSize: 13.5, color: colors.ink, backgroundColor: colors.surface }} />
                {needle.length >= 2 && hits.length === 0 ? <Tx s={12.5} tone="ink3">No one found who isn’t already on the team.</Tx> : null}
                {hits.map((u) => (
                  <Pressable key={u.id} accessibilityRole="button" accessibilityLabel={`Invite ${u.name}`} onPress={() => setWho(u)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 }}>
                    <Avatar user={u} size={24} /><Tx s={13.5}>{u.name}</Tx><Meta>@{u.handle}</Meta>
                  </Pressable>
                ))}
              </View>
            )}
            <View style={{ gap: 6 }}>
              <Tx s={12.5} w={500}>Role</Tx>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {openRoles.map((r) => { const on = roleId === r.id; return (
                  <Pressable key={r.id} accessibilityRole="button" aria-pressed={on} onPress={() => setRoleId(r.id)} style={{ height: 30, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: on ? colors.ink : WEB_EXTRA.borderStrong, backgroundColor: on ? colors.ink : colors.surface, justifyContent: 'center' }}>
                    <Tx s={13} tone={on ? 'white' : 'ink'}>{r.title}</Tx>
                  </Pressable>); })}
              </View>
            </View>
            <TextInput value={msg} onChangeText={setMsg} maxLength={300} multiline placeholder="A note (optional): why them, what you'd work on together" placeholderTextColor={colors.faint} accessibilityLabel="Invitation note"
              style={{ minHeight: 60, borderWidth: 1, borderColor: WEB_EXTRA.borderStrong, borderRadius: 8, padding: 10, fontSize: 13.5, color: colors.ink, backgroundColor: colors.surface, textAlignVertical: 'top' }} />
            <View style={{ flexDirection: 'row' }}><Btn kind="primary" size="sm" disabled={invite.isPending} onPress={send}>{invite.isPending ? 'Sending…' : 'Send invitation'}</Btn></View>
            {err ? <Tx s={13} tone="red">{err}</Tx> : null}
            {sent ? <Tx s={13} tone="ink2">{sent}</Tx> : null}
          </>
        )}
        {pending.length ? (
          <View style={{ gap: 8, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 10 }}>
            <Tx s={12.5} w={500}>Waiting for an answer</Tx>
            {pending.map((i) => {
              const u = users.find((x) => x.id === i.inviteeId); const r = project.roles.find((x) => x.id === i.roleId);
              return (
                <View key={i.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Tx s={13} style={{ flex: 1 }}>{u?.name ?? 'Someone'} · {r?.title ?? 'a role'} · {daysLeft(i)}d left</Tx>
                  <Pressable accessibilityRole="button" accessibilityLabel={`Withdraw the invitation to ${u?.name ?? 'them'}`} onPress={() => cancel.mutate(i.id, { onError: (e) => setErr(friendlyMessage(e)) })}><Tx s={12.5} tone="ink3" style={{ textDecorationLine: 'underline' }}>Withdraw</Tx></Pressable>
                </View>
              );
            })}
          </View>
        ) : null}
      </Card>
    </View>
  );
}
