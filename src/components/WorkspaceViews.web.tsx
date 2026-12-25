import { WorkloadView } from '@/components/workspace/WorkloadView';
import { BoardCheckin } from '@/components/workspace/WeeklyCheckin';
import { AssignBoard } from '@/components/workspace/AssignBoard';
import { KanbanBoard } from '@/components/workspace/KanbanBoard';
import { SprintHeader } from '@/components/workspace/SprintHeader';
import { SprintPlanPanel } from '@/components/workspace/SprintPlanPanel';
import { NextSprintSheet } from '@/components/roadmap/NextSprintSheet';
import { boardTasks, currentSprint, plannedTasks, sprintState } from '@/lib/sprintBoard';
import { startSprint } from '@/lib/sprint';
import { useSprintPlans } from '@/lib/roadmapPlan';
import { AssignDialog } from '@/components/workspace/AssignDialog';
import { Draggable, DropRow } from '@/components/workspace/dnd';
import { updateTask } from '@/lib/roadmapPlan';
import { NotesPage } from '@/components/workspace/NotesPage';
import { AlertTriangle, Clock, Plus } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { ScrollView, TextInput, View } from 'react-native';
import { actions } from '@/lib/store';
import { InvitePanel } from '@/components/workspace/InvitePanel';
import { router, useGlobalSearchParams } from 'expo-router';
import { Pressable } from 'react-native';
import { TaskSheet, type TaskTarget } from '@/components/roadmap/TaskSheet';
import { Btn, Card, Chip, Dot, Meta, Sunk, Tx, Up } from '@/components/web/ui';
import { Avatar } from '@/components/ui/Avatar';
import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import { SERIF } from '@/lib/layout';
import { TASK_ORDER, TASK_STATUS, roadmapWeek, type TaskCtx } from '@/lib/roadmapPlan';
import { HEALTH, reinstateMember, reopenRole, sprintClock, useCheckinHistory, type PulseMember } from '@/lib/sprint';
import { Alert } from '@/lib/alert';
import { friendlyMessage } from '@/lib/errors';
import { RecordCard, type ReviewContext } from '@/components/workspace/CheckinHistorySheet';
import { describeEvent, useTimeline } from '@/lib/timeline';
import { colors } from '@/theme';
import { WEB_EXTRA } from '@/theme/webTokens';
import type { Milestone, Project, Task, User } from '@/types';
import type { WorkspaceViewName } from '@/components/WorkspaceViews';

import { pick } from '@/theme/scheme';
const DAY = 86_400_000;
const short = (iso: string) => new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

type Props = {
  view: WorkspaceViewName; project: Project; tasks: Task[]; /** Every task the viewer may see, including sprints still being planned (founder). */ allTasks?: Task[]; users: User[]; rows: PulseMember[]; ctx: TaskCtx; meId: string; isOwner: boolean;
  onChanged: () => Promise<unknown>; teamSlot?: ReactNode; contributionSlot?: ReactNode; reviews: { id: string; number: number; startedAt: string; endedAt: string }[];
};

const STATUS_COLOR: Record<string, { bg: string; fg: string; bar: string }> = {
  todo: { bg: WEB_EXTRA.sunken, fg: colors.neutralInk, bar: pick('#B8C4D9', '#52607A') },
  doing: { bg: colors.warnSoft, fg: colors.warnInk, bar: pick('#F2B64A', '#E0A23A') },
  review: { bg: colors.warnSoft, fg: colors.warnInk, bar: pick('#EE8F3B', '#D97F2E') },
  done: { bg: colors.liveSoft, fg: colors.liveInk, bar: pick('#4FAF7C', '#46A171') },
  blocked: { bg: WEB_EXTRA.dangerSoft, fg: colors.danger, bar: pick('#E5594D', '#D9534A') },
};

function PageTitle({ title, sub, children, chips }: { title: string; sub?: string; children?: ReactNode; chips?: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 16 }}>
      <View style={{ flex: 1, gap: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}><Tx s={22} w={600} lh={1.3}>{title}</Tx>{chips}</View>
        {sub ? <Tx s={13} tone="ink3">{sub}</Tx> : null}
      </View>
      {children}
    </View>
  );
}

const statusChips = (project: Project) => (
  <><Chip tone={project.shippedAt ? 'shp' : project.stage === 'idea' ? 'idea' : 'bld'} dot>{project.shippedAt ? 'Shipped' : project.stage === 'idea' ? 'Idea' : 'Building'}</Chip><View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Dot tone="shp" /><Tx s={13} tone="ink2">Active</Tx></View></>
);

