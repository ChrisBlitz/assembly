import { View } from 'react-native';
import { Alert } from '@/lib/alert';
import { Avatar } from '@/components/ui/Avatar';
import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import { MessageText } from '@/components/discussion/Composer';
import { friendlyMessage } from '@/lib/errors';
import { shortAgo } from '@/lib/format';
import type { User } from '@/types';

export interface ThreadItem { id: string; authorId?: string; body: string; createdAt: string; system?: boolean; status?: 'sending' | 'failed' }

/**
 * A list of messages, oldest at the top. Long-press your own (or any, as the founder) to delete it.
 * Used for the discussion feed, task comments and replies to updates.
 */
export function CommentThread({ items, users, meId, ownerId, onDelete, onRetry, compact }: {
  items: ThreadItem[]; users: User[]; meId: string; ownerId: string; onDelete: (id: string) => Promise<void>; onRetry?: (id: string) => void; compact?: boolean;
}) {
  const handles = users.map((u) => u.handle).filter(Boolean);
  const remove = (it: ThreadItem) => Alert.alert('Delete this message?', 'It is removed for everyone on the team.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: () => onDelete(it.id).catch((e) => Alert.alert('Couldn’t delete', friendlyMessage(e))) },
  ]);
  return (
    <View className={compact ? 'gap-2.5' : 'gap-3.5'}>
      {items.map((it) => {
        const author = users.find((u) => u.id === it.authorId);
        const canDelete = !it.system && !it.status && (it.authorId === meId || meId === ownerId);
        if (it.system) return <Text key={it.id} variant="caption" className="text-center text-[12px]">{it.body} · {shortAgo(it.createdAt)}</Text>;
        return (
          <PressableScale key={it.id} onLongPress={canDelete ? () => remove(it) : undefined} haptic={false} to={1} accessibilityHint={canDelete ? 'Long-press to delete' : undefined}>
            <View className="flex-row gap-2.5">
              {author ? <Avatar user={author} size={compact ? 24 : 30} /> : <View style={{ width: compact ? 24 : 30, height: compact ? 24 : 30 }} className="rounded-full bg-raised" />}
              <View className="flex-1 gap-0.5">
                <View className="flex-row items-baseline gap-2">
                  <Text variant="strong" className="text-[13px] font-semibold" numberOfLines={1}>{author?.name ?? 'Former teammate'}</Text>
                  <Text variant="label" className="text-[12px] normal-case tracking-normal">{it.status === 'sending' ? 'Sending…' : shortAgo(it.createdAt)}</Text>
                </View>
                <View style={{ opacity: it.status === 'sending' ? 0.6 : 1 }}><MessageText body={it.body} handles={handles} /></View>
                {it.status === 'failed' ? <PressableScale onPress={() => onRetry?.(it.id)} hitSlop={8} haptic={false} accessibilityLabel="Not sent. Tap to retry"><Text variant="strong" className="text-[12px] text-idea">Not sent · Tap to retry</Text></PressableScale> : null}
              </View>
            </View>
          </PressableScale>
        );
      })}
    </View>
  );
}
