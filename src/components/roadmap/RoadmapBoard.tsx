import { TimelineStrip } from '@/components/roadmap/TimelineStrip';
import { CopilotTasks } from '@/components/workspace/CopilotTasks';
import { AlertTriangle, ArrowDown, ArrowUp, Check, Pencil, Plus } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { Alert } from '@/lib/alert';
import { Avatar } from '@/components/ui/Avatar';
import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import { MilestoneSheet, type MilestoneTarget } from '@/components/roadmap/MilestoneSheet';
import { TaskSheet, type TaskTarget } from '@/components/roadmap/TaskSheet';
import { endLabel } from '@/lib/blueprint';
import { friendlyMessage } from '@/lib/errors';
import { select, success, warn } from '@/lib/haptics';
import { HEALTH_LABEL, TASK_STATUS, isOverdue, milestoneProgress, move, reorderMilestones, roadmapHealth, weeksLabel, type TaskCtx } from '@/lib/roadmapPlan';
import { setChecklistItem } from '@/lib/sprint';
import { colors } from '@/theme';
import type { Milestone, Project, Task, User } from '@/types';

import { pick } from '@/theme/scheme';
/**
 * The roadmap: the founder's milestones in order, each with its tasks (To Do → In Progress → In Review → Done), deadlines, owners,
 * blockers and overdue work. Assembly tracks the progress; the founder shapes the plan; the team moves their own tasks.
 */