/** Board / List / Roadmap: the segmented switch at the top right of the Build pages. */
function ViewSwitch({ project, current }: { project: Project; current: 'Board' | 'Roadmap' }) {
  const go = (k: string) => router.navigate((k === 'Roadmap' ? `/workspace/${project.id}?view=roadmap` : `/workspace/${project.id}?view=board`) as never);
  return (
    <View style={{ flexDirection: 'row', padding: 2, borderRadius: 8, backgroundColor: colors.raised, gap: 2 }}>
      {(['Board', 'Roadmap'] as const).map((m) => (
        <Pressable key={m} onPress={() => go(m)} accessibilityRole="button" style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6, backgroundColor: current === m ? colors.surface : 'transparent' }}><Tx s={12.5} w={current === m ? 500 : 400} tone={current === m ? 'ink' : 'ink3'}>{m}</Tx></Pressable>
      ))}
    </View>
  );
}


function Tile({ Icon, title, sub, tone }: { Icon: typeof Clock; title: string; sub: string; tone?: 'danger' }) {
  return (
    <View style={tone === 'danger' ? { borderColor: pick('#F1C2BC', '#6B2F28'), backgroundColor: colors.surface } : undefined} className="flex-1 flex-row items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3.5">
      <View style={{ backgroundColor: tone === 'danger' ? WEB_EXTRA.dangerSoft : WEB_EXTRA.sunken }} className="h-9 w-9 items-center justify-center rounded-lg"><Icon size={17} color={tone === 'danger' ? colors.danger : colors.mute} /></View>
      <View className="flex-1"><Text variant="strong" className="text-[14px] font-semibold" numberOfLines={1}>{title}</Text><Text variant="caption" className="text-[12.5px]" numberOfLines={1}>{sub}</Text></View>
    </View>
  );
}

