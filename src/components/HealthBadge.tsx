import { View } from 'react-native';
import { StatusPill } from '@/components/ui/StatusPill';
import { Text } from '@/components/ui/Text';
import { lastProgress, projectHealth } from '@/lib/health';
import { colors } from '@/theme';
import type { Project } from '@/types';

const DAY = 86_400_000;
const since = (iso: string) => Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / DAY));

/**
 * Health, shown plainly (the calculation in lib/health.ts is unchanged):
 *  - Active: a green dot and "Active".
 *  - At risk: an amber dot and "At risk".
 *  - Inactive: no alarm word, just the fact, muted: "Last activity 12 days ago" (or "Paused" when the team paused it).
 *  - Completed: a green "Shipped" pill.
 * `withReason` adds why, for project pages and dashboards.
 */
export function HealthBadge({ project, withReason }: { project: Parameters<typeof projectHealth>[0]; withReason?: boolean }) {
  const h = projectHealth(project);
  if (h.status === 'completed') return <StatusPill label="Shipped" tone="live" dot accessibilityLabel="Health: shipped" />;
  if (h.status === 'inactive') {
    const text = project.lifecycle === 'dormant' ? 'Paused' : `Last activity ${since(lastProgress(project)) === 1 ? '1 day' : `${since(lastProgress(project))} days`} ago`;
    return (
      <View accessibilityLabel={`Health: inactive. ${h.reason}`} className="self-start">
        <Text variant="caption" className="text-[12px] text-faint">{text}</Text>
      </View>
    );
  }
  const dot = h.status === 'active' ? colors.live : colors.idea;
  return (
    <View accessibilityLabel={`Health: ${h.label}. ${h.reason}`} className="flex-row items-center gap-1.5 self-start">
      <View style={{ backgroundColor: dot }} className="h-1.5 w-1.5 rounded-full" />
      <Text variant="caption" style={{ color: h.status === 'active' ? colors.liveInk : colors.warnInk }} className="text-[12px] font-semibold">{h.label}</Text>
      {withReason ? <Text variant="caption" className="text-[12px]">· {h.reason}</Text> : null}
    </View>
  );
}

export type { Project };
