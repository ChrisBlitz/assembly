import { GitBranch, GitCommit, GitMerge } from 'lucide-react-native';
import { View } from 'react-native';
import { PressableScale } from '@/components/ui/PressableScale';
import { Skeleton } from '@/components/ui/Skeleton';
import { Text } from '@/components/ui/Text';
import { timeAgo } from '@/lib/format';
import { GithubLimitError, RepoNotFoundError, lastPushLabel, parseRepo, useRepoActivity } from '@/lib/githubRepo';
import { openUrl } from '@/lib/links';
import { colors } from '@/theme';

/**
 * The linked repository's public activity: what it is, how recently it changed, and the latest commits and merged PRs.
 * Labelled for what it is — repository activity, not a statement about any one person's contribution.
 */
export function GithubRepoPanel({ url }: { url?: string | null }) {
  const repo = parseRepo(url);
  const q = useRepoActivity(url);
  if (!repo) return null;
  const d = q.data;

  return (
    <View className="rounded-[16px] border border-line bg-surface">
      <PressableScale onPress={() => openUrl(d?.url ?? `https://github.com/${repo}`)} to={0.99}>
        <View className="flex-row items-center gap-3 p-4">
          <View className="h-10 w-10 items-center justify-center rounded-xl bg-raised"><GitBranch size={20} color={colors.mute} /></View>
          <View className="flex-1">
            <Text variant="strong" className="text-[15px]" numberOfLines={1}>{repo}</Text>
            <Text variant="caption" className="mt-0.5 text-[12.5px]" numberOfLines={1}>
              {d ? [d.language, d.pushedAt ? `updated ${lastPushLabel(d.pushedAt)}` : 'no commits yet', d.archived ? 'archived' : null].filter(Boolean).join(' · ') : q.isLoading ? 'Loading…' : 'Repository'}
            </Text>
          </View>
        </View>
      </PressableScale>

      {q.isLoading ? <View className="gap-2 px-4 pb-4"><Skeleton height={34} radius={10} /><Skeleton height={34} radius={10} /></View> : null}

      {q.isError ? (
        <View className="border-t border-line px-4 py-3.5">
          <Text variant="meta" className="text-[13px] leading-[19px]">
            {q.error instanceof RepoNotFoundError ? 'This repository isn’t public, or the link is wrong.'
              : q.error instanceof GithubLimitError ? 'GitHub is limiting requests right now. Activity will load again shortly.'
              : 'Couldn’t load activity from GitHub.'}
          </Text>
        </View>
      ) : null}

      {d?.description ? <Text variant="soft" className="border-t border-line px-4 py-3 text-[13.5px] leading-[19px]">{d.description}</Text> : null}

      {d && d.commits.length > 0 ? (
        <View className="border-t border-line px-4 py-3">
          <Text variant="caption" className="mb-1.5 text-[12px] uppercase tracking-wide">Latest commits</Text>
          {d.commits.slice(0, 3).map((c) => (
            <PressableScale key={c.sha} onPress={() => openUrl(c.url)} to={0.99} haptic={false}>
              <View className="flex-row items-center gap-2.5 py-1.5">
                <GitCommit size={14} color={colors.faint} />
                <Text variant="soft" className="flex-1 text-[13.5px]" numberOfLines={1}>{c.message || 'Commit'}</Text>
                <Text variant="caption" className="text-[12px]">{c.at ? timeAgo(c.at) : ''}</Text>
              </View>
            </PressableScale>
          ))}
        </View>
      ) : null}

      {d && d.merged.length > 0 ? (
        <View className="border-t border-line px-4 py-3">
          <Text variant="caption" className="mb-1.5 text-[12px] uppercase tracking-wide">Merged pull requests</Text>
          {d.merged.slice(0, 3).map((p) => (
            <PressableScale key={p.number} onPress={() => openUrl(p.url)} to={0.99} haptic={false}>
              <View className="flex-row items-center gap-2.5 py-1.5">
                <GitMerge size={14} color={colors.ink} />
                <Text variant="soft" className="flex-1 text-[13.5px]" numberOfLines={1}>{p.title}</Text>
                <Text variant="caption" className="text-[12px]">{timeAgo(p.mergedAt)}</Text>
              </View>
            </PressableScale>
          ))}
        </View>
      ) : null}

      {d ? (
        <Text variant="caption" className="border-t border-line px-4 py-3 text-[12px] leading-[16px]">
          Public repository activity from GitHub{d.stale ? ' (last saved copy)' : ''}. It shows what happened in the repo, not who on the team did the work — verified contributions are tracked separately.
        </Text>
      ) : null}
    </View>
  );
}