/** Board: one row per teammate, one column per status. Real tasks; clicking one opens the same task sheet as the workspace. */
function Board({ project, tasks: releasedAll, users, rows, ctx, isOwner, onChanged, allTasks = [] }: Props) {
  const [target, setTarget] = useState<TaskTarget | null>(null);
  // The board shows only the sprint that is running now; future sprints are planned apart and stay hidden from the team.
  const tasks = boardTasks(releasedAll, project); const sState = sprintState(project); const [sheet, setSheet] = useState(false);
  // Which sprint is on screen: the running one by default; earlier sprints are history (read-only); the founder can also look at drafts.
  const cur = currentSprint(project); const [viewN, setViewN] = useState(cur);
  const sprintNumbers = Array.from({ length: Math.max(1, isOwner ? Math.max(cur, ...allTasks.map((t) => t.sprintNo ?? cur)) : cur) }, (_, i) => i + 1);
  const viewTasks = viewN === cur ? tasks : plannedTasks(isOwner ? allTasks : releasedAll, viewN, project);
  const viewState = viewN === cur ? sState : viewN < cur ? 'completed' as const : 'not_started' as const;
  const releaseSprint = () => { if (sState === 'not_started') { void startSprint(project.id).then(() => onChanged()).catch((e) => Alert.alert('Couldn’t release the phase', friendlyMessage(e))); } else setSheet(true); };
  // Drag a task onto a teammate (founder only): dropping asks when and which milestone, then assigns.
  const [dragId, setDragId] = useState<string | null>(null);
  const [drop, setDrop] = useState<{ task: Task; person: User } | null>(null);
  const endDrag = () => setDragId(null);
  const dropAssign = (list: Task[]) => (pid: string) => { const t = list.find((x) => x.id === dragId); setDragId(null); if (pid === '__none') { if (t?.assigneeId) void updateTask(t.id, { assigneeId: null }).then(() => onChanged()).catch((e) => Alert.alert('Couldn’t unassign it', friendlyMessage(e))); return; } const person = team.find((u) => u.id === pid); if (t && person && t.assigneeId !== pid) setDrop({ task: t, person }); };
  // The review panel sits beside the board only when there is room for both; the five status columns need about 900 px.
  const [rowW, setRowW] = useState(0);
  const stacked = rowW > 0 && rowW < 1480;
  const { mode: modeParam } = useGlobalSearchParams<{ mode?: string }>();
  const [mode, setMode] = useState<'By status' | 'By teammate' | 'Plan'>(modeParam === 'plan' && isOwner ? 'Plan' : 'By status');
  const [seenMode, setSeenMode] = useState(modeParam);
  if (seenMode !== modeParam) { setSeenMode(modeParam); setMode(modeParam === 'plan' && isOwner ? 'Plan' : 'By status'); }
  const plans = useSprintPlans(project.id);
  const clock = sprintClock(project);
  const team = project.team.map((t) => users.find((u) => u.id === t.userId)).filter((u): u is User => !!u);
  const me = rows.find((r) => r.userId === ctx.meId);
  const blocked = tasks.filter((t) => t.blocked && t.status !== 'done');
  const inReview = tasks.filter((t) => t.status === 'review').length;
  const done = tasks.filter((t) => t.status === 'done').length;
  const ms = [...project.milestones].sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
  const firstOpen = ms.find((m) => !m.done) ?? ms[0];
  const people: { id: string; user?: User; role: string; health?: PulseMember['health'] }[] = [
    ...team.map((u) => ({ id: u.id, user: u, role: project.team.find((t) => t.userId === u.id)?.role ?? '', health: rows.find((r) => r.userId === u.id)?.health })),
    ...(tasks.some((t) => !t.assigneeId || !team.some((u) => u.id === t.assigneeId)) ? [{ id: '__none', role: 'Not assigned yet' as string }] : []),
  ];
  const cellTasks = (pid: string, status: string) => tasks.filter((t) => (pid === '__none' ? !t.assigneeId || !team.some((u) => u.id === t.assigneeId) : t.assigneeId === pid) && t.status === status);
  const COLS = TASK_ORDER.map((s) => ({ key: s, label: TASK_STATUS[s].label.toUpperCase() }));

  return (
    <View className="gap-5">
      <PageTitle title="Board">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={{ flexDirection: 'row', padding: 2, borderRadius: 8, backgroundColor: colors.raised, gap: 2 }}>
            {(['By status', 'By teammate', ...(isOwner ? ['Plan' as const] : [])] as const).map((m) => (
              <Pressable key={m} onPress={() => setMode(m)} accessibilityRole="button" style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6, backgroundColor: mode === m ? colors.surface : 'transparent' }}><Tx s={12.5} w={mode === m ? 500 : 400} tone={mode === m ? 'ink' : 'ink3'}>{m}</Tx></Pressable>
            ))}
          </View>
          {isOwner && firstOpen ? <Btn kind="primary" icon={<Plus size={14} color={colors.onInk} />} onPress={() => setTarget({ kind: 'new', milestoneId: firstOpen.id })}>New task</Btn> : null}
        </View>
      </PageTitle>
      <BoardCheckin project={project} meId={ctx.meId} />
      <SprintHeader project={project} viewN={viewN} numbers={sprintNumbers} plan={(plans.data ?? []).find((p) => p.sprintNo === viewN)} tasks={viewTasks} isOwner={isOwner} checkinDue={!!me && !me.checkedInNow} onSelect={(k) => { setViewN(k); if (k !== currentSprint(project) && mode === 'By teammate') setMode('By status'); }} onComplete={() => setSheet(true)} onRelease={releaseSprint} onPlan={() => setMode('Plan')} onStarted={() => onChanged()} />
      <View onLayout={(e) => setRowW(e.nativeEvent.layout.width)} style={{ flexDirection: stacked ? 'column' : 'row', gap: 20, alignItems: stacked ? 'stretch' : 'flex-start' }}>
      <View style={{ flex: stacked ? undefined : 1, minWidth: 0 }}>
      {mode === 'By status' ? (
        viewState === 'not_started'
          ? (isOwner
            ? (viewTasks.length
              ? <AssignBoard tasks={viewTasks} people={team} meId={ctx.meId} dragId={dragId} setDragId={setDragId} onOpen={(t) => setTarget({ kind: 'open', task: t })} onDropOn={dropAssign(viewTasks)} />
              : <View style={{ borderWidth: 1, borderStyle: 'dashed', borderColor: WEB_EXTRA.borderStrong, borderRadius: 14, padding: 24, gap: 6 }}><Tx s={15} w={600}>No tasks in this phase yet</Tx><Tx s={13.5} tone="ink2">Add tasks, drag them onto teammates, then release the phase.</Tx>{firstOpen ? <View style={{ flexDirection: 'row', marginTop: 6 }}><Btn kind="primary" onPress={() => setTarget({ kind: 'new', milestoneId: firstOpen.id })}>New task</Btn></View> : null}</View>)
            : <View style={{ borderWidth: 1, borderStyle: 'dashed', borderColor: WEB_EXTRA.borderStrong, borderRadius: 14, padding: 24, gap: 6 }}><Tx s={15} w={600}>This phase hasn’t been released yet</Tx><Tx s={13.5} tone="ink2">The founder is still preparing it. Tasks appear here once it is released.</Tx></View>)
          : <KanbanBoard tasks={viewTasks} users={users} meId={ctx.meId} isOwner={isOwner} state={viewState} onOpen={(t) => setTarget({ kind: 'open', task: t })} onChanged={onChanged} />
      ) : mode === 'Plan' && isOwner ? (
        <SprintPlanPanel project={project} allTasks={allTasks} team={team} onChanged={onChanged} onOpen={(t) => setTarget({ kind: 'open', task: t })} onRelease={releaseSprint} />
      ) : (
        <WorkloadView people={people} tasks={tasks} meId={ctx.meId} isOwner={isOwner} dragId={dragId} setDragId={setDragId} onOpen={(t) => setTarget({ kind: 'open', task: t })}
          onDropOn={(pid) => { const t = tasks.find((x) => x.id === dragId); setDragId(null); if (pid === '__none') { if (t?.assigneeId) void updateTask(t.id, { assigneeId: null }).then(() => onChanged()).catch((e) => Alert.alert('Couldn’t unassign it', friendlyMessage(e))); return; } const person = team.find((u) => u.id === pid); if (t && person && t.assigneeId !== pid) setDrop({ task: t, person }); }} />
      )}
      </View>
      {isOwner ? <NextSprintSheet key={sheet ? 'open' : 'closed'} project={project} tasks={tasks} nextTasks={plannedTasks(allTasks, currentSprint(project) + 1, project)} visible={sheet} onClose={() => setSheet(false)} onChanged={onChanged} /> : null}
      {drop ? <AssignDialog key={drop.task.id + drop.person.id} task={drop.task} person={drop.person} milestones={ms} onClose={() => setDrop(null)} onDone={onChanged} /> : null}
      {target && !stacked ? <TaskSheet docked sprintState={sState} currentSprintNo={currentSprint(project)} key={target.kind === 'open' ? target.task.id : `new-${target.milestoneId}`} projectId={project.id} target={target} team={team} milestones={ms} ctx={ctx} onClose={() => setTarget(null)} onChanged={onChanged} /> : <ReviewPanel project={project} users={users} rows={rows} ctx={ctx} stacked={stacked} />}
      </View>
      {stacked ? <TaskSheet key={target ? (target.kind === 'open' ? target.task.id : `new-${target.milestoneId}`) : 'none'} projectId={project.id} target={target} team={team} milestones={ms} ctx={ctx} onClose={() => setTarget(null)} onChanged={onChanged} /> : null}
    </View>
  );
}

