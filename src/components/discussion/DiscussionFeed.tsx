import { View } from 'react-native';
import { CommentThread } from '@/components/discussion/CommentThread';
import { Composer } from '@/components/discussion/Composer';
import { InlineBanner } from '@/components/ui/InlineBanner';
import { Skeleton } from '@/components/ui/Skeleton';
import { Text } from '@/components/ui/Text';
import { deletePost, discussionKey, useDiscussion, useInvalidateDiscussion } from '@/lib/discussion';
import { useOnline } from '@/lib/presence';
import { friendlyMessage } from '@/lib/errors';
import type { User } from '@/types';

/**
 * The team's project discussion: decisions, questions and quick notes, kept with the project instead of scattered across chats.
 * Members only. Newest at the bottom, right above the box you write in. Discord or Slack stay optional, from the Launchpad.
 */
export function DiscussionFeed({ projectId, members, meId, ownerId }: { projectId: string; members: User[]; meId: string; ownerId: string }) {
  const q = useDiscussion(projectId, true, meId);
  const online = useOnline();
  const here = members.filter((m) => m.id !== meId && online.has(m.id));
  const invalidate = useInvalidateDiscussion();
  const items = [...(q.data ?? [])].reverse();
  const refresh = () => invalidate([discussionKey(projectId)]);
  return (
    <View className="gap-4">
      <View className="flex-row items-center justify-between gap-3 px-1">
        <Text variant="caption" className="flex-1 text-[12.5px]">For the team only. Type @ to mention someone; they’ll get a notification.</Text>
        <View accessibilityLabel={q.live === 'live' ? `Live. ${here.length} teammate${here.length === 1 ? '' : 's'} online` : 'Reconnecting'} className="flex-row items-center gap-1.5">
          <View className={`h-2 w-2 rounded-full ${q.live === 'live' ? 'bg-live' : 'bg-faint'}`} />
          <Text variant="caption" className="text-[12px]">{q.live === 'live' ? (here.length ? `${here.length} online` : 'Live') : 'Reconnecting…'}</Text>
        </View>
      </View>
      {q.error ? <InlineBanner message={friendlyMessage(q.error)} actionLabel="Retry" onAction={() => q.refetch()} /> : null}
      {q.isLoading ? <View className="gap-3">{[0, 1, 2].map((i) => <Skeleton key={i} height={44} radius={10} />)}</View>
        : items.length === 0 && !q.error ? (
          <View className="items-center gap-1 rounded-[14px] border border-dashed border-line px-6 py-8">
            <Text variant="strong" className="text-[15px] font-semibold">Start the conversation</Text>
            <Text variant="caption" className="text-center text-[13px]">Share a decision, ask a question or say what you’re picking up next.</Text>
          </View>
        ) : (
          <View className="rounded-[14px] border border-line bg-surface p-3.5">
            <CommentThread items={items.map((p) => ({ ...p }))} users={members} meId={meId} ownerId={ownerId} onDelete={async (id) => { await deletePost(id); await refresh(); }} onRetry={(id) => { const p = q.data?.find((x) => x.id === id); if (p) q.retry(p).catch(() => {}); }} />
          </View>
        )}
      <Composer members={members} meId={meId} label="Message the team" placeholder="Write to the team…" onSend={(b) => q.send(b)} />
    </View>
  );
}
