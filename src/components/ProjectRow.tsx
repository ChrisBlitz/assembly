import { router } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import { View } from 'react-native';
import { PressableScale } from '@/components/ui/PressableScale';
import { stageColor, stageLabel } from '@/components/ui/StageBadge';
import { Text } from '@/components/ui/Text';
import { colors } from '@/theme';
import type { Project } from '@/types';

/** Compact project line: stage-colored rail, name, and the user's role on it. */
export function ProjectRow({ project, role }: { project: Project; role: string }) {
  const c = stageColor[project.stage];
  return (
    <PressableScale onPress={() => router.push(`/project/${project.id}`)} to={0.985}>
      <View className="flex-row items-center gap-4 rounded-[16px] border border-line bg-surface p-4">
        <View style={{ backgroundColor: c }} className="h-11 w-1 rounded-full" />
        <View className="flex-1">
          <Text variant="heading" className="text-[17px]" numberOfLines={1}>{project.name}</Text>
          <Text variant="meta" className="mt-0.5" numberOfLines={1}>{role} · <Text variant="meta" style={{ color: c }}>{stageLabel(project.stage)}</Text></Text>
        </View>
        <ChevronRight size={18} color={colors.faint} />
      </View>
    </PressableScale>
  );
}
