import { ExternalLink, GitBranch, Star } from 'lucide-react-native';
import { View } from 'react-native';
import { PressableScale } from '@/components/ui/PressableScale';
import { Skeleton } from '@/components/ui/Skeleton';
import { Text } from '@/components/ui/Text';
import { githubUsername, useGithub } from '@/lib/github';
import { colors } from '@/theme';
import { openUrl } from '@/lib/links';

/** A linked GitHub, shown as work: recent activity and the repos worth looking at. Public data only. */
export function GithubWork({ handle, featured }: { handle?: string | null; featured?: string[] }) {
  const user = githubUsername(handle);
  const gh = useGithub(handle);
  if (!user) return null;
  const open = (url: string) => openUrl(url);
  // The person's own picks when they've made some; otherwise their most-starred repos.
  const chosen = featured?.length ? featured.map((n) => gh.data?.all.find((r) => r.name === n)).filter(Boolean) as NonNullable<typeof gh.data>['top'] : gh.data?.top;

  return (
    <View className="rounded-[16px] border border-line bg-surface">
      <PressableScale onPress={() => open(`https://github.com/${user}`)} to={0.99}>
        <View className="flex-row items-center gap-3 p-4">
          <View className="h-10 w-10 items-center justify-center rounded-xl bg-raised"><GitBranch size={20} color={colors.mute} /></View>
          <View className="flex-1">
            <Text variant="strong" className="text-[15px]">@{user}</Text>
            <Text variant="caption" className="mt-0.5 text-[12.5px]">
              {gh.data ? `${gh.data.repos} repos${gh.data.commits30 !== undefined ? ` · ${gh.data.commits30} commit${gh.data.commits30 === 1 ? '' : 's'} in 30 days` : ''}` : gh.isLoading ? 'Loading…' : 'Public profile'}
            </Text>
          </View>
          <ExternalLink size={16} color={colors.faint} />
        </View>
      </PressableScale>

      {gh.isLoading ? <View className="gap-2 px-4 pb-4"><Skeleton height={40} radius={12} /><Skeleton height={40} radius={12} /></View> : null}

      {chosen?.map((r) => (
        <PressableScale key={r.name} onPress={() => open(r.url)} to={0.985}>
          <View className="flex-row items-center gap-3 border-t border-line px-4 py-3">
            <View className="flex-1">
              <Text variant="strong" className="text-[14px]" numberOfLines={1}>{r.name}</Text>
              <Text variant="caption" className="mt-0.5 text-[12px]" numberOfLines={1}>{[r.language, r.description].filter(Boolean).join(' · ')}</Text>
            </View>
            {r.stars > 0 ? <View className="flex-row items-center gap-1"><Star size={12} color={colors.idea} /><Text variant="caption" className="text-[12px]">{r.stars}</Text></View> : null}
          </View>
        </PressableScale>
      ))}
    </View>
  );
}