/** Right of the board: contributions waiting for you to review (acknowledge or ask to clarify), and what just happened on the project. */
function ReviewPanel({ project, users, rows, ctx, stacked }: { project: Project; users: User[]; rows: PulseMember[]; ctx: TaskCtx; stacked?: boolean }) {
  const waiting = rows.filter((r) => r.userId !== ctx.meId && r.canReview && (r.pendingCount ?? 0) > 0);
  const total = waiting.reduce((n, r) => n + (r.pendingCount ?? 0), 0);
  const review = { meId: ctx.meId, ownerId: project.ownerId, canReview: true, users };
  if (waiting.length === 0) return null;   // nothing to review: no empty panel (history lives on the Team page)
  return (
    <View style={{ width: stacked ? '100%' : 320, gap: 16 }}>
      <Card pad={16} style={{ gap: 12 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}><Up>Contribution review</Up>{total ? <Chip tone="or">{total} waiting</Chip> : null}</View>
        {waiting.length === 0 ? <Tx s={13} tone="ink2">Nothing is waiting for your review. Only a teammate can review; every action stays in the history.</Tx> : waiting.map((r) => <PendingFor key={r.userId} projectId={project.id} member={r} user={users.find((u) => u.id === r.userId)} review={review} />)}
      </Card>
    </View>
  );
}

function PendingFor({ projectId, member, user, review }: { projectId: string; member: PulseMember; user?: User; review: ReviewContext }) {
  const q = useCheckinHistory(projectId, member.userId, true);
  const pending = (q.data ?? []).filter((r) => r.reviewStatus === 'pending');
  return (
    <View style={{ gap: 6 }}>
      <Tx s={14} w={600}>{user?.name ?? 'Teammate'}</Tx>
      {q.isLoading ? <Tx s={13} tone="ink3">Loading…</Tx> : pending.map((r) => <RecordCard key={r.id} projectId={projectId} contributorId={member.userId} r={r} review={review} />)}
    </View>
  );
}

/** Roadmap: weeks across, milestones and their tasks down. Bars come from the milestone weeks and the tasks' real dates. */
function Roadmap({ project, tasks, reviews }: Props) {
  const [now] = useState(() => Date.now());
  const ms: Milestone[] = [...project.milestones].sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
  const startIso = project.roadmapStartedAt ?? project.sprintStartedAt;
  const axisStart = startIso ? new Date(startIso).getTime() : now;
  const weeks = Math.min(26, Math.max(project.roadmapWeeks ?? 0, ...ms.map((m) => m.endWeek ?? 0), 4));
  const frac = (t: number) => Math.min(1, Math.max(0, (t - axisStart) / (weeks * 7 * DAY)));
  const today = frac(now);
  const clock = sprintClock(project);
  const rw = roadmapWeek(project);
  const sprints = [
    ...reviews.map((r) => ({ n: r.number, a: new Date(r.startedAt).getTime(), b: new Date(r.endedAt).getTime() })),
    ...(clock ? [{ n: project.sprintNumber ?? 1, a: new Date(clock.startsOn).getTime(), b: new Date(clock.endsOn).getTime() + DAY, now: true }] : []),
  ];
  const wk = (i: number) => new Date(axisStart + i * 7 * DAY).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  const LABEL = 300;
  const Bar = ({ from, to, color }: { from: number; to: number; color: string }) => (
    <View style={{ position: 'absolute', left: `${from * 100}%`, width: `${Math.max(0.012, to - from) * 100}%`, top: 9, height: 12, borderRadius: 6, backgroundColor: color }} />
  );
  return (
    <View className="gap-5">
      <PageTitle title="Roadmap" chips={statusChips(project)} sub={`${weeks} weeks from ${wk(0)} · phases complete automatically when their last task is done`}><ViewSwitch project={project} current="Roadmap" /></PageTitle>
      <View className="overflow-hidden rounded-xl border border-line bg-surface">
        <View className="flex-row border-b border-line" style={{ backgroundColor: WEB_EXTRA.sunken }}>
          <View style={{ width: LABEL }} className="px-4 py-2.5"><Text variant="label">Phase and task</Text></View>
          <View className="flex-1 flex-row">{Array.from({ length: weeks }, (_, i) => <View key={i} className="flex-1 border-l border-line px-1.5 pb-2" style={{ paddingTop: startIso ? 24 : 8 }}><Text variant="caption" className="font-mono text-[11px]">W{i + 1}</Text><Text variant="caption" className="font-mono text-[10.5px]">{wk(i)}</Text></View>)}</View>
        </View>
        {sprints.length ? (
          <View className="flex-row border-b border-line">
            <View style={{ width: LABEL }} className="px-4 py-2"><Text variant="strong" className="text-[13px]">Phases</Text></View>
            <View className="flex-1"><View style={{ height: 30 }}>{sprints.map((s) => (
              <View key={s.n} style={{ position: 'absolute', left: `${frac(s.a) * 100}%`, width: `${Math.max(0.02, frac(s.b) - frac(s.a)) * 100}%`, top: 4, height: 22, borderRadius: 6, backgroundColor: (s as { now?: boolean }).now ? pick('#3FA37A', '#3C8F6B') : colors.raised, justifyContent: 'center', paddingLeft: 8 }}>
                <Text variant="strong" style={{ color: (s as { now?: boolean }).now ? colors.onInk : colors.mute }} className="font-mono text-[11.5px]">S{s.n}</Text>
              </View>))}</View></View>
          </View>
        ) : null}
        {ms.length === 0 ? <View className="p-6"><Text variant="caption" className="text-[13px]">No phases yet.</Text></View> : null}
        {ms.map((m) => {
          const mine = tasks.filter((t) => t.milestoneId === m.id);
          const done = mine.filter((t) => t.status === 'done').length;
          const from = m.startWeek ? (m.startWeek - 1) / weeks : 0, to = m.endWeek ? m.endWeek / weeks : from + 1 / weeks;
          return (
            <View key={m.id}>
              <View className="flex-row border-t border-line">
                <View style={{ width: LABEL, height: 30 }} className="flex-row items-center justify-between gap-2 px-4"><Text variant="strong" className="flex-1 text-[13.5px] font-semibold" numberOfLines={1}>{m.title}</Text><Text variant="caption" className="font-mono text-[12px]">{mine.length ? `${done} of ${mine.length}` : m.done ? 'done' : ''}</Text></View>
                <View className="flex-1" style={{ height: 30 }}><Bar from={from} to={to} color={m.done ? STATUS_COLOR.done.bar : STATUS_COLOR.doing.bar} /></View>
              </View>
              {mine.map((t) => {
                const created = new Date(t.createdAt).getTime(), due = t.dueOn ? new Date(`${t.dueOn.slice(0, 10)}T23:59:00`).getTime() : created + 3 * DAY;
                const key = t.blocked && t.status !== 'done' ? 'blocked' : t.status;
                return (
                  <View key={t.id} className="flex-row border-t border-hairline">
                    <View style={{ width: LABEL, height: 30 }} className="flex-row items-center justify-between gap-2 pl-8 pr-4"><Text variant="body" className="flex-1 text-[13px] text-ink" numberOfLines={1}>{t.title}</Text><Text variant="caption" className="font-mono text-[11.5px]">{TASK_STATUS[t.status].label.toLowerCase()}</Text></View>
                    <View className="flex-1" style={{ height: 30 }}><Bar from={frac(created)} to={Math.max(frac(due), frac(created) + 0.01)} color={STATUS_COLOR[key].bar} /></View>
                  </View>
                );
              })}
            </View>
          );
        })}
        {startIso ? <View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, left: LABEL, right: 0 }}><View style={{ position: 'absolute', left: `${today * 100}%`, top: 0, bottom: 0, width: 2, backgroundColor: colors.accent }}><View style={{ position: 'absolute', top: 3, left: -18, backgroundColor: colors.accentSoft, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 1 }}><Text variant="caption" style={{ color: colors.accentInk }} className="text-[11px] font-semibold">Today</Text></View></View></View> : null}
      </View>
    </View>
  );
}

