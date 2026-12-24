import { router } from 'expo-router';
import { View } from 'react-native';
import { Avatar } from '@/components/ui/Avatar';
import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import type { Suggested } from '@/lib/discovery';
import { flag } from '@/lib/geo';

/** For owners: people whose skills fit an open role, with a one-tap way to say hello. */
export function SuggestedTeammates({ items }: { items: Suggested[] }) {
  if (!items.length) return null;
  return (
    <View className="gap-3">
      <Text variant="section" className="text-[17px]">Suggested teammates</Text>
      <View className="rounded-[16px] border border-line bg-surface">
        {items.map(({ user: u, matched, role }, i) => (
          <View key={u.id} className={`flex-row items-center gap-3.5 p-3.5 ${i > 0 ? 'border-t border-line' : ''}`}>
            <Avatar user={u} size={42} />
            <View className="flex-1">
              <Text variant="strong" className="text-[15px]" numberOfLines={1}>{u.name}{u.country ? `  ${flag(u.country)}` : ''}</Text>
              <Text variant="caption" className="mt-0.5 text-[12.5px]" numberOfLines={2}>Knows {matched.slice(0, 3).join(', ')}{role ? ` · fits ${role.title}` : ''}</Text>
            </View>
            <PressableScale onPress={() => router.push(`/u/${u.id}`)} hitSlop={8} to={0.94} accessibilityLabel={`View ${u.name}’s profile`}>
              <View className="rounded-lg border border-line px-3.5 py-1.5"><Text variant="strong" className="text-[13px]">View</Text></View>
            </PressableScale>
          </View>
        ))}
      </View>
    </View>
  );
}
