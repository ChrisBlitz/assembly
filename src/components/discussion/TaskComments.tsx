import { View } from 'react-native';
import { CommentThread } from '@/components/discussion/CommentThread';
import { Composer } from '@/components/discussion/Composer';
import { Text } from '@/components/ui/Text';
import { addTaskComment, deleteTaskComment, taskCommentsKey, useInvalidateDiscussion, useTaskComments } from '@/lib/discussion';
import type { Task, User } from '@/types';

/** Comments on one task: questions and progress notes where the work is. The assignee and creator are notified. */
export function TaskComments({ task, team, meId, ownerId }: { task: Task; team: User[]; meId: string; ownerId: string }) {
  const q = useTaskComments(task.id);
  const invalidate = useInvalidateDiscussion();
  const refresh = () => invalidate([taskCommentsKey(task.id)]);
  const items = q.data ?? [];
  return (
    <View className="gap-3 border-t border-line pt-4">
      <Text variant="label">Comments{items.length ? ` · ${items.length}` : ''}</Text>
      {q.isLoading ? <Text variant="caption">Loading…</Text> : items.length ? <CommentThread compact items={items} users={team} meId={meId} ownerId={ownerId} onDelete={async (id) => { await deleteTaskComment(id); await refresh(); }} />
        : <Text variant="caption" className="text-[12.5px]">{q.error ? 'Comments aren’t available yet.' : 'No comments yet. Ask a question or share progress.'}</Text>}
      <Composer members={team} meId={meId} label="Comment on this task" placeholder="Add a comment…" onSend={async (b) => { await addTaskComment(task.id, task.projectId, meId, b); await refresh(); }} />
    </View>
  );
}
