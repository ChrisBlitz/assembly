import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Avatar } from '@/components/ui/Avatar';
import { Text } from '@/components/ui/Text';
import { ReviewDialog, StartDialog, SubmitDialog } from '@/components/workspace/BoardDialogs';
import { Draggable, DropRow } from '@/components/workspace/dnd';
import { timeAgo } from '@/lib/format';
import { COLUMNS, STAGE_COLOR, decideMove, type SprintState } from '@/lib/sprintBoard';
import { toast } from '@/lib/toast';
import { colors } from '@/theme';
import { WEB_EXTRA } from '@/theme/webTokens';
import type { Task, TaskStatus, User } from '@/types';

const DOT = STAGE_COLOR;

/** One small card: priority, title, one line of detail, who has it and when it is due. Everything else lives in the task panel. */
export function Card({ t, assignee, me, dragging, hovered, focused }: { t: Task; assignee?: User; me: string; dragging: boolean; hovered?: boolean; focused?: boolean }) {
  const blocked = t.blocked && t.status !== 'done';
  const late = !!t.dueOn && t.status !== 'done' && t.dueOn.slice(0, 10) < new Date().toISOString().slice(0, 10);
  return (
    <View style={{ backgroundColor: colors.surface, borderWidth: 1, borderColor: focused ? colors.ink : hovered ? WEB_EXTRA.borderStrong : colors.line, borderRadius: 12, paddingVertical: 11, paddingLeft: blocked ? 15 : 13, paddingRight: 13, gap: 7, opacity: dragging ? 0.35 : 1, overflow: 'hidden',
      boxShadow: hovered ? '0 1px 2px rgba(23,23,26,0.06), 0 10px 22px -10px rgba(23,23,26,0.22)' : '0 1px 2px rgba(23,23,26,0.05), 0 4px 10px -6px rgba(23,23,26,0.10)',
      transform: [{ translateY: hovered && !dragging ? -1 : 0 }], transition: 'box-shadow 150ms ease, transform 150ms ease, border-color 150ms ease' } as never}>
      {blocked ? <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 3, backgroundColor: WEB_EXTRA.dotBlocked }} /> : null}
      {t.priority === 'high' ? <View style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: WEB_EXTRA.dangerSoft, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 }}><View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: colors.danger }} /><Text variant="caption" className="text-[11px]" style={{ color: colors.danger }}>High priority</Text></View> : null}
      <Text variant="strong" className={`text-[13px] leading-[18px] ${t.status === 'done' ? 'text-faint' : ''}`} style={{ letterSpacing: -0.1 }} numberOfLines={2}>{t.title}</Text>
      {t.description ? <Text variant="caption" className="text-[12px] leading-[16px]" numberOfLines={2}>{t.description}</Text> : null}
      {t.status === 'review' && t.submittedSummary ? <Text variant="caption" className="text-[12px] leading-[16px]" numberOfLines={2}>Submitted: {t.submittedSummary}</Text> : null}
      {assignee || blocked || late || (t.dueOn && t.status !== 'done') || (t.status === 'review' && t.submittedAt) || (t.status === 'done' && t.approvedAt) ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 1 }}>
          {assignee ? <Avatar user={assignee} size={20} /> : null}
          <Text variant="caption" className="flex-1 text-[11.5px]" numberOfLines={1}>{assignee ? (assignee.id === me ? 'You' : assignee.name.split(' ')[0]) : ''}</Text>
          {blocked ? <Text variant="caption" className="text-[11px]" style={{ color: WEB_EXTRA.dotBlocked }}>Blocked</Text>
            : t.dueOn && t.status !== 'done' ? <Text variant="caption" className="text-[11px]" style={late ? { color: colors.danger } : undefined}>{late ? 'Overdue · ' : 'Due '}{new Date(`${t.dueOn.slice(0, 10)}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</Text>
            : t.status === 'review' && t.submittedAt ? <Text variant="caption" className="text-[11px]">{timeAgo(t.submittedAt)}</Text>
            : t.status === 'done' && t.approvedAt ? <Text variant="caption" className="text-[11px]">{timeAgo(t.approvedAt)}</Text> : null}
        </View>
      ) : null}
    </View>
  );
}

type Pending = { kind: 'start' | 'submit' | 'approve' | 'changes'; task: Task } | null;

/**
 * The active sprint as four columns. Members drag their own task To Do → In Progress (says what they will do) and In Progress → In Review
 * (says what they did). The founder drags In Review → Completed (approve) or back to In Progress (asks for changes). Nothing moves until the
 * popup succeeds, so cancelling or an error leaves the card where it was. Clicking a card opens it; its panel has the same actions as buttons.
 */
export function KanbanBoard({ tasks, users, meId, isOwner, state, onOpen, onChanged }: { tasks: Task[]; users: User[]; meId: string; isOwner: boolean; state: SprintState; onOpen: (t: Task) => void; onChanged: () => Promise<unknown> }) {
  const [dragId, setDragId] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending>(null);
  const dragged = tasks.find((t) => t.id === dragId);
  const me = { id: meId, isOwner };
  const canGrab = (t: Task) => state === 'active' && ((t.assigneeId === meId && (t.status === 'todo' || t.status === 'doing')) || (isOwner && t.status === 'review'));
  const dropOn = (col: TaskStatus) => {
    const t = tasks.find((x) => x.id === dragId); setDragId(null); if (!t) return;
    const d = decideMove(t, col, me, state);
    if (!d.ok) { if (d.reason) toast.show({ title: 'Can’t move it there', message: d.reason }); return; }
    setPending({ kind: d.action, task: t });
  };
  const nameOf = (t: Task) => users.find((u) => u.id === t.assigneeId)?.name ?? 'A teammate';
  // A desktop board needs about 880px for four columns; narrower windows show one status at a time.
  const [w, setW] = useState(0); const narrow = w > 0 && w < 880; const [col, setCol] = useState<TaskStatus>('todo');
  const column = (c: (typeof COLUMNS)[number]) => {
    const list = tasks.filter((t) => t.status === c.key);
    const ok = !dragged || decideMove(dragged, c.key, me, state).ok || dragged.status === c.key;
    return (
      <DropRow key={c.key} active={!!dragId} ok={ok} onDropTask={() => dropOn(c.key)} style={{ flex: narrow ? undefined : 1, minWidth: narrow ? undefined : 200, borderRadius: 16, backgroundColor: WEB_EXTRA.sunken, borderWidth: 1, borderColor: `${colors.line}`, padding: 10 }}>
        <View accessibilityRole={'region' as never} accessibilityLabel={`${c.label}, ${list.length}`} style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4, paddingBottom: 2 }}>
            <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: DOT[c.key], boxShadow: `0 0 0 3px ${DOT[c.key]}22` } as never} />
            <Text variant="strong" className="flex-1 text-[12.5px]" style={{ letterSpacing: 0.3, textTransform: 'uppercase' }}>{c.label}</Text>
            <View style={{ backgroundColor: colors.surface, borderRadius: 999, paddingHorizontal: 7, minWidth: 22, alignItems: 'center' }}><Text variant="caption" className="font-mono text-[11.5px]">{list.length}</Text></View>
          </View>
          <ScrollView style={{ maxHeight: narrow ? undefined : 520 }} contentContainerStyle={{ gap: 8, paddingBottom: 2 }} showsVerticalScrollIndicator={false}>
            {list.map((t) => (
              <Draggable key={t.id} id={t.id} enabled={!narrow && canGrab(t)} onStart={setDragId} onEnd={() => setDragId(null)}>
                <Pressable accessibilityRole="button" accessibilityLabel={`Task ${t.title}`} onPress={() => onOpen(t)} style={{ borderRadius: 10, cursor: canGrab(t) && !narrow ? 'grab' : 'pointer' } as never}>
                  {({ hovered, focused }: { hovered?: boolean; focused?: boolean }) => <Card t={t} assignee={users.find((u) => u.id === t.assigneeId)} me={meId} dragging={dragId === t.id} hovered={hovered} focused={focused} />}
                </Pressable>
              </Draggable>
            ))}
            {list.length === 0 ? <View style={{ borderWidth: 1, borderStyle: 'dashed', borderColor: WEB_EXTRA.borderStrong, borderRadius: 12, paddingVertical: 18, paddingHorizontal: 12, alignItems: 'center' }}><Text variant="caption" className="text-center text-[12.5px]" style={{ color: colors.faint }}>{c.empty}</Text></View> : null}
          </ScrollView>
        </View>
      </DropRow>
    );
  };
  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      {narrow ? (
        <View style={{ gap: 10 }}>
          <View accessibilityRole={'tablist' as never} style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
            {COLUMNS.map((c) => (
              <Pressable key={c.key} accessibilityRole="tab" aria-selected={col === c.key} onPress={() => setCol(c.key)} style={{ paddingHorizontal: 12, height: 32, borderRadius: 999, justifyContent: 'center', backgroundColor: col === c.key ? colors.ink : WEB_EXTRA.sunken }}>
                <Text variant="strong" className="text-[12.5px]" style={{ color: col === c.key ? colors.onInk : colors.ink }}>{c.label} {tasks.filter((t) => t.status === c.key).length}</Text>
              </Pressable>
            ))}
          </View>
          {column(COLUMNS.find((c) => c.key === col)!)}
          <Text variant="caption" className="text-[12px]">Tap a task to open it; its buttons start, submit or review it.</Text>
        </View>
      ) : <View style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start', maxWidth: 1280 }}>{COLUMNS.map(column)}</View>}
      {pending?.kind === 'start' ? <StartDialog key={pending.task.id} task={pending.task} onClose={() => setPending(null)} onDone={onChanged} /> : null}
      {pending?.kind === 'submit' ? <SubmitDialog key={pending.task.id} task={pending.task} onClose={() => setPending(null)} onDone={onChanged} /> : null}
      {pending && (pending.kind === 'approve' || pending.kind === 'changes') ? <ReviewDialog key={pending.task.id + pending.kind} task={pending.task} start={pending.kind} assigneeName={nameOf(pending.task)} onClose={() => setPending(null)} onDone={onChanged} /> : null}
    </View>
  );
}
