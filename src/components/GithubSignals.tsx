import { GitCommit } from 'lucide-react-native';
import { View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { useGithub } from '@/lib/github';
import { colors } from '@/theme';

/** Recent public GitHub activity. Honest about what it is: a signal from a self-reported link, not proof of identity. */
export function GithubSignals({ handle }: { handle?: string | null }) {
  const gh = useGithub(handle);
  if (!gh.data || gh.data.commits30 === undefined) return null;
  const { commits30, activeRepos30 } = gh.data;
  return (
    <View className="mt-3 rounded-2xl bg-bg/60 px-4 py-3">
      <View className="flex-row items-center gap-2.5">
        <GitCommit size={16} color={commits30 ? colors.live : colors.faint} />
        <Text variant="strong" className="flex-1 text-[14px]">
          {commits30 ? `${commits30} commit${commits30 === 1 ? '' : 's'} in 30 days · ${activeRepos30} repo${activeRepos30 === 1 ? '' : 's'}` : 'No public commits in the last 30 days'}
        </Text>
      </View>
      <Text variant="caption" className="mt-1.5">Public GitHub activity. The link is self-reported — ownership isn’t verified yet.</Text>
    </View>
  );
}
