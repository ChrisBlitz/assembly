import { Pressable, ScrollView, View } from 'react-native';
import { Avatar } from '@/components/ui/Avatar';
import { Text } from '@/components/ui/Text';
import { Card } from '@/components/workspace/KanbanBoard';
import { Draggable, DropRow } from '@/components/workspace/dnd';
import { colors } from '@/theme';
import { WEB_EXTRA } from '@/theme/webTokens';
import type { Task, User } from '@/types';

/**
 * Before a sprint is released the founder sorts its tasks: one column for Unassigned and one per teammate. Drag a card onto a person
 * and a small popup asks for the details, then assigns it. Nothing here is visible to the team until the sprint is released.
 */
export function AssignBoard({ tasks, people, meId, dragId, setDragId, onOpen, onDropOn }: {
  tasks: Task[]; people: User[]; meId: string; dragId: string | null; setDragId: (id: string | null) => void; onOpen: (t: Task) => void; onDropOn: (personId: string) => void;
}) {
  const known = new Set(people.map((u) => u.id));
  const cols: { id: string; user?: User; list: Task[] }[] = [
    { id: '__none', list: tasks.filter((t) => !t.assigneeId || !known.has(t.assigneeId)) },
    ...people.map((u) => ({ id: u.id, user: u, list: tasks.filter((t) => t.assigneeId === u.id) })),
  ];
  return (
    <View style={{ gap: 10 }}>
      <Text variant="caption" className="text-[12.5px]">{dragId ? 'Drop it on a person.' : 'Drag a task onto a person to give it to them.'}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, alignItems: 'flex-start' }}>
        {cols.map((c) => (
          <DropRow key={c.id} active={!!dragId} ok onDropTask={() => onDropOn(c.id)} style={{ width: 250, borderRadius: 14, backgroundColor: WEB_EXTRA.sunken, padding: 10 }}>
            <View accessibilityLabel={`${c.user ? c.user.name : 'Unassigned'}, ${c.list.length} tasks`} style={{ gap: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 2 }}>
                {c.user ? <Avatar user={c.user} size={22} /> : <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 1, borderStyle: 'dashed', borderColor: WEB_EXTRA.borderStrong }} />}
                <Text variant="strong" className="flex-1 text-[13px]" numberOfLines={1}>{c.user ? (c.id === meId ? 'You' : c.user.name) : 'Unassigned'}</Text>
                <View style={{ backgroundColor: colors.surface, borderRadius: 999, paddingHorizontal: 7, minWidth: 22, alignItems: 'center' }}><Text variant="caption" className="font-mono text-[11.5px]">{c.list.length}</Text></View>
              </View>
              <ScrollView style={{ maxHeight: 560 }} contentContainerStyle={{ gap: 8, minHeight: 56 }} showsVerticalScrollIndicator={false}>
                {c.list.map((t) => (
                  <Draggable key={t.id} id={t.id} enabled onStart={setDragId} onEnd={() => setDragId(null)}>
                    <Pressable accessibilityRole="button" accessibilityLabel={`Task ${t.title}`} onPress={() => onOpen(t)} style={{ borderRadius: 10, cursor: 'grab' } as never}>
                      {({ hovered, focused }: { hovered?: boolean; focused?: boolean }) => <Card t={t} assignee={c.user} me={meId} dragging={dragId === t.id} hovered={hovered} focused={focused} />}
                    </Pressable>
                  </Draggable>
                ))}
                {c.list.length === 0 ? <Text variant="caption" className="px-1 py-2 text-[12.5px]" style={{ color: colors.faint }}>{c.user ? 'Drop a task here.' : 'Everything has an owner.'}</Text> : null}
              </ScrollView>
            </View>
          </DropRow>
        ))}
      </ScrollView>
    </View>
  );
}
