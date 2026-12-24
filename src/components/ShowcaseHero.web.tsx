import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { Avatar } from '@/components/ui/Avatar';
import { Btn, Chip, Meta, Tx } from '@/components/web/ui';
import { openUrl } from '@/lib/links';
import type { ShowcaseMember } from '@/lib/showcase';
import { colors } from '@/theme';
import { WEB_EXTRA } from '@/theme/webTokens';
import type { Project, User } from '@/types';

const fmt = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

/** The design's "after shipping" record: status and date, the name and pitch in serif, links, then credits and verified work. */
export function ShowcaseHero({ project, members, users, onShare, onOpenProject }: { project: Project; members: ShowcaseMember[]; users: User[]; onShare: () => void; onOpenProject: () => void; footer?: ReactNode }): ReactNode {
  const name = (id?: string) => users.find((u) => u.id === id)?.name ?? 'a teammate';
  return (
    <View style={{ backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 12, overflow: 'hidden' }}>
      <View style={{ padding: 24, gap: 14 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Chip tone="shp" dot>Shipped</Chip>
          <Meta>Shipped {fmt(project.shippedAt!)}{project.sprintNumber ? ` · ${project.sprintNumber} sprint${project.sprintNumber === 1 ? '' : 's'}` : ''}</Meta>
        </View>
        <Tx s={40} serif>{project.name}</Tx>
        <Tx s={20} serif tone="ink2" lh={1.35}>{project.shippedNote || project.tagline}</Tx>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {project.demoUrl ? <Btn kind="primary" onPress={() => openUrl(project.demoUrl!)}>{`↗ Open ${project.demoUrl.replace(/^https?:\/\//, '').replace(/\/$/, '')}`}</Btn> : null}
          {project.githubUrl ? <Btn onPress={() => openUrl(project.githubUrl!)}>Code</Btn> : null}
          <Btn onPress={onShare}>↗ Share</Btn>
          <Btn kind="ghost" onPress={onOpenProject}>Project page</Btn>
        </View>
      </View>
      <View style={{ backgroundColor: WEB_EXTRA.sunken, paddingHorizontal: 24, paddingVertical: 14, flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.line }}>
        <Tx up>Credits and verified work</Tx><Tx s={13} tone="ink2">Visible on each profile</Tx>
      </View>
      {members.length === 0 ? <Tx s={13} tone="ink3" style={{ padding: 24 }}>The team list isn’t available yet.</Tx> : members.map((m, i) => {
        const u = users.find((x) => x.id === m.userId);
        const first = m.accomplishments[0];
        const by = [...new Set(m.accomplishments.map((a) => a.acknowledgedBy).filter(Boolean))].map(name);
        return (
          <Pressable key={m.userId} disabled={!u} accessibilityRole="link" onPress={() => u && router.push(`/u/${u.id}`)} style={{ flexDirection: 'row', gap: 14, padding: 18, paddingHorizontal: 24, borderTopWidth: i ? 1 : 0, borderTopColor: colors.line }}>
            {u ? <Avatar user={u} size={32} /> : <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: colors.raised }} />}
            <View style={{ flex: 1, gap: 2 }}>
              <Tx s={15}><Tx s={15} w={500}>{u?.name ?? 'Former teammate'}</Tx>  <Tx s={13} tone="ink2">{m.isOwner ? 'Founder' : m.role || 'Team member'}{m.isOwner && m.role ? `, ${m.role.toLowerCase()}` : ''}</Tx></Tx>
              <Tx s={14}>{first?.summary || (m.milestones.length ? `Delivered ${m.milestones.join(', ')}` : m.tasksDone ? `${m.tasksDone} task${m.tasksDone === 1 ? '' : 's'} done` : 'No acknowledged contribution recorded.')}</Tx>
              {by.length ? <Tx s={12} tone="ink2">✓ Acknowledged by {by.join(', ')}</Tx> : null}
            </View>
            {m.badge ? <Chip tone="shp">Verified</Chip> : null}
          </Pressable>
        );
      })}
    </View>
  );
}
