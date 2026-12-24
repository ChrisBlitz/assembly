import { View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { weeksLabel, type MilestoneDraft } from '@/lib/roadmapPlan';
import { timelineEdges } from '@/lib/timelineEdges';
import { colors } from '@/theme';
import { WEB_EXTRA } from '@/theme/webTokens';

/** The roadmap at a glance: one bar for the whole timeline with each milestone laid out by the weeks it covers. */
export function SprintTimeline({ drafts, weeks }: { drafts: MilestoneDraft[]; weeks: number }) {
  const W = Math.max(1, weeks);
  const edges = timelineEdges(drafts, W);
  const summary = drafts.length ? `${drafts.length} milestone${drafts.length === 1 ? '' : 's'} over ${W} week${W === 1 ? '' : 's'}: ${drafts.map((d) => `${d.title.trim() || 'Untitled'} (${weeksLabel(d.startWeek, d.endWeek)})`).join(', ')}` : 'No milestones yet';
  const byKey = new Map(drafts.map((d) => [d.key, d]));
  return (
    <View accessible accessibilityLabel={summary} style={{ gap: 14 }}>
      <View>
        <View style={{ height: 22 }}>
          {edges.map((e, i) => <Text key={e.key} variant="strong" className="font-mono" style={{ position: 'absolute', left: `${e.left * 100}%`, fontSize: 12, color: colors.ink, paddingLeft: 2 }}>{i + 1}</Text>)}
        </View>
        <View style={{ height: 10 }}>
          {edges.map((e) => (
            <View key={e.key} style={{ position: 'absolute', top: 0, bottom: 0, left: `${e.left * 100}%`, width: `${(e.right - e.left) * 100}%`, paddingRight: 3 }}>
              <View style={{ flex: 1, borderRadius: 5, backgroundColor: colors.ink }} />
            </View>
          ))}
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 }}>
          <Text variant="caption" className="font-mono" style={{ fontSize: 11.5 }}>Week 1</Text>
          <Text variant="caption" className="font-mono" style={{ fontSize: 11.5 }}>Week {W}</Text>
        </View>
      </View>
      <View style={{ gap: 8 }}>
        {edges.map((e, i) => {
          const d = byKey.get(e.key);
          return (
            <View key={e.key} style={{ flexDirection: 'row', alignItems: 'baseline', gap: 12 }}>
              <Text variant="strong" className="font-mono" style={{ fontSize: 12, width: 18 }}>{i + 1}</Text>
              <Text variant="strong" style={{ fontSize: 14.5, flex: 1 }} numberOfLines={1}>{e.title}</Text>
              {d ? <Text variant="caption" className="font-mono" style={{ fontSize: 12 }}>{weeksLabel(d.startWeek, d.endWeek)}</Text> : null}
            </View>
          );
        })}
      </View>
    </View>
  );
}
