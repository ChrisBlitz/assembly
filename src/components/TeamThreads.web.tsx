import { router } from 'expo-router';
import { Pressable, ScrollView, View } from 'react-native';
import { DiscussionFeed } from '@/components/discussion/DiscussionFeed';
import { Avatar } from '@/components/ui/Avatar';
import { Bar, Chip, Tx, Up } from '@/components/web/ui';
import { useOnline } from '@/lib/presence';
import { sprintClock } from '@/lib/sprint';
import { useStore } from '@/lib/store';
import { colors } from '@/theme';
import type { Project } from '@/types';

import { pick } from '@/theme/scheme';
const mineOf = (projects: Project[], meId: string) => projects.filter((p) => !p.shippedAt && (p.ownerId === meId || p.team.some((t) => t.userId === meId)));
const tile = (name: string, size: number) => (
  <View style={{ width: size, height: size, borderRadius: size * 0.22, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' }}><Tx s={size * 0.42} w={600} tone="white" lh={1}>{name.slice(0, 1).toUpperCase()}</Tx></View>
);

/** One row per team you are on: the team discussion lives here next to your direct messages. */
export function TeamThreadList({ meId, selectedId, onOpen, query }: { meId: string; selectedId?: string; onOpen: (projectId: string) => void; query?: string }) {
  const projects = useStore((s) => s.projects);
  const needle = (query ?? '').trim().toLowerCase();
  const teams = mineOf(projects, meId).filter((p) => !needle || p.name.toLowerCase().includes(needle));
  if (!teams.length) return null;
  return (
    <View style={{ gap: 8 }}>
      <Up style={{ paddingHorizontal: 4 }}>Team threads</Up>
      <View style={{ backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 12, overflow: 'hidden' }}>
        {teams.map((p, i) => (
          <Pressable key={p.id} accessibilityRole="button" accessibilityLabel={`${p.name} team thread`} onPress={() => onOpen(p.id)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderTopWidth: i ? 1 : 0, borderTopColor: colors.line, borderLeftWidth: 2, borderLeftColor: selectedId === p.id ? colors.ink : 'transparent', backgroundColor: selectedId === p.id ? colors.bg : colors.surface }}>
            {tile(p.name, 36)}
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Tx s={14} w={600} numberOfLines={1}>{p.name}</Tx><Chip tone="flat">Team</Chip></View>
              <Tx s={13} tone="ink2" numberOfLines={1}>Team discussion · {new Set([p.ownerId, ...p.team.map((t) => t.userId)]).size} members</Tx>
            </View>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/** The thread itself (the same team discussion as the workspace) with the "About this thread" panel on the right. */
export function TeamThreadView({ projectId }: { projectId: string }) {
  const me = useStore((s) => s.me);
  const users = useStore((s) => s.users);
  const project = useStore((s) => s.projects.find((p) => p.id === projectId));
  const online = useOnline();
  if (!project) return null;
  const memberIds = [...new Set([project.ownerId, ...project.team.map((t) => t.userId)])];
  const members = memberIds.map((id) => users.find((u) => u.id === id)).filter((u): u is NonNullable<typeof u> => !!u);
  const here = members.filter((m) => m.id === me.id || online.has(m.id)).length;
  const clock = sprintClock(project);
  return (
    <View style={{ flex: 1, flexDirection: 'row', minHeight: 0 }}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, paddingHorizontal: 20, borderBottomWidth: 1, borderBottomColor: colors.line }}>
          {tile(project.name, 32)}
          <View style={{ gap: 1 }}><Tx s={15} w={600}>{project.name} · Team</Tx><Tx s={12.5} tone="ink2">{here} online · {members.length} members</Tx></View>
        </View>
        <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
          <DiscussionFeed projectId={project.id} members={members} meId={me.id} ownerId={project.ownerId} />
        </ScrollView>
      </View>
      <View style={{ width: 300, borderLeftWidth: 1, borderLeftColor: colors.line, padding: 20, gap: 18 }}>
        <Up>About this thread</Up>
        <View style={{ backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 12, padding: 16, gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Tx s={15} w={600}>{project.name}</Tx>
            <Chip tone={project.stage === 'idea' ? 'idea' : 'bld'} dot>{project.stage === 'idea' ? 'Idea' : 'Building'}</Chip>
          </View>
          {clock ? <><Tx s={13} tone="ink2">Sprint {project.sprintNumber ?? 1} · day {clock.day} of {clock.total}</Tx><Bar pct={(clock.day / clock.total) * 100} /></> : <Tx s={13} tone="ink2">Sprint not started</Tx>}
          <Pressable accessibilityRole="link" onPress={() => router.push(`/workspace/${project.id}`)}><Tx s={13} w={500}>Open workspace  ›</Tx></Pressable>
        </View>
        <View style={{ gap: 10 }}>
          <Up>Members</Up>
          {members.map((u) => (
            <Pressable key={u.id} accessibilityRole="link" onPress={() => router.push(`/u/${u.id}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Avatar user={u} size={22} />
              <Tx s={13.5} style={{ flex: 1 }}>{u.id === me.id ? 'You' : u.name}</Tx>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: u.id === me.id || online.has(u.id) ? pick('#2E9E5B', '#5FBF87') : pick('#9B968A', '#8A8578') }} />
            </Pressable>
          ))}
        </View>
      </View>
    </View>
  );
}
