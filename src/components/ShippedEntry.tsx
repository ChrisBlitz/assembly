import { router } from 'expo-router';
import { ChevronRight, Rocket } from 'lucide-react-native';
import { View } from 'react-native';
import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import { colors } from '@/theme';
import type { Project } from '@/types';

/** One quiet row on the feed that opens the shipped-projects showcase. Hidden until something has shipped. */
export function ShippedEntry({ projects }: { projects: Project[] }) {
  const shipped = projects.filter((p) => p.shippedAt).length;
  if (!shipped) return null;
  return (
    <PressableScale onPress={() => router.push('/shipped')} to={0.985}>
      <View className="flex-row items-center gap-3 rounded-[16px] border border-line bg-surface px-4 py-3.5">
        <Rocket size={18} color={colors.live} />
        <Text variant="strong" className="flex-1 text-[14.5px]">Demo Day · {shipped} shipped {shipped === 1 ? 'project' : 'projects'}</Text>
        <ChevronRight size={18} color={colors.faint} />
      </View>
    </PressableScale>
  );
}
