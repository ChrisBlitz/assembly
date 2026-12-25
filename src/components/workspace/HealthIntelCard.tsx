import { releasedTasks } from '@/lib/sprintBoard';
import { AlertTriangle } from 'lucide-react-native';
import { useMemo } from 'react';
import { View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { HEALTH_LEVEL_LABEL, projectHealthIntel, type HealthLevel } from '@/lib/healthIntel';
import { useSprintReviews, useTasks } from '@/lib/roadmapPlan';
import { usePulseStatus } from '@/lib/sprint';
import { useStore } from '@/lib/store';
import { colors } from '@/theme';
import type { Project } from '@/types';

import { WEB_EXTRA } from '@/theme/webTokens';
import { pick } from '@/theme/scheme';
const TONE: Record<HealthLevel, { dot: string; bg: string }> = {
  on_track: { dot: colors.live, bg: colors.liveSoft },
  watch: { dot: WEB_EXTRA.dotBuilding, bg: colors.warnSoft },
  needs_attention: { dot: colors.danger, bg: pick('#FBE8E5', '#3A1D19') },
};

function Stat({ value, label, alert }: { value: string; label: string; alert?: boolean }) {
  return (
    <View className="min-w-[88px] flex-1 gap-0.5 rounded-xl bg-bg px-3 py-2.5">
      <Text variant="strong" className={`text-[18px] font-semibold ${alert ? 'text-danger' : ''}`}>{value}</Text>
      <Text variant="caption" className="text-[12px]">{label}</Text>
    </View>
  );
}

/**
 * Project health, measured from the team's own records: finished tasks and phases, open blockers, overdue work,
 * contributions waiting for review, who is checking in, and the tasks finished in each sprint. The level follows fixed
 * rules (lib/healthIntel.ts); each risk comes with the obvious next step. Nothing here is a model's guess.
 */
export function HealthIntelCard({ project, meId }: { project: Project; meId: string }) {
  const member = project.team.some((t) => t.userId === meId);
  const tasks = releasedTasks(useTasks(project.id, member).data ?? [], project);
  const pulse = usePulseStatus(project.id, member).data ?? [];
  const reviews = useSprintReviews(project.id, member).data ?? [];
  const users = useStore((s) => s.users);
  const h = useMemo(() => projectHealthIntel({ project, tasks, pulse, reviews }), [project, tasks, pulse, reviews]);
  if (!member) return null;
  const tone = TONE[h.level];
  const max = Math.max(1, ...h.sprintTrend.map((t) => t.done));
  const name = (id: string) => users.find((u) => u.id === id)?.name.split(' ')[0] ?? 'Someone';

  return (
    <View className="gap-3.5 rounded-[18px] border border-line bg-surface p-4" accessibilityLabel={`Project health: ${HEALTH_LEVEL_LABEL[h.level]}, ${h.progressPct}% of planned work done`}>
      <View className="flex-row items-center justify-between">
        <Text variant="label">Project health</Text>
        <View style={{ backgroundColor: tone.bg }} className="flex-row items-center gap-1.5 rounded-full px-2.5 py-1">
          <View style={{ backgroundColor: tone.dot }} className="h-2 w-2 rounded-full" />
          <Text variant="strong" className="text-[12.5px] font-semibold">{HEALTH_LEVEL_LABEL[h.level]}</Text>
        </View>
      </View>
      <View className="flex-row items-end gap-2">
        <Text variant="display" className="text-[34px] leading-[38px]">{h.progressPct}%</Text>
        <Text variant="caption" className="mb-1.5 text-[13px]">of planned work finished</Text>
      </View>
      <View className="flex-row flex-wrap gap-2">
        <Stat value={`${h.milestones.done} / ${h.milestones.total}`} label="Phases done" />
        <Stat value={`${h.tasks.done} / ${h.tasks.total}`} label="Tasks done" />
        <Stat value={String(h.openBlockers)} label="Open blockers" alert={h.openBlockers > 0} />
        <Stat value={String(h.overdueTasks)} label="Overdue tasks" alert={h.overdueTasks > 0} />
        <Stat value={String(h.unreviewed)} label="Awaiting review" />
        <Stat value={`${h.participation.active} / ${h.participation.total}`} label="Checking in" />
      </View>
      {h.sprintTrend.length > 0 ? (
        <View className="gap-1.5">
          <Text variant="caption" className="text-[12px]">Tasks finished per phase</Text>
          <View className="h-14 flex-row items-end gap-2 self-start">
            {h.sprintTrend.map((t) => (
              <View key={t.sprint} className="flex-1 items-center gap-1" accessibilityLabel={`Phase ${t.sprint}: ${t.done} tasks finished`}>
                <Text variant="caption" className="text-[11px]">{t.done}</Text>
                <View style={{ height: Math.max(4, (t.done / max) * 34) }} className="w-full rounded bg-ink" />
              </View>
            ))}
          </View>
          <View className="flex-row gap-2">{h.sprintTrend.map((t) => <Text key={t.sprint} variant="caption" className="flex-1 text-center text-[11px]">S{t.sprint}</Text>)}</View>
        </View>
      ) : null}
      {h.risks.length > 0 ? (
        <View className="gap-2.5 border-t border-hairline pt-3">
          <Text variant="label">Worth acting on</Text>
          {h.risks.map((r) => (
            <View key={r.key} className="flex-row gap-2.5">
              <View className="pt-0.5"><AlertTriangle size={14} color={r.severity === 'high' ? colors.danger : pick('#B45309', '#E8A040')} /></View>
              <View className="flex-1 gap-0.5">
                <Text variant="strong" className="text-[13.5px] font-medium">{r.key === 'quiet' ? `${h.participation.quiet.map(name).join(', ')} ${h.participation.quiet.length === 1 ? 'has' : 'have'} gone quiet` : r.label}</Text>
                <Text variant="caption" className="text-[12.5px] leading-[17px]">{r.fix}</Text>
              </View>
            </View>
          ))}
        </View>
      ) : <Text variant="caption" className="text-[13px]">No blockers, overdue work or waiting reviews. Nothing to act on.</Text>}
      <Text variant="caption" className="text-[11.5px] leading-[15px]">Counted from your tasks, phases and check-ins. Not a prediction.</Text>
    </View>
  );
}
