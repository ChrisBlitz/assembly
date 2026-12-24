import { router } from 'expo-router';
import { View } from 'react-native';
import { Avatar } from '@/components/ui/Avatar';
import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import { flag, localTime } from '@/lib/geo';
import type { Project, User } from '@/types';

/** Who's on the team, where they are, and what time it is for them. */
export function TeamList({ project, users, meId, vouch }: {
  project: Project; users: User[]; meId: string;
  /** Peer vouching: which people can be vouched for, and what happens on tap. */
  vouch?: { state: (userId: string) => 'eligible' | 'done' | null; onVouch: (userId: string) => void };
}) {
  const members = [...project.team].sort((a, b) => Number(b.userId === project.ownerId) - Number(a.userId === project.ownerId))
    .map((t) => ({ t, u: users.find((x) => x.id === t.userId) })).filter((m) => !!m.u) as { t: Project['team'][number]; u: User }[];
  const countries = [...new Set(members.map((m) => m.u.country).filter(Boolean))] as string[];

  return (
    <View className="gap-3">
      <View className="flex-row items-baseline justify-between">
        <Text variant="section" className="text-[17px]">Team</Text>
        {countries.length > 0 ? <Text variant="meta" className="text-[13px]">{countries.map(flag).join(' ')}  {countries.length} {countries.length === 1 ? 'country' : 'countries'}</Text> : null}
      </View>
      <View className="rounded-[16px] border border-line bg-surface">
        {members.map(({ t, u }, i) => (
          <View key={u.id} className={`flex-row items-center gap-3.5 p-3.5 ${i > 0 ? 'border-t border-line' : ''}`}>
            <PressableScale onPress={() => router.push(`/u/${u.id}`)} hitSlop={6} to={0.96} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 }}>
            <Avatar user={u} size={42} />
            <View className="flex-1">
              <Text variant="strong" className="text-[15px]" numberOfLines={1}>{u.name}{u.id === meId ? ' (you)' : ''}</Text>
              <Text variant="caption" className="mt-0.5 text-[12.5px]" numberOfLines={1}>
                {u.id === project.ownerId ? 'Founder' : t.role}{u.country ? ` · ${flag(u.country)} ${u.country}` : ''}{u.timezone ? ` · ${localTime(u.timezone)}` : ''}
              </Text>
            </View>
            </PressableScale>
            {vouch?.state(u.id) === 'eligible' ? (
              <PressableScale onPress={() => vouch.onVouch(u.id)} hitSlop={6} to={0.94}><View className="rounded-full border border-live/40 px-3 py-1.5"><Text variant="meta" className="text-[12.5px] font-semibold text-live">Vouch</Text></View></PressableScale>
            ) : vouch?.state(u.id) === 'done' ? <Text variant="meta" className="text-[12px] text-live">Vouched ✓</Text> : null}
            {u.id !== project.ownerId && Date.now() - new Date(t.joinedAt).getTime() < 3 * 86_400_000 ? (
              <View className="rounded-full bg-live/15 px-2.5 py-1"><Text variant="meta" className="text-[12px] font-semibold text-live">New</Text></View>
            ) : null}
          </View>
        ))}
      </View>
    </View>
  );
}
