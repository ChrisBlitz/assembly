import { router } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import { View } from 'react-native';
import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import { profileStrength } from '@/lib/profileStrength';
import { colors } from '@/theme';
import type { User } from '@/types';

/** Percent + bar + the next best things to add. Tapping opens Edit profile. */
export function ProfileStrengthBar({ score, color }: { score: number; color: string }) {
  return (
    <View className="h-2 overflow-hidden rounded-full bg-line">
      <View style={{ width: `${Math.max(4, score)}%`, backgroundColor: color }} className="h-2 rounded-full" />
    </View>
  );
}

export function ProfileStrengthCard({ user, compact }: { user: User; compact?: boolean }) {
  const s = profileStrength(user);
  if (s.score >= 100) return null;
  const todo = s.todo.slice(0, compact ? 2 : 3);

  return (
    <PressableScale onPress={() => router.push('/edit-profile')} to={0.985}>
      <View className="rounded-[16px] border border-line bg-surface p-5">
        <View className="flex-row items-end justify-between">
          <View>
            <Text variant="label">Profile strength</Text>
            <Text variant="strong" className="mt-1.5" style={{ color: s.color }}>{s.level}</Text>
          </View>
          <Text variant="display" className="text-[34px] leading-[38px]">{s.score}<Text variant="soft" className="text-[18px]">%</Text></Text>
        </View>
        <View className="mt-3"><ProfileStrengthBar score={s.score} color={s.color} /></View>

        <View className="mt-4 gap-2.5">
          {todo.map((t) => (
            <View key={t.key} className="flex-row items-center gap-3">
              <View className="h-5 w-5 rounded-full border border-line" />
              <Text variant="strong" className="flex-1 text-[14px]">{t.label}</Text>
              <View className="rounded-full bg-ink/5 px-2 py-0.5"><Text variant="meta" className="text-[12px] font-semibold text-ink">+{t.points - t.earned}</Text></View>
            </View>
          ))}
        </View>

        <View className="mt-4 flex-row items-center justify-between border-t border-line pt-3.5">
          <Text variant="meta" className="flex-1 pr-3">{s.ready ? 'Complete profiles stand out to owners.' : 'Owners read your profile before replying — finish it to get noticed.'}</Text>
          <ChevronRight size={18} color={colors.faint} />
        </View>
      </View>
    </PressableScale>
  );
}
