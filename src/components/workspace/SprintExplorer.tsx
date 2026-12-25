import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Avatar } from '@/components/ui/Avatar';
import { TaskSheet, type TaskTarget } from '@/components/roadmap/TaskSheet';
import { Card, Chip, Meta, Tx } from '@/components/web/ui';
import { sprintClock } from '@/lib/sprint';
import { TASK_STATUS, useSprintPlans, useSprintReviews, type TaskCtx } from '@/lib/roadmapPlan';
import { COLUMNS, currentSprint, plannedTasks, sprintProgress, sprintState, type SprintState } from '@/lib/sprintBoard';
import { colors } from '@/theme';
import { WEB_EXTRA } from '@/theme/webTokens';
import type { Project, Task, TaskStatus, User } from '@/types';

type Tab = 'all' | TaskStatus;
const short = (iso?: string) => (iso ? new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '');

/**
 * Overview: pick ONE sprint and see its goal, dates, progress and tasks, split into tabs so nothing needs scrolling.
 * Everyone sees the released sprints (the running one and finished ones). The founder also sees the sprints still being planned.
 */
export function SprintExplorer({ project, allTasks, users, ctx, isOwner, onChanged }: { project: Project; allTasks: Task[]; users: User[]; ctx: TaskCtx; isOwner: boolean; onChanged: () => Promise<unknown> }) {
  const cur = currentSprint(project); const state0 = sprintState(project);
  const highest = Math.max(cur, ...allTasks.map((t) => t.sprintNo ?? cur));
  const numbers = Array.from({ length: Math.max(1, isOwner ? highest : cur) }, (_, i) => i + 1);
  const [n, setN] = useState(cur); const [tab, setTab] = useState<Tab>('all'); const [target, setTarget] = useState<TaskTarget | null>(null);
  const plans = useSprintPlans(project.id); const reviews = useSprintReviews(project.id);
  const stateOf = (k: number): SprintState | 'planned' => (k > cur || state0 === 'not_started' ? 'planned' : k < cur ? 'completed' : state0);
  const st = stateOf(n); const plan = (plans.data ?? []).find((p) => p.sprintNo === n); const review = (reviews.data ?? []).find((r) => r.number === n);
  const tasks = plannedTasks(allTasks, n, project); const g = sprintProgress(tasks);
  const clock = st === 'active' || (st === 'completed' && n === cur) ? sprintClock(project) : null;
  const shown = tasks.filter((t) => tab === 'all' || t.status === tab);
  const label = (k: number) => `Phase ${String(k).padStart(2, '0')}`;
  const stateWord = st === 'planned' ? 'Draft' : st === 'completed' ? 'Completed' : 'Active';
  const tabs: { key: Tab; label: string; count: number }[] = [{ key: 'all', label: 'All', count: g.total }, ...COLUMNS.map((c) => ({ key: c.key as Tab, label: c.label, count: g[c.key as 'todo'] }))];
  return (
    <Card pad={18} gap={14}>
      <View accessibilityRole={'tablist' as never} style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        {numbers.map((k) => <Chip key={k} tone={n === k ? 'or' : 'default'} onPress={() => { setN(k); setTab('all'); }}>{`${label(k)}${k === cur && state0 !== 'not_started' ? ' · now' : ''}`}</Chip>)}
      </View>

      <View style={{ gap: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <Tx s={17} w={600}>{label(n)}{plan?.name ? ` — ${plan.name}` : ''}</Tx><Meta tone="ink2">{stateWord}</Meta>
        </View>
        {plan?.objective ? <Tx s={13.5} tone="ink2">{plan.objective}</Tx> : null}
        <Meta>{clock ? `${short(clock.startsOn)} – ${short(clock.endsOn)} · day ${clock.day} of ${clock.total}` : plan?.startsOn ? `${short(plan.startsOn)}${plan.endsOn ? ` – ${short(plan.endsOn)}` : ''}` : st === 'planned' ? 'Not released yet' : review ? `Finished ${short(review.endedAt)}` : ''}</Meta>
      </View>

      {g.total ? (
        <View style={{ gap: 6 }}>
          <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: g.pct }} style={{ height: 6, borderRadius: 3, backgroundColor: WEB_EXTRA.sunken, overflow: 'hidden' }}><View style={{ width: `${g.pct}%`, height: 6, backgroundColor: colors.live }} /></View>
          <Meta>{g.done} of {g.total} completed · {g.doing} in progress · {g.review} in review</Meta>
        </View>
      ) : null}
      {st === 'completed' && review?.review ? <Tx s={13} tone="ink2">“{review.review}”</Tx> : null}

      <View accessibilityRole={'tablist' as never} style={{ flexDirection: 'row', gap: 4, flexWrap: 'wrap', borderBottomWidth: 1, borderBottomColor: colors.line }}>
        {tabs.map((t) => (
          <Pressable key={t.key} accessibilityRole="tab" aria-selected={tab === t.key} onPress={() => setTab(t.key)} style={{ paddingHorizontal: 10, paddingVertical: 8, borderBottomWidth: 2, borderBottomColor: tab === t.key ? colors.ink : 'transparent', marginBottom: -1 }}>
            <Tx s={13} w={tab === t.key ? 600 : 400} tone={tab === t.key ? 'ink' : 'ink3'}>{t.label} {t.count}</Tx>
          </Pressable>
        ))}
      </View>

      {shown.length === 0 ? <Tx s={13.5} tone="ink3">{g.total === 0 ? (isOwner && st === 'planned' ? 'No tasks yet. Add them from the board’s Plan tab.' : 'No tasks in this phase.') : 'Nothing here.'}</Tx> : (
        <View>
          {shown.map((t, i) => {
            const u = users.find((x) => x.id === t.assigneeId);
            return (
              <Pressable key={t.id} accessibilityRole="button" accessibilityLabel={`Phase task ${t.title}`} onPress={() => setTarget({ kind: 'open', task: t })}
                style={({ hovered }: { hovered?: boolean }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, borderTopWidth: i ? 1 : 0, borderTopColor: colors.line, backgroundColor: hovered ? WEB_EXTRA.sunken : 'transparent' } as never)}>
                <Tx s={13.5} w={500} style={{ flex: 1 }} numberOfLines={1}>{t.title}</Tx>
                {t.blocked && t.status !== 'done' ? <Chip tone="red">Blocked</Chip> : null}
                {t.dueOn && t.status !== 'done' ? <Meta>{short(t.dueOn)}</Meta> : null}
                {u ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Avatar user={u} size={20} /><Meta>{u.id === ctx.meId ? 'You' : u.name.split(' ')[0]}</Meta></View> : <Meta>Unassigned</Meta>}
                <Chip tone={t.status === 'done' ? 'shp' : t.status === 'doing' ? 'bld' : 'idea'}>{TASK_STATUS[t.status].label}</Chip>
              </Pressable>
            );
          })}
        </View>
      )}
      <TaskSheet key={target?.kind === 'open' ? target.task.id : 'none'} projectId={project.id} target={target} team={project.team.map((m) => users.find((u) => u.id === m.userId)).filter((u): u is User => !!u)} milestones={project.milestones} ctx={ctx} sprintState={st === 'planned' ? 'not_started' : st} onClose={() => setTarget(null)} onChanged={onChanged} />
    </Card>
  );
}