/** Team, as in the design: who is checking in on the left (with the founder's nudge, reinstate and re-open actions), contributions to review on the right. */
function TeamPage({ project, users, rows, ctx, isOwner, onChanged }: Props) {
  const [tab, setTab] = useState<'review' | 'ack' | 'all'>('review');
  const [busy, setBusy] = useState<string | null>(null);
  const events = useTimeline([project.id]).data ?? [];
  const review = { meId: ctx.meId, ownerId: project.ownerId, canReview: true, users };
  const checked = rows.filter((r) => r.checkedInNow).length;
  const waiting = rows.reduce((n, r) => n + (r.userId !== ctx.meId ? r.pendingCount ?? 0 : 0), 0);
  const act = async (m: PulseMember, kind: 'reinstate' | 'reopen', name: string) => {
    Alert.alert(kind === 'reinstate' ? `Reinstate ${name}?` : `Re-open ${name}’s role?`, kind === 'reinstate' ? 'They go back to Active and their record stays as it was.' : 'The role becomes visible in Discover. They keep their past contributions.', [
      { text: 'Not yet', style: 'cancel' },
      { text: kind === 'reinstate' ? 'Reinstate' : 'Re-open role', onPress: async () => {
        setBusy(m.userId);
        try { await (kind === 'reinstate' ? reinstateMember : reopenRole)(project.id, m.userId); await onChanged(); } catch (e) { Alert.alert('Couldn’t do that', friendlyMessage(e)); } finally { setBusy(null); }
      } },
    ]);
  };
  const open = project.roles.filter((r) => !r.filled);
  // The founder renames a teammate's role (e.g. "Frontend" to "Frontend Lead"). The database allows only the owner.
  const [editing, setEditing] = useState<string | null>(null); const [titleDraft, setTitleDraft] = useState(''); const [titleErr, setTitleErr] = useState<string | null>(null);
  const saveTitle = async (uid: string) => {
    const t = titleDraft.trim();
    if (t.length < 2 || t.length > 40) { setTitleErr('Use 2 to 40 characters.'); return; }
    setBusy(uid);
    try { await actions.setMemberRoleTitle(project.id, uid, t); await onChanged(); setEditing(null); setTitleErr(null); }
    catch (e) { setTitleErr(friendlyMessage(e)); } finally { setBusy(null); }
  };
  return (
    <View style={{ flexDirection: 'row', gap: 24, alignItems: 'flex-start' }}>
      <View style={{ width: 400, flexShrink: 0, gap: 16 }}>
        <View style={{ gap: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}><Tx s={22} w={600} lh={1.3}>Team</Tx>{isOwner ? <Chip tone="flat">Founder view</Chip> : null}</View>
          <Tx s={13} tone="ink3">{checked} of {rows.length} checked in this week</Tx>
        </View>
        <Card style={{ overflow: 'hidden' }}>
          {rows.map((m, i) => {
            const u = users.find((x) => x.id === m.userId);
            const h = HEALTH[m.health];
            const name = u?.name ?? 'Teammate';
            return (
              <View key={m.userId} style={{ flexDirection: 'row', gap: 12, padding: 16, borderTopWidth: i ? 1 : 0, borderTopColor: colors.line }}>
                <View style={{ width: 28, height: 28 }}>{u ? <Avatar user={u} size={28} /> : null}<View style={{ position: 'absolute', right: -1, bottom: -1, width: 9, height: 9, borderRadius: 5, backgroundColor: h.color, borderWidth: 1.5, borderColor: colors.surface }} /></View>
                <View style={{ flex: 1, gap: 6 }}>
                  <Tx s={15}><Tx s={15} w={500}>{m.userId === ctx.meId ? 'You' : name}</Tx>  <Tx s={13} tone="ink2">{m.roleTitle}{m.isOwner ? ' · founder' : ''}</Tx></Tx>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <Chip tone={m.health === 'active' ? 'shp' : m.health === 'warning' ? 'bld' : 'flat'}>{h.label}</Chip>
                    <Tx s={13} tone="ink2">{m.missedStreak > 0 ? `No check-in for ${m.missedStreak} ${m.missedStreak === 1 ? 'week' : 'weeks'}` : m.lastCheckinAt ? `Checked in ${short(m.lastCheckinAt)}` : 'No check-in yet'}</Tx>
                  </View>
                  {isOwner && editing === m.userId ? (
                    <View style={{ gap: 6 }}>
                      <TextInput value={titleDraft} onChangeText={(v) => { setTitleDraft(v); setTitleErr(null); }} maxLength={40} autoFocus accessibilityLabel={`Role title for ${name}`} onSubmitEditing={() => saveTitle(m.userId)}
                        style={{ height: 34, borderWidth: 1, borderColor: titleErr ? colors.danger : WEB_EXTRA.borderStrong, borderRadius: 8, paddingHorizontal: 10, fontSize: 13.5, color: colors.ink, backgroundColor: colors.surface }} />
                      {titleErr ? <Tx s={12.5} tone="red">{titleErr}</Tx> : null}
                      <View style={{ flexDirection: 'row', gap: 8 }}><Btn size="sm" kind="primary" disabled={busy !== null} onPress={() => saveTitle(m.userId)}>Save title</Btn><Btn size="sm" onPress={() => { setEditing(null); setTitleErr(null); }}>Cancel</Btn></View>
                    </View>
                  ) : isOwner ? <View style={{ flexDirection: 'row' }}><Pressable accessibilityRole="button" accessibilityLabel={`Change ${name}’s role title`} onPress={() => { setEditing(m.userId); setTitleDraft(m.roleTitle ?? ''); setTitleErr(null); }}><Tx s={12.5} tone="ink3" style={{ textDecorationLine: 'underline' }}>Change title</Tx></Pressable></View> : null}
                  {isOwner && m.userId !== ctx.meId && m.health === 'warning' ? <View style={{ flexDirection: 'row' }}><Btn size="sm" onPress={() => router.push(`/chat/${m.userId}`)}>Send a nudge</Btn></View> : null}
                  {isOwner && m.userId !== ctx.meId && m.health === 'flagged' ? <View style={{ flexDirection: 'row', gap: 8 }}><Btn size="sm" disabled={busy !== null} onPress={() => act(m, 'reinstate', name.split(' ')[0])}>Reinstate</Btn><Btn size="sm" disabled={busy !== null} onPress={() => act(m, 'reopen', name.split(' ')[0])}>Reopen role</Btn></View> : null}
                </View>
              </View>
            );
          })}
        </Card>
        {isOwner ? <InvitePanel project={project} users={users} meId={ctx.meId} /> : null}
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 16 }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
          <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: 280, minWidth: 240, gap: 4 }}><Tx s={20} w={600} lh={1.3}>Contributions</Tx></View>
          <View style={{ flexDirection: 'row', flexShrink: 0, padding: 2, borderRadius: 8, backgroundColor: colors.raised, gap: 2 }}>
            {([['review', `Needs review${waiting ? ` ${waiting}` : ''}`], ['ack', 'Acknowledged'], ['all', 'All']] as const).map(([k, l]) => (
              <Pressable key={k} onPress={() => setTab(k)} accessibilityRole="button" style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6, backgroundColor: tab === k ? colors.surface : 'transparent' }}><Tx s={12.5} w={tab === k ? 500 : 400} tone={tab === k ? 'ink' : 'ink3'}>{l}</Tx></Pressable>
            ))}
          </View>
        </View>
        <Card style={{ overflow: 'hidden' }}>
          <Tx s={13} tone="ink3" style={{ padding: 16, display: waiting === 0 && tab === 'review' ? 'flex' : 'none' }}>Nothing is waiting for review.</Tx>
          {rows.map((m) => <MemberContribs key={m.userId} projectId={project.id} member={m} user={users.find((x) => x.id === m.userId)} review={review} tab={tab} />)}
        </Card>
        <Card pad={16} style={{ gap: 10 }}>
          <Up>History</Up>
          {events.length === 0 ? <Tx s={13} tone="ink2">Nothing has happened yet.</Tx> : events.slice(0, 8).map((e) => (
            <View key={e.id} style={{ flexDirection: 'row', gap: 12 }}><Meta style={{ width: 52 }}>{short(e.createdAt)}</Meta><Tx s={13} style={{ flex: 1 }}>{describeEvent(e, users.find((u) => u.id === e.actorId)?.name)}</Tx></View>
          ))}
        </Card>
        {open.length ? (
          <View style={{ gap: 10 }}>
            <Up>Open roles · {open.length}</Up>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
              {open.map((r) => (
                <Card key={r.id} pad={16} gap={8} style={{ flexGrow: 1, flexBasis: 260, minWidth: 240 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}><Tx s={15} w={600} style={{ flex: 1 }}>{r.title}</Tx><Meta>{r.hoursPerWeek} h/wk</Meta></View>
                  {r.description ? <Tx s={13} tone="ink2" numberOfLines={3}>{r.description}</Tx> : null}
                  {r.skills.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{r.skills.slice(0, 5).map((k) => <Chip key={k} tone="flat">{k}</Chip>)}</View> : null}
                  {isOwner ? <View style={{ flexDirection: 'row' }}><Btn size="sm" onPress={() => router.push('/requests')}>See applicants</Btn></View> : null}
                </Card>
              ))}
            </View>
          </View>
        ) : null}
      </View>
    </View>
  );
}

