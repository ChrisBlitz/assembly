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
  view: WorkspaceViewName; project: Project; tasks: Task[]; users: User[]; rows: PulseMember[]; ctx: TaskCtx; meId: string; isOwner: boolean;
  onChanged: () => Promise<unknown>; teamSlot?: ReactNode; contributionSlot?: ReactNode; reviews: { id: string; number: number; startedAt: string; endedAt: string }[];
};

const STATUS_COLOR: Record<string, { bg: string; fg: string; bar: string }> = {
  todo: { bg: WEB_EXTRA.sunken, fg: colors.neutralInk, bar: pick('#C9C3B5', '#4A4741') },
  doing: { bg: colors.warnSoft, fg: colors.warnInk, bar: pick('#E0A21B', '#E8A040') },
  review: { bg: colors.warnSoft, fg: colors.warnInk, bar: pick('#C48F12', '#D99A12') },
  done: { bg: colors.liveSoft, fg: colors.liveInk, bar: pick('#2E9E55', '#5FBF87') },
  blocked: { bg: WEB_EXTRA.dangerSoft, fg: colors.danger, bar: pick('#C93A2C', '#F26D5B') },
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
function ViewSwitch({ project, current }: { project: Project; current: 'Board' | 'List' | 'Roadmap' }) {
  const go = (k: string) => router.navigate((k === 'Roadmap' ? `/workspace/${project.id}?view=roadmap` : k === 'List' ? `/workspace/${project.id}?view=board&mode=list` : `/workspace/${project.id}?view=board`) as never);
  return (
    <View style={{ flexDirection: 'row', padding: 2, borderRadius: 8, backgroundColor: colors.raised, gap: 2 }}>
      {(['Board', 'List', 'Roadmap'] as const).map((m) => (
        <Pressable key={m} onPress={() => go(m)} accessibilityRole="button" style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6, backgroundColor: current === m ? colors.surface : 'transparent' }}><Tx s={12.5} w={current === m ? 500 : 400} tone={current === m ? 'ink' : 'ink3'}>{m}</Tx></Pressable>
      ))}
    </View>
  );
}

