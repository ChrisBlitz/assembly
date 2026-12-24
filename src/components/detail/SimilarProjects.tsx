import { ExpandPress } from '@/components/ui/ExpandPress';
import { View } from 'react-native';
import { CoverArt } from '@/components/ui/CoverArt';
import { Text } from '@/components/ui/Text';
import { stageWord } from '@/lib/stageWords';
import type { Project } from '@/types';

/** A few other projects worth a look. */
export function SimilarProjects({ projects }: { projects: Project[] }) {
  if (!projects.length) return null;
  return (
    <View className="gap-3">
      <Text variant="section" className="text-[17px]">Similar projects</Text>
      {projects.map((p, i) => (
        <ExpandPress key={p.id} projectId={p.id} to={0.985} surface="similar" rank={i + 1}>
          <View className="flex-row items-center gap-3.5 rounded-[16px] border border-line bg-surface p-3">
            <CoverArt category={p.category} name={p.name} uri={p.coverUrl} size={52} radius={12} />
            <View className="flex-1">
              <Text variant="strong" className="text-[15px]" numberOfLines={1}>{p.name}</Text>
              <Text variant="caption" className="mt-0.5 text-[12.5px]" numberOfLines={1}>{p.category} · {stageWord(p.stage)} · {p.roles.filter((r) => !r.filled).length} open</Text>
            </View>
          </View>
        </ExpandPress>
      ))}
    </View>
  );
}