export function RoadmapBoard({ project, tasks, users, ctx, onChanged }: { project: Project; tasks: Task[]; users: User[]; ctx: TaskCtx; onChanged: () => Promise<unknown> }) {
  const isOwner = ctx.meId === ctx.ownerId;
  const [taskTarget, setTaskTarget] = useState<TaskTarget | null>(null);
  const [msTarget, setMsTarget] = useState<MilestoneTarget | null>(null);
  const [busy, setBusy] = useState(false);
  const ms = [...project.milestones].sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
  const team = project.team.map((t) => users.find((u) => u.id === t.userId)).filter((u): u is User => !!u);
  const health = roadmapHealth(project, tasks);
  const weeks = Math.max(project.roadmapWeeks ?? 0, ...ms.map((m) => m.endWeek ?? 0), 4);
  const loose = tasks.filter((t) => !t.milestoneId || !ms.some((m) => m.id === t.milestoneId));
  const name = (id?: string) => (id === ctx.meId ? 'You' : users.find((u) => u.id === id)?.name.split(' ')[0]);

  const reorder = async (i: number, dir: -1 | 1) => {
    if (busy) return; select(); setBusy(true);
    try { await reorderMilestones(move(ms, i, dir).map((m) => m.id)); await onChanged(); } catch (e) { warn(); Alert.alert('Couldn’t reorder', friendlyMessage(e)); } finally { setBusy(false); }
  };
  const tick = async (m: Milestone) => {
    try { await setChecklistItem(m.id, !m.done); await onChanged(); if (!m.done) success(); } catch (e) { warn(); Alert.alert('Couldn’t update it', friendlyMessage(e)); }
  };
  const h = HEALTH_LABEL[health.status];

  const taskRow = (t: Task) => {
    const st = TASK_STATUS[t.status]; const late = isOverdue(t.dueOn, t.status === 'done');
    return (
      <PressableScale key={t.id} onPress={() => setTaskTarget({ kind: 'open', task: t })} haptic={false} to={0.99} accessibilityLabel={`Task ${t.title}`}>
        <View className="flex-row items-center gap-2.5 border-t border-line py-2.5">
          <View style={{ borderColor: `${st.color}66`, backgroundColor: `${st.color}1A` }} className="min-w-[78px] items-center rounded-full border px-2 py-0.5"><Text variant="caption" style={{ color: st.color }} className="text-[12px] font-semibold">{st.label}</Text></View>
          <View className="flex-1">
            <Text variant="soft" className={`text-[14px] leading-[19px] ${t.status === 'done' ? 'text-faint line-through' : ''}`} numberOfLines={2}>{t.title}</Text>
            {t.blocked || late ? <Text variant="caption" className="text-[12px]" style={{ color: t.blocked ? colors.idea : colors.danger }}>{t.blocked ? `Blocked: ${t.blockedReason}` : `Overdue · was due ${endLabel(t.dueOn!.slice(0, 10))}`}</Text> : t.dueOn && t.status !== 'done' ? <Text variant="caption" className="text-[12px]">Due {endLabel(t.dueOn.slice(0, 10))}</Text> : null}
          </View>
          {t.assigneeId ? <Text variant="caption" className="text-[12px]">{name(t.assigneeId)}</Text> : <Text variant="caption" className="text-[12px] text-faint">Unassigned</Text>}
        </View>
      </PressableScale>
    );
  };

  return (
    <View className="gap-4">
      <View className="flex-row items-baseline justify-between">
        <Text variant="section">Roadmap</Text>
        <View accessibilityLabel={`Roadmap health: ${h.label}`} style={{ borderColor: `${h.color}66`, backgroundColor: `${h.color}1A` }} className="rounded-full border px-2.5 py-0.5"><Text variant="caption" style={{ color: h.color }} className="text-[12px] font-semibold">{h.label}</Text></View>
      </View>
      <Text variant="meta" className="text-[13px]">
        {health.milestonesDone} of {health.milestones} milestones · {health.tasksDone} of {health.tasks} tasks done{health.overdueTasks ? ` · ${health.overdueTasks} overdue` : ''}{health.blockedTasks ? ` · ${health.blockedTasks} blocked` : ''}{health.lateMilestones ? ` · ${health.lateMilestones} milestone${health.lateMilestones === 1 ? '' : 's'} past deadline` : ''}
      </Text>

      <TimelineStrip project={project} />

      {ms.length === 0 ? <View className="rounded-[18px] border border-dashed border-line p-5"><Text variant="meta" className="text-[13.5px] leading-[19px]">{project.sprintStartedAt ? 'No milestones yet.' : 'No roadmap yet. If you don’t add one, a plain four-step roadmap is created when you start Sprint 1.'}</Text></View> : null}

      {ms.map((m, i) => {
        const p = milestoneProgress(m, tasks); const mine = tasks.filter((t) => t.milestoneId === m.id); const owner = users.find((u) => u.id === m.assigneeId);
        const current = health.current?.id === m.id;
        return (
          <View key={m.id} accessibilityLabel={`Milestone ${m.title}`} className={`gap-2 rounded-[16px] border bg-surface p-4 ${current ? 'border-ink/20' : 'border-line'}`}>
            <View className="flex-row items-start gap-3">
              <PressableScale onPress={() => tick(m)} disabled={p.total > 0 || !(isOwner || m.assigneeId === ctx.meId)} hitSlop={8} to={0.9} haptic={false} accessibilityLabel={`${m.done ? 'Untick' : 'Tick'} ${m.title}`}>
                <View className={`mt-0.5 h-7 w-7 items-center justify-center rounded-lg border ${m.done ? 'border-live bg-live' : 'border-line'}`}>{m.done ? <Check size={16} color={colors.onInk} strokeWidth={3} /> : <Text variant="strong" className="text-[12.5px] text-mute">{i + 1}</Text>}</View>
              </PressableScale>
              <View className="flex-1">
                <Text variant="strong" className={`text-[15.5px] ${m.done ? 'text-faint' : ''}`}>{m.title}</Text>
                <Text variant="caption" className="text-[12px]" style={p.late ? { color: colors.danger } : undefined}>
                  {[weeksLabel(m.startWeek, m.endWeek), m.targetOn ? `${p.late ? 'was due' : 'due'} ${endLabel(m.targetOn.slice(0, 10))}` : '', current && !m.done ? 'Current' : ''].filter(Boolean).join(' · ')}
                </Text>
              </View>
              {owner ? <View className="flex-row items-center gap-1.5"><Avatar user={owner} size={22} /><Text variant="caption" className="text-[12px]">{name(owner.id)}</Text></View> : null}
              {isOwner ? (
                <View className="flex-row items-center gap-2.5">
                  <PressableScale onPress={() => reorder(i, -1)} disabled={i === 0 || busy} hitSlop={6} haptic={false} accessibilityLabel={`Move ${m.title} up`}><ArrowUp size={16} color={i === 0 ? colors.faint : colors.mute} /></PressableScale>
                  <PressableScale onPress={() => reorder(i, 1)} disabled={i === ms.length - 1 || busy} hitSlop={6} haptic={false} accessibilityLabel={`Move ${m.title} down`}><ArrowDown size={16} color={i === ms.length - 1 ? colors.faint : colors.mute} /></PressableScale>
                  <PressableScale onPress={() => setMsTarget({ kind: 'edit', milestone: m })} hitSlop={6} haptic={false} accessibilityLabel={`Edit ${m.title}`}><Pencil size={15} color={colors.ink} /></PressableScale>
                </View>
              ) : null}
            </View>
            {m.details ? <Text variant="caption" className="text-[13px] leading-[18px]">{m.details}</Text> : null}
            {p.total ? (
              <View className="gap-1">
                <View className="h-1.5 overflow-hidden rounded-full bg-line"><View style={{ width: `${Math.round(p.pct * 100)}%` }} className="h-1.5 rounded-full bg-ink" /></View>
                <Text variant="caption" className="text-[12px]">{p.done}/{p.total} tasks done{p.review ? ` · ${p.review} in review` : ''}{p.blocked ? ` · ${p.blocked} blocked` : ''}{p.overdue ? ` · ${p.overdue} overdue` : ''}</Text>
              </View>
            ) : null}
            {p.blocked || p.overdue ? <View className="flex-row items-center gap-1.5"><AlertTriangle size={13} color={pick('#B45309', '#E8A040')} /><Text variant="caption" className="text-[12px] text-idea">Needs attention</Text></View> : null}
            {mine.map(taskRow)}
            {isOwner ? <PressableScale onPress={() => setTaskTarget({ kind: 'new', milestoneId: m.id })} hitSlop={8} haptic={false} accessibilityLabel={`Add a task to ${m.title}`}><View className="mt-1 flex-row items-center gap-2"><Plus size={15} color={colors.ink} /><Text variant="strong" className="text-[13.5px] text-ink">Add a task</Text></View></PressableScale> : null}
            {isOwner ? <CopilotTasks projectId={project.id} milestoneId={m.id} onChanged={onChanged} /> : null}
          </View>
        );
      })}

      {loose.length ? <View className="rounded-[16px] border border-line bg-surface p-4"><Text variant="strong" className="text-[15px]">Other tasks</Text>{loose.map(taskRow)}</View> : null}
      {isOwner ? (
        <PressableScale onPress={() => setMsTarget({ kind: 'new', position: ms.length, startWeek: Math.min(weeks, (ms[ms.length - 1]?.endWeek ?? 0) + 1) })} to={0.985} accessibilityLabel="Add a milestone">
          <View className="h-[46px] flex-row items-center justify-center gap-2 rounded-2xl border border-dashed border-line"><Plus size={16} color={colors.ink} /><Text variant="strong" className="text-[14px] text-ink">Add a milestone</Text></View>
        </PressableScale>
      ) : null}

      <TaskSheet key={taskTarget ? (taskTarget.kind === 'open' ? `t${taskTarget.task.id}` : `n${taskTarget.milestoneId}`) : 'task-none'} projectId={project.id} target={taskTarget} team={team} milestones={ms} ctx={ctx} onClose={() => setTaskTarget(null)} onChanged={onChanged} />
      {isOwner ? <MilestoneSheet key={msTarget ? (msTarget.kind === 'edit' ? `e${msTarget.milestone.id}` : `n${msTarget.position}`) : 'milestone-none'} projectId={project.id} target={msTarget} team={team} weeks={weeks} onClose={() => setMsTarget(null)} onChanged={onChanged} /> : null}
    </View>
  );
}
