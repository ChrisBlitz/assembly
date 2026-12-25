import { AlertTriangle, Eye } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Avatar } from '@/components/ui/Avatar';
import { Draggable, DropRow } from '@/components/workspace/dnd';
import { Tx, Meta } from '@/components/web/ui';
import { STAGE_COLOR } from '@/lib/sprintBoard';
import { colors } from '@/theme';
import { WEB_EXTRA } from '@/theme/webTokens';
import type { Task, TaskStatus, User } from '@/types';

const SHOWN = 4;   // tasks listed before "Show all"
const ORDER: TaskStatus[] = ['review', 'doing', 'todo', 'done'];
const HEAVY = 6;   // more than this many unfinished tasks and the card says so

export interface WorkloadPerson { id: string; user?: User; role: string }

/**
 * Who has what in this sprint: one compact card per teammate (count, progress, tasks grouped by status), plus an Unassigned card.
 * Only the founder can drag a task onto a teammate to assign it; nobody else can, here or anywhere (the database refuses it).
 */
export function WorkloadView({ people: all, tasks, meId, isOwner, dragId, setDragId, onOpen, onDropOn }: {
  people: WorkloadPerson[]; tasks: Task[]; meId: string; isOwner: boolean; dragId: string | null; setDragId: (id: string | null) => void; onOpen: (t: Task) => void; onDropOn: (personId: string) => void;
}) {
  const [openAll, setOpenAll] = useState<Record<string, boolean>>({});
  const people = all.filter((p) => p.id !== '__none'); // this view adds its own Unassigned card
  const unassigned = tasks.filter((t) => !t.assigneeId || !people.some((p) => p.id === t.assigneeId));
  const cards = [...people, ...(unassigned.length ? [{ id: '__none', role: 'Not assigned yet' } as WorkloadPerson] : [])];
  return (
    <View style={{ gap: 10 }}>
      {isOwner && tasks.length ? <Tx s={12.5} tone="ink3">{dragId ? 'Drop it on a teammate’s card.' : 'Drag a task onto a teammate to assign it.'}</Tx> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, alignItems: 'flex-start' }}>
        {cards.map((p) => {
          const mine = p.id === '__none' ? unassigned : tasks.filter((t) => t.assigneeId === p.id);
          const done = mine.filter((t) => t.status === 'done').length; const open = mine.length - done;
          const blocked = mine.filter((t) => t.blocked && t.status !== 'done').length; const review = mine.filter((t) => t.status === 'review').length;
          return (
            <DropRow key={p.id} active={isOwner && !!dragId} onDropTask={() => onDropOn(p.id)} style={{ flexGrow: 1, flexBasis: 300, minWidth: 280, maxWidth: 520, borderWidth: 1, borderColor: p.id === '__none' ? WEB_EXTRA.borderStrong : colors.line, borderStyle: p.id === '__none' ? 'dashed' : 'solid', borderRadius: 18, backgroundColor: colors.surface, padding: 16, boxShadow: '0 1px 2px rgba(23,23,26,0.04), 0 12px 28px -18px rgba(23,23,26,0.18)' } as never}>
              <View accessibilityLabel={`${p.user ? p.user.name : 'Unassigned'}, ${mine.length} tasks`} style={{ gap: 10 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  {p.user ? <Avatar user={p.user} size={32} /> : <View style={{ width: 32, height: 32, borderRadius: 16, borderWidth: 1, borderStyle: 'dashed', borderColor: WEB_EXTRA.borderStrong }} />}
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Tx s={14} w={600} numberOfLines={1}>{p.user ? (p.id === meId ? `${p.user.name} (you)` : p.user.name) : 'Unassigned'}</Tx>
                    <Meta>{p.role}</Meta>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}><Tx s={15} w={600}>{mine.length}</Tx><Meta>{mine.length === 1 ? 'task' : 'tasks'}</Meta></View>
                </View>
                {mine.length ? (
                  <View style={{ gap: 6 }}>
                    <View style={{ flexDirection: 'row', height: 6, borderRadius: 3, overflow: 'hidden', backgroundColor: WEB_EXTRA.sunken }}>
                      {ORDER.slice().reverse().map((k) => { const n = mine.filter((t) => t.status === k).length; return n ? <View key={k} style={{ flex: n, backgroundColor: STAGE_COLOR[k] }} /> : null; })}
                    </View>
                    <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                      <Meta>{done} of {mine.length} approved</Meta>
                      {review ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}><Eye size={12} color={colors.mute} /><Meta>{review} in review</Meta></View> : null}
                      {blocked ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}><AlertTriangle size={12} color={colors.danger} /><Tx s={12} tone="red">{blocked} blocked</Tx></View> : null}
                      {p.id !== '__none' && open > HEAVY ? <Tx s={12} tone="red">Heavy load</Tx> : null}
                    </View>
                  </View>
                ) : <Meta>{p.id === '__none' ? 'Everything has an owner.' : 'No tasks yet.'}</Meta>}
                {(() => {
                  const sorted = ORDER.flatMap((k) => mine.filter((t) => t.status === k));
                  const list = openAll[p.id] ? sorted : sorted.slice(0, SHOWN);
                  return (
                    <View style={{ gap: 1 }}>
                      {list.map((t) => (
                        <Draggable key={t.id} id={t.id} enabled={isOwner && t.status !== 'done'} onStart={setDragId} onEnd={() => setDragId(null)}>
                          <Pressable accessibilityRole="button" accessibilityLabel={`Task ${t.title}`} onPress={() => onOpen(t)} style={({ hovered }: { hovered?: boolean }) => ({ paddingVertical: 6, paddingHorizontal: 8, borderRadius: 8, backgroundColor: hovered ? WEB_EXTRA.sunken : 'transparent', flexDirection: 'row', alignItems: 'center', gap: 8 } as never)}>
                            <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: t.blocked && t.status !== 'done' ? colors.danger : STAGE_COLOR[t.status] }} />
                            <Tx s={12.5} tone={t.status === 'done' ? 'ink3' : 'ink'} style={{ flex: 1 }} numberOfLines={1}>{t.title}</Tx>
                          </Pressable>
                        </Draggable>
                      ))}
                      {sorted.length > SHOWN ? <Pressable accessibilityRole="button" onPress={() => setOpenAll((o) => ({ ...o, [p.id]: !o[p.id] }))} style={{ paddingVertical: 6, paddingHorizontal: 8 }}><Tx s={12.5} tone="ink3">{openAll[p.id] ? 'Show fewer' : `Show all ${sorted.length}`}</Tx></Pressable> : null}
                    </View>
                  );
                })()}
              </View>
            </DropRow>
          );
        })}
      </View>
    </View>
  );
}
