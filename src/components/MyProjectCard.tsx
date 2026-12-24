import { ExpandPress } from '@/components/ui/ExpandPress';
import { MessageCircle } from 'lucide-react-native';
import { View } from 'react-native';
import { AvatarStack } from '@/components/ui/Avatar';
import { CoverArt } from '@/components/ui/CoverArt';
import { Text } from '@/components/ui/Text';
import { momentum } from '@/lib/momentum';
import { useStore } from '@/lib/store';
import { colors } from '@/theme';
import type { Project } from '@/types';

/** A project you're on: cover, your role, milestone progress, and a shortcut into its hub. */
export function MyProjectCard({ project, role, width }: { project: Project; role: string; width?: number }) {
  const users = useStore((s) => s.users);
  const m = momentum(project);
  const team = project.team.map((t) => users.find((u) => u.id === t.userId)).filter(Boolean) as typeof users;
  const pct = m.totalMilestones ? m.shipped / m.totalMilestones : 0;

  return (
    <ExpandPress projectId={project.id} to={0.97}>
      <View style={width ? { width } : undefined} className="rounded-[16px] border border-line bg-surface p-3">
        <View>
          <CoverArt category={project.category} name={project.name} height={92} radius={14} />
          <View className="absolute bottom-2 right-2"><AvatarStack users={team} size={22} max={3} /></View>
        </View>
        <Text variant="heading" className="mt-3 text-[16px]" numberOfLines={1}>{project.name}</Text>
        <Text variant="meta" className="mt-0.5 text-[12.5px]" numberOfLines={1}>{role}</Text>
        <View className="mt-3 h-1.5 overflow-hidden rounded-full bg-line">
          <View style={{ width: `${Math.max(pct * 100, m.totalMilestones ? 6 : 0)}%` }} className="h-1.5 rounded-full bg-ink" />
        </View>
        <View className="mt-2.5 flex-row items-center justify-between">
          <View className="flex-row items-center gap-1.5">
            <MessageCircle size={14} color={colors.faint} />
            <Text variant="caption" className="text-[12px]">{m.totalMilestones ? `${m.shipped}/${m.totalMilestones} milestones` : 'No milestones yet'}</Text>
          </View>
          <View className="rounded-full border border-line px-3 py-1"><Text variant="caption" className="text-[12px] font-semibold text-ink">Open →</Text></View>
        </View>
      </View>
    </ExpandPress>
  );
}
