import { Check, Info, Minus } from 'lucide-react-native';
import { useMemo } from 'react';
import { View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { teamFit, type FitTone } from '@/lib/compatibility';
import { useStore } from '@/lib/store';
import { colors } from '@/theme';
import type { Project, Role, User } from '@/types';

const ICON: Record<FitTone, { Icon: typeof Check; color: string }> = {
  good: { Icon: Check, color: colors.live },
  neutral: { Icon: Minus, color: colors.faint },
  note: { Icon: Info, color: colors.idea },
};

/**
 * "How would this work as a team?" — plain observations from profile details, with no score.
 * `self` = a person looking at a project ("How you'd fit"); otherwise an owner looking at an applicant.
 */
export function TeamFit({ person, project, role, self }: { person: User; project: Project; role?: Role; self: boolean }) {
  const users = useStore((s) => s.users);
  const fit = useMemo(() => {
    const team = project.team.map((t) => users.find((u) => u.id === t.userId)).filter(Boolean) as User[];
    return teamFit(person, project, { team, role, self });
  }, [person, project, role, self, users]);
  if (!fit.points.length) return null;

  return (
    <View className="rounded-[16px] border border-line bg-surface p-4">
      <Text variant="strong" className="text-[15px]">{self ? 'How you’d fit' : 'How they’d fit your team'}</Text>
      <Text variant="caption" className="mt-0.5 text-[12.5px]">{fit.headline}</Text>
      <View className="mt-3 gap-2.5">
        {fit.points.map((p) => {
          const { Icon, color } = ICON[p.tone];
          return (
            <View key={p.key} className="flex-row items-start gap-2.5">
              <View className="mt-[3px]"><Icon size={14} color={color} strokeWidth={p.tone === 'good' ? 3 : 2} /></View>
              <Text variant="soft" className="flex-1 text-[13.5px] leading-[19px]">{p.text}</Text>
            </View>
          );
        })}
      </View>
      <Text variant="caption" className="mt-3 text-[12px] leading-[16px]">Based on profile details only. A quick conversation tells you more.</Text>
    </View>
  );
}
