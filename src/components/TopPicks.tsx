import { ExpandPress } from '@/components/ui/ExpandPress';
import { Sparkles } from 'lucide-react-native';
import { ScrollView, View } from 'react-native';
import { CoverArt } from '@/components/ui/CoverArt';
import { StageBadge } from '@/components/ui/StageBadge';
import { Text } from '@/components/ui/Text';
import { activityLabel } from '@/lib/momentum';
import { colors } from '@/theme';
import type { Project } from '@/types';

export interface Pick { project: Project; label?: string; reason?: string }

const CARD_W = 256;

/** Horizontal strip of the best few projects, shown first so a new user sees value immediately. */
export function TopPicks({ title, subtitle, picks, personalised }: { title: string; subtitle: string; picks: Pick[]; personalised: boolean }) {
  return (
    <View className="gap-3">
      <View>
        <View className="flex-row items-center gap-2">
          {personalised ? <Sparkles size={16} color={colors.accent} /> : null}
          <Text variant="section">{title}</Text>
        </View>
        <Text variant="meta" className="mt-0.5">{subtitle}</Text>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} snapToInterval={CARD_W + 12} decelerationRate="fast"
        style={{ marginHorizontal: -20 }} contentContainerStyle={{ paddingHorizontal: 20, gap: 12 }}>
        {picks.map(({ project: p, label, reason }, i) => {
          const act = activityLabel(p);
          const open = p.roles.filter((r) => !r.filled).length;
          return (
            <ExpandPress key={p.id} projectId={p.id} to={0.97} surface="top_picks" rank={i + 1}>
              <View style={{ width: CARD_W }} className="rounded-[16px] border border-line bg-surface p-3">
                <View>
                  <CoverArt category={p.category} name={p.name} height={104} radius={14} />
                  <View className="absolute left-2 top-2"><StageBadge stage={p.stage} compact /></View>
                  {label ? <View className="absolute right-2 top-2 rounded-full bg-accentSoft px-2.5 py-1"><Text variant="meta" className="text-[12px] font-semibold text-accentInk">{label}</Text></View> : null}
                </View>
                <Text variant="heading" className="mt-3 text-[17px]" numberOfLines={1}>{p.name}</Text>
                <Text variant="soft" className="mt-1 h-[38px] text-[13.5px] leading-[19px]" numberOfLines={2}>{reason ?? p.tagline}</Text>
                <View className="mt-2.5 flex-row items-center justify-between">
                  <View className="flex-row items-center gap-1.5"><View style={{ backgroundColor: act.color }} className="h-1.5 w-1.5 rounded-full" /><Text variant="caption" className="text-[12px] font-semibold" style={{ color: act.color }}>{act.text}</Text></View>
                  <Text variant="caption" className="text-[12px] font-semibold text-ink">{open > 0 ? `${open} open` : `${p.team.length} members`}</Text>
                </View>
              </View>
            </ExpandPress>
          );
        })}
      </ScrollView>
    </View>
  );
}