function InfoCard({ label, title, sub }: { label: string; title: string; sub: string }) {
  return <Card pad={20} gap={8} style={{ flex: 1 }}><Up>{label}</Up><Tx s={16} w={600} numberOfLines={1}>{title}</Tx><Tx s={13} tone="ink3" numberOfLines={2}>{sub}</Tx></Card>;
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
function Board({ project, tasks, users, rows, ctx, isOwner, onChanged }: Props) {
  const [target, setTarget] = useState<TaskTarget | null>(null);
  // The review panel sits beside the board only when there is room for both; the five status columns need about 900 px.
  const [rowW, setRowW] = useState(0);
  const stacked = rowW > 0 && rowW < 1100;
  const { mode: modeParam } = useGlobalSearchParams<{ mode?: string }>();
  const [mode, setMode] = useState<'By teammate' | 'By status' | 'List'>(modeParam === 'list' ? 'List' : 'By teammate');
  const [seenMode, setSeenMode] = useState(modeParam);
  if (seenMode !== modeParam) { setSeenMode(modeParam); setMode(modeParam === 'list' ? 'List' : 'By teammate'); }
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
      <PageTitle title="Board" chips={<><Chip tone={project.shippedAt ? 'shp' : project.stage === 'idea' ? 'idea' : 'bld'} dot>{project.shippedAt ? 'Shipped' : project.stage === 'idea' ? 'Idea' : 'Building'}</Chip><View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Dot tone="shp" /><Tx s={13} tone="ink2">Active</Tx></View></>}
        sub={clock ? `Sprint ${project.sprintNumber ?? 1} · roadmap week ${roadmapWeek(project)?.week ?? 1}${roadmapWeek(project)?.total ? ` of ${roadmapWeek(project)!.total}` : ''}` : 'Sprint not started'}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={{ flexDirection: 'row', padding: 2, borderRadius: 8, backgroundColor: colors.raised, gap: 2 }}>
            {(['By teammate', 'By status', 'List'] as const).map((m) => (
              <Pressable key={m} onPress={() => setMode(m)} accessibilityRole="button" style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6, backgroundColor: mode === m ? colors.surface : 'transparent' }}><Tx s={12.5} w={mode === m ? 500 : 400} tone={mode === m ? 'ink' : 'ink3'}>{m}</Tx></Pressable>
            ))}
          </View>
          <Btn onPress={() => router.navigate(`/workspace/${project.id}`)}>Weekly check-in</Btn>
          {isOwner && firstOpen ? <Btn kind="primary" icon={<Plus size={14} color={colors.onInk} />} onPress={() => setTarget({ kind: 'new', milestoneId: firstOpen.id })}>New task</Btn> : null}
        </View>
      </PageTitle>
      <View className="flex-row gap-3">
        {me && !me.checkedInNow ? <Tile Icon={Clock} title="Check-in due Sunday" sub="12:00 UTC" /> : <Tile Icon={Clock} title="Weekly check-in" sub={me ? 'You’re checked in' : 'Sundays at 12:00 UTC'} />}
        <Tile Icon={AlertTriangle} title={`${inReview} in review`} sub={inReview ? 'Waiting for a teammate' : 'Nothing waiting'} />
        <Tile Icon={AlertTriangle} tone={blocked.length ? 'danger' : undefined} title={`${blocked.length} blocked ${blocked.length === 1 ? 'task' : 'tasks'}`} sub={blocked[0] ? blocked[0].title : 'Nothing blocked'} />
      </View>
      {clock ? (
        <View className="gap-3 rounded-xl border border-line bg-surface p-4">
          <View className="flex-row items-baseline justify-between gap-3">
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}><Tx s={16} w={600}>Sprint {project.sprintNumber ?? 1}</Tx><Meta>{short(clock.startsOn)} — {short(clock.endsOn)}</Meta></View>
            <Text variant="caption" className="text-[12.5px]">Day {clock.day} of {clock.total} · {done} of {tasks.length} tasks done · {inReview} in review</Text>
          </View>
          <View className="flex-row gap-1">{Array.from({ length: Math.min(clock.total, 30) }, (_, i) => (
            <View key={i} className="h-7 flex-1 items-center justify-center rounded-md" style={{ backgroundColor: i + 1 === clock.day ? colors.ink : i + 1 < clock.day ? colors.raised : 'transparent', borderWidth: i + 1 > clock.day ? 1 : 0, borderColor: colors.line }}>
              <Text variant="caption" style={{ color: i + 1 === clock.day ? colors.onInk : colors.mute }} className="font-mono text-[11px]">{i + 1}</Text>
            </View>
          ))}</View>
        </View>
      ) : null}
      <View onLayout={(e) => setRowW(e.nativeEvent.layout.width)} style={{ flexDirection: stacked ? 'column' : 'row', gap: 20, alignItems: stacked ? 'stretch' : 'flex-start' }}>
      <View style={{ flex: stacked ? undefined : 1, minWidth: 0 }}>
      {mode === 'By status' ? (
        <View style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
          {COLS.map((c) => (
            <View key={c.key} style={{ flex: 1, gap: 8 }}>
              <Up>{c.label} · {tasks.filter((t) => t.status === c.key).length}</Up>
              {tasks.filter((t) => t.status === c.key).map((t) => { const u = team.find((x) => x.id === t.assigneeId); return (
                <PressableScale key={t.id} onPress={() => setTarget({ kind: 'open', task: t })} to={0.99} haptic={false} accessibilityLabel={`Task ${t.title}`}><Card sm pad={12} gap={6}><Tx s={13} w={500}>{t.title}</Tx><View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>{u ? <Avatar user={u} size={20} /> : null}<Tx s={12} tone="ink3">{u ? (u.id === ctx.meId ? 'You' : u.name.split(' ')[0]) : 'Unassigned'}</Tx>{t.dueOn ? <Meta>{short(t.dueOn.slice(0, 10))}</Meta> : null}</View></Card></PressableScale>); })}
            </View>
          ))}
        </View>
      ) : mode === 'List' ? (
        <Card style={{ overflow: 'hidden' }}>
          {tasks.map((t, i) => { const u = team.find((x) => x.id === t.assigneeId); return (
            <PressableScale key={t.id} onPress={() => setTarget({ kind: 'open', task: t })} to={0.995} haptic={false} accessibilityLabel={`Task ${t.title}`}><View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 16, borderTopWidth: i ? 1 : 0, borderTopColor: colors.line }}><Tx s={13} w={500} style={{ flex: 1 }}>{t.title}</Tx>{u ? <Avatar user={u} size={20} /> : null}{t.dueOn ? <Meta>{short(t.dueOn.slice(0, 10))}</Meta> : null}<Chip tone={t.blocked && t.status !== 'done' ? 'red' : t.status === 'done' ? 'shp' : t.status === 'todo' ? 'idea' : 'bld'}>{t.blocked && t.status !== 'done' ? 'Blocked' : TASK_STATUS[t.status].label}</Chip></View></PressableScale>); })}
          {tasks.length === 0 ? <View style={{ padding: 16 }}><Tx s={13} tone="ink3">No tasks yet.</Tx></View> : null}
        </Card>
      ) : (
      <View className="overflow-hidden rounded-xl border border-line bg-surface">
      <ScrollView horizontal showsHorizontalScrollIndicator contentContainerStyle={{ minWidth: '100%' }}>
      <View style={{ flex: 1, minWidth: 700 }}>
        <View style={{ backgroundColor: WEB_EXTRA.sunken }} className="flex-row border-b border-line">
          <View style={{ width: 180 }} className="px-4 py-2.5"><Text variant="label">Teammate</Text></View>
          {COLS.map((c) => <View key={c.key} style={{ minWidth: 0 }} className="flex-1 px-2 py-2.5"><Text variant="label">{c.label}</Text></View>)}
        </View>
        {people.map((p, i) => (
          <View key={p.id} className={`flex-row ${i ? 'border-t border-line' : ''}`}>
            <View style={{ width: 180 }} className="flex-row items-start gap-3 px-4 py-4">
              {p.user ? <Avatar user={p.user} size={30} /> : <View className="h-[30px] w-[30px] rounded-full bg-raised" />}
              <View className="flex-1 gap-0.5">
                <Text variant="strong" className="text-[14px] font-semibold" numberOfLines={1}>{p.user ? (p.id === ctx.meId ? 'You' : p.user.name) : 'Unassigned'}</Text>
                <Text variant="caption" className="text-[12.5px]" numberOfLines={1}>{p.role}</Text>
                {p.health ? <View className="flex-row items-center gap-1.5"><View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: HEALTH[p.health].color }} /><Text variant="caption" className="text-[12px]">{HEALTH[p.health].label}</Text></View> : null}
              </View>
            </View>
            {COLS.map((c) => (
              <View key={c.key} style={{ minWidth: 0 }} className="flex-1 gap-2 p-2">
                {cellTasks(p.id, c.key).map((t) => {
                  const sc = STATUS_COLOR[t.blocked && t.status !== 'done' ? 'blocked' : t.status];
                  return (
                    <PressableScale key={t.id} onPress={() => setTarget({ kind: 'open', task: t })} to={0.99} haptic={false} accessibilityLabel={`Task ${t.title}`}>
                      <View style={{ backgroundColor: t.blocked && t.status !== 'done' ? sc.bg : colors.surface, borderColor: t.blocked && t.status !== 'done' ? pick('#F1C2BC', '#6B2F28') : colors.line }} className="gap-1 rounded-[10px] border px-3 py-2.5">
                        <Text variant="strong" className={`text-[13px] font-medium ${t.status === 'done' ? 'text-faint' : ''}`} numberOfLines={3}>{t.title}</Text>
                        {t.dueOn && t.status !== 'done' ? <Text variant="caption" className="font-mono text-[11.5px]">Due {short(t.dueOn)}</Text> : null}
                        {t.blocked && t.status !== 'done' ? <Text variant="caption" style={{ color: colors.danger }} className="text-[12px]" numberOfLines={2}>{t.blockedReason || 'Blocked'}</Text> : null}
                      </View>
                    </PressableScale>
                  );
                })}
              </View>
            ))}
          </View>
        ))}
      </View>
      </ScrollView>
      </View>
      )}
      </View>
      {target && !stacked ? <TaskSheet docked key={target.kind === 'open' ? target.task.id : `new-${target.milestoneId}`} projectId={project.id} target={target} team={team} milestones={ms} ctx={ctx} onClose={() => setTarget(null)} onChanged={onChanged} /> : <ReviewPanel project={project} users={users} rows={rows} ctx={ctx} stacked={stacked} />}
      </View>
      {stacked ? <TaskSheet key={target ? (target.kind === 'open' ? target.task.id : `new-${target.milestoneId}`) : 'none'} projectId={project.id} target={target} team={team} milestones={ms} ctx={ctx} onClose={() => setTarget(null)} onChanged={onChanged} /> : null}
    </View>
  );
}

