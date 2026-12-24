import { Check } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { RoadmapSheet } from '@/components/detail/RoadmapSheet';
import { Button } from '@/components/ui/Button';
import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import { buildRoadmap, useRoadmapProgress, type MilestoneStatus } from '@/lib/roadmap';
import { colors } from '@/theme';
import type { Project, User } from '@/types';

const AMBER = colors.idea;
const STATUS: Record<MilestoneStatus, { label: string; color: string }> = {
  done: { label: 'Done', color: colors.live },
  active: { label: 'In progress', color: colors.ink },
  next: { label: 'Up next', color: colors.ink },
  planned: { label: 'Planned', color: colors.faint },
  waiting: { label: 'Waiting', color: AMBER },
};

/**
 * The project roadmap: where it's headed, what's in progress, what's next and what's waiting on what.
 * Same milestones as always — phases, dates and dependencies are optional extras the owner can add.
 * Progress inside a milestone comes from the tasks linked to it.
 */
export function MilestoneList({ project, canToggle, onToggle, isMember = false, meId, users = [] }: {
  project: Project; canToggle: boolean; onToggle: (id: string, done: boolean) => void;
  isMember?: boolean; meId?: string; users?: User[];
}) {
  const progress = useRoadmapProgress(project.id);
  const [editing, setEditing] = useState(false);
  const ms = project.milestones;
  if (ms.length === 0) {
    return <View className="rounded-[16px] border border-dashed border-line p-5"><Text variant="strong">No milestones yet</Text><Text variant="meta" className="mt-0.5">{canToggle ? 'Add them from Manage Project to give the team a roadmap.' : 'The team hasn’t shared a roadmap yet.'}</Text></View>;
  }

  const road = buildRoadmap(project, progress.data);
  const named = road.phases.some((p) => p.name);

  return (
    <View className="gap-5">
      <View className="rounded-[16px] border border-line bg-surface p-4">
        <Text variant="caption" className="text-[12px] uppercase tracking-wide">Goal</Text>
        <Text variant="strong" className="mt-1 text-[15px] leading-[21px]">{road.goal}</Text>
        <View className="mb-1.5 mt-3.5 h-2 overflow-hidden rounded-full bg-line"><View style={{ width: `${Math.round(road.overallPct * 100)}%` }} className="h-2 rounded-full bg-ink" /></View>
        <View className="flex-row items-center justify-between">
          <Text variant="caption" className="text-[12.5px]">{road.doneCount} of {road.total} milestones</Text>
          {road.nextUp ? <Text variant="caption" className="ml-3 flex-1 text-right text-[12.5px]" numberOfLines={1}>{road.nextUp.status === 'active' ? 'Now' : 'Next'}: {road.nextUp.milestone.title}</Text> : null}
        </View>
        {canToggle ? <View className="mt-3.5 self-start"><Button label="Edit roadmap" variant="secondary" size="sm" onPress={() => setEditing(true)} /></View> : null}
      </View>

      {road.phases.map((phase, pi) => (
        <View key={phase.name || `p${pi}`}>
          {named ? <Text variant="label" className="mb-3">{phase.name || 'Other'}</Text> : null}
          {phase.items.map((it, i) => {
            const m = it.milestone;
            const st = STATUS[it.status];
            const last = i === phase.items.length - 1;
            return (
              <View key={m.id} className="flex-row gap-3.5">
                <View className="items-center">
                  <PressableScale disabled={!canToggle} onPress={() => onToggle(m.id, !m.done)} hitSlop={8}>
                    <View style={it.status === 'active' ? { borderColor: colors.ink } : undefined} className={`h-6 w-6 items-center justify-center rounded-full border ${m.done ? 'border-live bg-live' : 'border-line bg-bg'}`}>
                      {m.done ? <Check size={14} color={colors.onInk} strokeWidth={3} /> : it.status === 'active' ? <View className="h-2 w-2 rounded-full bg-ink" /> : null}
                    </View>
                  </PressableScale>
                  {!last && <View className={`w-px flex-1 ${m.done ? 'bg-live/40' : 'bg-line'}`} />}
                </View>
                <View className="flex-1 pb-5">
                  <View className="flex-row items-start justify-between gap-3">
                    <Text variant="strong" className={`flex-1 ${m.done ? 'text-mute' : ''}`}>{m.title}</Text>
                    {it.dateLabel ? <Text variant="caption" className={`text-[12.5px] ${it.overdue ? 'font-semibold text-danger' : ''}`}>{it.overdue ? `Overdue · ${it.dateLabel}` : it.dateLabel}</Text> : null}
                  </View>
                  <Text variant="caption" style={{ color: st.color }} className="mt-0.5 text-[12.5px] font-semibold">
                    {st.label}{it.status === 'waiting' && it.waitingOn ? ` · after “${it.waitingOn}”` : ''}{it.total > 0 && !m.done ? ` · ${it.done} of ${it.total} tasks` : ''}
                  </Text>
                  {it.pct !== null && !m.done ? <View className="mt-2 h-1 overflow-hidden rounded-full bg-line"><View style={{ width: `${Math.round(it.pct * 100)}%` }} className="h-1 rounded-full bg-ink/60" /></View> : null}
                </View>
              </View>
            );
          })}
        </View>
      ))}

      {canToggle ? <RoadmapSheet project={project} visible={editing} onClose={() => setEditing(false)} /> : null}
    </View>
  );
}
