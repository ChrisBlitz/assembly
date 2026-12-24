import { router } from 'expo-router';
import { Check } from 'lucide-react-native';
import { View } from 'react-native';
import { Avatar } from '@/components/ui/Avatar';
import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import { rosterLine } from '@/lib/ship';
import { useStore } from '@/lib/store';
import { creditFor, useTrust } from '@/lib/trust';
import { colors } from '@/theme';
import type { Project } from '@/types';

/**
 * For a shipped project: what the team achieved and who did what. Contribution lines come from recorded activity
 * and the person's own words — and say which is which. No likes, followers or rankings anywhere.
 */
export function ShippedCaseStudy({ project }: { project: Project }) {
  const users = useStore((s) => s.users);
  const { contributions, confirmations } = useTrust();
  const done = project.milestones.filter((m) => m.done);
  const built = (uid: string) => done.filter((m) => m.assigneeId === uid).map((m) => m.title);
  const builders = project.team
    .map((t) => {
      const user = users.find((u) => u.id === t.userId);
      const c = contributions.find((x) => x.projectId === project.id && x.userId === t.userId);
      return user ? { user, role: t.userId === project.ownerId ? 'Founder' : t.role, c, credit: c ? creditFor(c, confirmations, project.ownerId) : null } : null;
    })
    .filter(Boolean) as { user: NonNullable<ReturnType<typeof users.find>>; role: string; c?: (typeof contributions)[number]; credit: ReturnType<typeof creditFor> | null }[];

  if (!done.length && !builders.length) return null;
  return (
    <View className="gap-4 rounded-[16px] border border-live/25 bg-surface p-4">
      <Text variant="section" className="text-[17px]">How it was built</Text>

      {done.length > 0 ? (
        <View className="gap-2">
          <Text variant="caption" className="text-[12px] uppercase tracking-wide">Milestones reached</Text>
          {done.map((m) => (
            <View key={m.id} className="flex-row items-center gap-2.5"><Check size={14} color={colors.live} strokeWidth={3} /><Text variant="soft" className="flex-1 text-[14px]">{m.title}</Text></View>
          ))}
        </View>
      ) : null}

      <View className="gap-1">
        <Text variant="caption" className="text-[12px] uppercase tracking-wide">Built by</Text>
        {builders.map(({ user, role, c, credit }) => { const line = rosterLine({ summary: c?.summary, built: built(user.id), role }); return (
          <PressableScale key={user.id} onPress={() => router.push(`/u/${user.id}`)} to={0.99} haptic={false}>
            <View className="flex-row items-start gap-3 py-2">
              <Avatar user={user} size={34} />
              <View className="flex-1">
                <Text variant="strong" className="text-[14.5px]" numberOfLines={1}>@{user.handle}<Text variant="caption" className="text-[12.5px]">  {role}</Text></Text>
                <Text variant="soft" className="mt-0.5 text-[13.5px] leading-[19px]" numberOfLines={3}>{line.source === 'own' ? `“${line.text}”` : line.text}</Text>
                <Text variant="caption" className="mt-0.5 text-[12px]">
                  {credit?.counts ? `${credit.label} · ${[c!.updatesCount ? `${c!.updatesCount} update${c!.updatesCount === 1 ? '' : 's'}` : '', c!.checkinsCount ? `${c!.checkinsCount} check-in${c!.checkinsCount === 1 ? '' : 's'}` : '', c!.tasksDone ? `${c!.tasksDone} task${c!.tasksDone === 1 ? '' : 's'} finished` : ''].filter(Boolean).join(' · ') || credit.hint}` : 'On the team'}
                  {line.source === 'own' ? ' · in their words' : line.source === 'checklist' ? ' · from the checklist' : ''}
                </Text>
              </View>
            </View>
          </PressableScale>
        ); })}
      </View>
    </View>
  );
}