/** Right of the board: contributions waiting for you to review (acknowledge or ask to clarify), and what just happened on the project. */
function ReviewPanel({ project, users, rows, ctx, stacked }: { project: Project; users: User[]; rows: PulseMember[]; ctx: TaskCtx; stacked?: boolean }) {
  const waiting = rows.filter((r) => r.userId !== ctx.meId && r.canReview && (r.pendingCount ?? 0) > 0);
  const total = waiting.reduce((n, r) => n + (r.pendingCount ?? 0), 0);
  const events = useTimeline([project.id]).data ?? [];
  const review = { meId: ctx.meId, ownerId: project.ownerId, canReview: true, users };
  return (
    <View style={{ width: stacked ? '100%' : 320, gap: 16 }}>
      <Card pad={16} style={{ gap: 12 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}><Up>Contribution review</Up>{total ? <Chip tone="or">{total} waiting</Chip> : null}</View>
        {waiting.length === 0 ? <Tx s={13} tone="ink2">Nothing is waiting for your review. Only a teammate can review; every action stays in the history.</Tx> : waiting.map((r) => <PendingFor key={r.userId} projectId={project.id} member={r} user={users.find((u) => u.id === r.userId)} review={review} />)}
      </Card>
      <Card pad={16} style={{ gap: 10 }}>
        <Up>History</Up>
        {events.length === 0 ? <Tx s={13} tone="ink2">Nothing has happened yet.</Tx> : events.slice(0, 6).map((e) => (
          <View key={e.id} style={{ flexDirection: 'row', gap: 8 }}><Tx s={13} tone="ink3">✓</Tx><Tx s={13} style={{ flex: 1 }}>{describeEvent(e, users.find((u) => u.id === e.actorId)?.name)}</Tx></View>
        ))}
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
      <PageTitle title="Roadmap" chips={statusChips(project)} sub={`${weeks} weeks from ${wk(0)} · milestones complete automatically when their last task is done`}><ViewSwitch project={project} current="Roadmap" /></PageTitle>
      <View className="overflow-hidden rounded-xl border border-line bg-surface">
        <View className="flex-row border-b border-line" style={{ backgroundColor: WEB_EXTRA.sunken }}>
          <View style={{ width: LABEL }} className="px-4 py-2.5"><Text variant="label">Milestone and task</Text></View>
          <View className="flex-1 flex-row">{Array.from({ length: weeks }, (_, i) => <View key={i} className="flex-1 border-l border-line px-1.5 pb-2" style={{ paddingTop: startIso ? 24 : 8 }}><Text variant="caption" className="font-mono text-[11px]">W{i + 1}</Text><Text variant="caption" className="font-mono text-[10.5px]">{wk(i)}</Text></View>)}</View>
        </View>
        {sprints.length ? (
          <View className="flex-row border-b border-line">
            <View style={{ width: LABEL }} className="px-4 py-2"><Text variant="strong" className="text-[13px]">Sprints</Text></View>
            <View className="flex-1"><View style={{ height: 30 }}>{sprints.map((s) => (
              <View key={s.n} style={{ position: 'absolute', left: `${frac(s.a) * 100}%`, width: `${Math.max(0.02, frac(s.b) - frac(s.a)) * 100}%`, top: 4, height: 22, borderRadius: 6, backgroundColor: (s as { now?: boolean }).now ? colors.ink : colors.raised, justifyContent: 'center', paddingLeft: 8 }}>
                <Text variant="strong" style={{ color: (s as { now?: boolean }).now ? colors.onInk : colors.mute }} className="font-mono text-[11.5px]">S{s.n}</Text>
              </View>))}</View></View>
          </View>
        ) : null}
        {ms.length === 0 ? <View className="p-6"><Text variant="caption" className="text-[13px]">No milestones yet.</Text></View> : null}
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
      <View className="flex-row gap-3">
        <InfoCard label="Now" title={clock ? `Sprint ${project.sprintNumber ?? 1} · day ${clock.day} of ${clock.total}` : 'Sprint not started'} sub={rw ? `Roadmap week ${rw.week}${rw.total ? ` of ${rw.total}` : ''}` : 'Starts when the founder starts it'} />
        <InfoCard label="Sprint review" title={clock ? short(clock.endsOn) : 'Not scheduled'} sub="What shipped, what slipped, one change for the next sprint" />
        <InfoCard label="Consecutive sprints" title={`${project.sprintNumber ?? 1} ${(project.sprintNumber ?? 1) === 1 ? 'sprint' : 'in a row'}`} sub="Each sprint starts after a short review" />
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
          <Tx s={13} tone="ink3">Consistency from Sunday check-ins. {checked} of {rows.length} checked in this week.</Tx>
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
        <Sunk style={{ padding: 16 }}><Tx s={13} tone="ink2" lh={1.5}>Status follows check-ins and linked work, not hours online. Only the founder sees nudge and reinstate actions.</Tx></Sunk>
        {isOwner ? <InvitePanel project={project} users={users} meId={ctx.meId} /> : null}
        {open.length ? <View style={{ gap: 10 }}><Up>Open roles</Up>{open.map((r) => (
          <Card key={r.id} pad={14} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View style={{ gap: 2 }}><Tx s={14} w={500}>{r.title}</Tx><Meta>{r.hoursPerWeek} h/wk</Meta></View>
            {isOwner ? <Btn kind="primary" size="sm" onPress={() => router.push('/requests')}>Review</Btn> : null}
          </Card>))}</View> : null}
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 16 }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
          <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: 280, minWidth: 240, gap: 4 }}><Tx s={20} w={600} lh={1.3}>Contributions</Tx><Tx s={13} tone="ink3">A teammate, never the contributor, acknowledges or asks for clarification. Every action stays in the history.</Tx></View>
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
