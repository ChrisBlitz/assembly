import { MessageCircle } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { CommentThread } from '@/components/discussion/CommentThread';
import { Composer } from '@/components/discussion/Composer';
import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import { addUpdateReply, deleteUpdateReply, updateRepliesKey, useInvalidateDiscussion, type Comment } from '@/lib/discussion';
import { colors } from '@/theme';
import type { User } from '@/types';

/** Replies to one update, for the team. Collapsed to a count until opened; the update's author is notified of each reply. */
export function UpdateReplies({ updateId, projectId, replies, team, meId, ownerId }: { updateId: string; projectId: string; replies: Comment[]; team: User[]; meId: string; ownerId: string }) {
  const [open, setOpen] = useState(false);
  const invalidate = useInvalidateDiscussion();
  const refresh = () => invalidate([updateRepliesKey(projectId)]);
  return (
    <View className="mt-3 gap-3 border-t border-line pt-3">
      <PressableScale onPress={() => setOpen((x) => !x)} haptic={false} accessibilityLabel={open ? 'Hide replies' : 'Show replies'}>
        <View className="flex-row items-center gap-1.5">
          <MessageCircle size={14} color={colors.faint} />
          <Text variant="strong" className="text-[13px] text-mute">{replies.length ? `${replies.length} ${replies.length === 1 ? 'reply' : 'replies'}` : 'Reply'}</Text>
        </View>
      </PressableScale>
      {open ? (
        <>
          {replies.length ? <CommentThread compact items={replies} users={team} meId={meId} ownerId={ownerId} onDelete={async (id) => { await deleteUpdateReply(id); await refresh(); }} /> : null}
          <Composer members={team} meId={meId} label="Reply to this update" placeholder="Reply to the team…" onSend={async (b) => { await addUpdateReply(updateId, projectId, meId, b); await refresh(); }} />
        </>
      ) : null}
    </View>
  );
}