function MemberContribs({ projectId, member, user, review, tab }: { projectId: string; member: PulseMember; user?: User; review: ReviewContext; tab: 'review' | 'ack' | 'all' }) {
  const q = useCheckinHistory(projectId, member.userId, true);
  const recs = (q.data ?? []).filter((r) => r.kind === 'completed' && (tab === 'all' || (tab === 'review' ? r.reviewStatus === 'pending' : r.reviewStatus === 'acknowledged')));
  if (!recs.length) return null;
  return (
    <View style={{ padding: 16, gap: 8, borderBottomWidth: 1, borderBottomColor: colors.line }}>
      <Tx s={14} w={600}>{user?.name ?? 'Teammate'}</Tx>
      {recs.map((r) => <RecordCard key={r.id} projectId={projectId} contributorId={member.userId} r={r} review={review} />)}
    </View>
  );
}

/** Team and Contributions reuse the real roster / review components (so every action and rule stays the same), under the design's page title. */
function Pass({ title, sub, slot }: { title: string; sub: string; slot: ReactNode }) {
  return <View className="gap-5"><PageTitle title={title} sub={sub} />{slot}</View>;
}

export function WorkspaceViews(props: Props) {
  if (props.view === 'board') return <Board {...props} />;
  if (props.view === 'roadmap') return <Roadmap {...props} />;
  if (props.view === 'team') return <TeamPage {...props} />;
  if (props.view === 'notes') return <NotesPage project={props.project} users={props.users} meId={props.meId} isOwner={props.isOwner} />;
  return <Pass title="Contributions" sub="A teammate, never the contributor, acknowledges or asks for clarification. Every action is kept." slot={props.contributionSlot} />;
}
