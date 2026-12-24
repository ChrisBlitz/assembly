import { View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { buildTimeline } from '@/lib/planTimeline';
import { roadmapWeek } from '@/lib/roadmapPlan';
import { colors } from '@/theme';
import type { Project } from '@/types';

const FILL = { done: colors.live, current: colors.ink, late: colors.danger, planned: colors.line } as const;
const WORD = { done: 'Done', current: 'In progress', late: 'Running late', planned: 'Planned' } as const;

/** The whole plan on one line: each milestone as a bar across the weeks, with a marker for today and a flag at the end once shipped. */
export function TimelineStrip({ project }: { project: Project }) {
  const rw = roadmapWeek(project);
  const t = buildTimeline(project.milestones, rw ? rw.week : null, project.roadmapWeeks, !!project.shippedAt);
  if (!t.bars.length) return null;
  return (
    <View accessibilityLabel="Project timeline" style={{ gap: 8, borderWidth: 1, borderColor: colors.line, borderRadius: 16, backgroundColor: colors.surface, padding: 16 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text variant="strong" className="text-[14.5px]">Timeline</Text>
        <Text variant="caption" className="text-[12px]">{t.shipped ? 'Shipped' : rw ? `Week ${rw.week} of ${t.weeks}` : `${t.weeks} weeks planned`}</Text>
      </View>
      {t.bars.map((b) => (
        <View key={b.id} accessibilityLabel={`${b.title}: weeks ${b.start} to ${b.end}, ${WORD[b.state]}`} style={{ gap: 3 }}>
          <Text variant="caption" className="text-[12px]" numberOfLines={1}>{b.title}</Text>
          <View style={{ height: 10, borderRadius: 5, backgroundColor: colors.bg, overflow: 'hidden' }}>
            <View style={{ position: 'absolute', left: `${b.leftPct}%`, width: `${b.widthPct}%`, top: 0, bottom: 0, borderRadius: 5, backgroundColor: FILL[b.state] }} />
            {t.nowPct !== null ? <View style={{ position: 'absolute', left: `${t.nowPct}%`, top: 0, bottom: 0, width: 2, backgroundColor: colors.mute }} /> : null}
          </View>
        </View>
      ))}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        {(['done', 'current', 'late', 'planned'] as const).map((k) => (
          <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}><View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: FILL[k] }} /><Text variant="caption" className="text-[11.5px]">{WORD[k]}</Text></View>
        ))}
      </View>
    </View>
  );
}
