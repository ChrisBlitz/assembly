import { Check } from 'lucide-react-native';
import { ScrollView, Switch, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Sheet } from '@/components/ui/Sheet';
import { Text } from '@/components/ui/Text';
import { activeFilterCount, clearFilters, setFilters, TIMES, useExploreFilters } from '@/lib/exploreFilters';
import { select } from '@/lib/haptics';
import { colors } from '@/theme';
import type { ExperienceLevel } from '@/types';

const LEVELS: ExperienceLevel[] = ['Beginner', 'Intermediate', 'Advanced'];

function Toggle({ label, hint, value, onChange }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View className="flex-row items-center gap-3 py-3">
      <View className="flex-1"><Text variant="strong" className="text-[15px]">{label}</Text>{hint ? <Text variant="caption" className="mt-0.5">{hint}</Text> : null}</View>
      <Switch accessibilityLabel={label} accessibilityRole="switch" value={value} onValueChange={(v) => { select(); onChange(v); }} trackColor={{ false: colors.line, true: colors.ink }} thumbColor={colors.surface} ios_backgroundColor={colors.line} />
    </View>
  );
}

/** The filters that actually change who you'd join: your skills, remote, role, time and experience. Tech goes in the search box. */
export function FilterSheet({ visible, onClose, resultCount, countries, techs = [], roles = [], hasSkills = false }: {
  visible: boolean; onClose: () => void; resultCount: number; countries: { name: string; count: number }[];
  /** Most common technologies / open role titles, to offer as chips. */
  techs?: string[]; roles?: string[]; hasSkills?: boolean;
}) {
  const f = useExploreFilters();
  const toggleIn = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const n = activeFilterCount(f) - f.categories.length; // the same count the Filters button shows
  const active = f.techs.length || f.roles.length || f.stages.length || f.time || f.needsMySkills || f.remote || f.international || f.country || f.experience || f.nearMe || f.openOnly || f.showDormant;

  return (
    <Sheet visible={visible} onClose={onClose} title={n ? `Filters · ${n} active` : 'Filters'}>
      <ScrollView style={{ maxHeight: 520 }} showsVerticalScrollIndicator={false}>
        {hasSkills ? <Toggle label="Needs my skills" hint="An open role that uses something you know" value={f.needsMySkills} onChange={(v) => setFilters({ needsMySkills: v })} /> : null}
        <Toggle label="Remote friendly" hint="Work from anywhere" value={f.remote} onChange={(v) => setFilters({ remote: v })} />

        <View className="mt-3 gap-5 border-t border-line pt-4">
          {roles.length > 0 ? (
            <View className="gap-2">
              <Text variant="label">Role</Text>
              <View className="flex-row flex-wrap gap-2">
                {roles.map((r) => <Chip key={r} label={r} size="sm" tone="brand" active={f.roles.includes(r)} icon={f.roles.includes(r) ? <Check size={13} color={colors.onInk} strokeWidth={3} /> : undefined} onPress={() => { select(); setFilters({ roles: toggleIn(f.roles, r) }); }} />)}
              </View>
            </View>
          ) : null}
          <View className="gap-2">
            <Text variant="label">Time each week</Text>
            <Text variant="caption" className="-mt-1 text-[12px]">The hours the seat asks for, not the hours you offer.</Text>
            <View className="flex-row flex-wrap gap-2">
              {TIMES.map((t) => <Chip key={t.key} label={t.label} size="sm" tone="brand" active={f.time === t.key} icon={f.time === t.key ? <Check size={13} color={colors.onInk} strokeWidth={3} /> : undefined} onPress={() => { select(); setFilters({ time: f.time === t.key ? null : t.key }); }} />)}
            </View>
          </View>
          <View className="gap-2">
            <Text variant="label">Experience</Text>
            <View className="flex-row flex-wrap gap-2">
              {LEVELS.map((l) => <Chip key={l} label={l} size="sm" tone="brand" active={f.experience === l} icon={f.experience === l ? <Check size={13} color={colors.onInk} strokeWidth={3} /> : undefined} onPress={() => { select(); setFilters({ experience: f.experience === l ? null : l }); }} />)}
            </View>
          </View>
          <Text variant="caption" className="text-[12px]">Looking for a technology? Type it in the search box.</Text>
        </View>
      </ScrollView>
      <View className="mt-4 flex-row gap-3">
        {active ? <View className="w-[120px]"><Button label="Clear all" variant="secondary" full onPress={() => clearFilters()} /></View> : null}
        <View className="flex-1"><Button label={resultCount === 0 ? 'No projects match' : `Show ${resultCount} project${resultCount === 1 ? '' : 's'}`} full onPress={onClose} /></View>
      </View>
    </Sheet>
  );
}
