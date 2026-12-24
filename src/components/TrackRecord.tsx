import { Rocket, ShieldCheck } from 'lucide-react-native';
import { useMemo } from 'react';
import { View } from 'react-native';
import { Avatar } from '@/components/ui/Avatar';
import { Text } from '@/components/ui/Text';
import { updateStreak } from '@/lib/discovery';
import { useStore } from '@/lib/store';
import { creditFor, useTrust } from '@/lib/trust';
import { colors } from '@/theme';

/**
 * Proof of work: numbers recorded automatically from real activity, never typed in by the user.
 * Shipped projects, vouches from teammates, updates posted, and a weekly streak.
 */
export function TrackRecord({ userId }: { userId: string }) {
  const projects = useStore((s) => s.projects);
  const users = useStore((s) => s.users);
  const { contributions, vouches, confirmations } = useTrust();

  const mine = contributions.filter((c) => c.userId === userId);
  // Only shipped work with recorded evidence counts. Being listed on a team that shipped is not enough.
  const shipped = mine.filter((c) => c.shipped && creditFor(c, confirmations, projects.find((p) => p.id === c.projectId)?.ownerId).counts);
  const myVouches = vouches.filter((v) => v.voucheeId === userId);
  const dates = useMemo(() => projects.flatMap((p) => p.updates.filter((u) => u.authorId === userId).map((u) => u.createdAt)), [projects, userId]);
  const streak = updateStreak(dates);

  if (!mine.length && !myVouches.length && !dates.length) {
    return (
      <View className="rounded-[16px] border border-dashed border-line p-5">
        <Text variant="strong">Your track record starts here</Text>
        <Text variant="meta" className="mt-0.5">Join a project, post updates and ship. It’s recorded automatically — nobody can edit it.</Text>
      </View>
    );
  }

  return (
    <View className="gap-3">
      <View className="flex-row rounded-[16px] border border-line bg-surface">
        {[
          { v: shipped.length, l: 'Shipped' },
          { v: myVouches.length, l: 'Vouches' },
          { v: dates.length, l: 'Updates' },
          { v: streak, l: streak === 1 ? 'Week streak' : 'Week streak' },
        ].map((s, i) => (
          <View key={s.l} className={`flex-1 items-center py-3.5 ${i > 0 ? 'border-l border-line' : ''}`}>
            <Text variant="display" className="text-[22px] leading-[26px]">{s.v}</Text>
            <Text variant="caption" className="mt-0.5 text-[12px]">{s.l}</Text>
          </View>
        ))}
      </View>

      <Text variant="caption" className="px-1 text-[12px]">Recorded from real activity. Shipped counts only work with recorded contributions.</Text>

      {shipped.length > 0 && (
        <View className="gap-2">
          {shipped.slice(0, 3).map((c) => (
            <View key={c.id} className="flex-row items-center gap-3 rounded-[14px] border border-line bg-surface px-4 py-3">
              <Rocket size={16} color={colors.live} />
              <View className="flex-1"><Text variant="strong" className="text-[14.5px]" numberOfLines={1}>{c.projectName}</Text><Text variant="caption" className="mt-0.5">{c.roleTitle}</Text></View>
              <Text variant="caption" className="font-semibold text-live">Shipped</Text>
            </View>
          ))}
        </View>
      )}

      {myVouches.slice(0, 2).map((v) => {
        const from = users.find((u) => u.id === v.voucherId);
        return (
          <View key={v.id} className="rounded-[14px] border border-line bg-surface p-4">
            <View className="flex-row items-center gap-3">
              {from ? <Avatar user={from} size={30} /> : null}
              <View className="flex-1"><Text variant="strong" className="text-[13.5px]" numberOfLines={1}>{from?.name ?? 'A teammate'}</Text><Text variant="caption" numberOfLines={1}>vouched on {v.projectName}</Text></View>
              <ShieldCheck size={16} color={colors.live} />
            </View>
            {v.comment ? <Text variant="soft" className="mt-2.5 text-[14px] leading-[20px]">“{v.comment}”</Text> : v.skills.length ? <Text variant="meta" className="mt-2.5">For {v.skills.join(', ')}</Text> : null}
          </View>
        );
      })}
    </View>
  );
}
