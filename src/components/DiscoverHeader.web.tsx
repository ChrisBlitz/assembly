import { textScale } from '@/lib/textScale';
import { ChevronDown, Filter, Search, X } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { Btn, Chip, Kbd, Toggle, Tx } from '@/components/web/ui';
import { TIMES, setFilters, useExploreFilters } from '@/lib/exploreFilters';
import { colors } from '@/theme';
import { WEB_EXTRA } from '@/theme/webTokens';

import { pick } from '@/theme/scheme';
const SORTS = [{ key: 'for-you', label: 'Best match' }, { key: 'new', label: 'Newest' }, { key: 'trending', label: 'Most active' }] as const;

/**
 * Discover header, web design: title and one line, the search box (with the "/" key hint), Filters with the count, the
 * active filters as removable chips, the Joinable-only toggle and the sort menu. Everything reads and writes the same
 * filter store as the phone's Discover (lib/exploreFilters), so searching and filtering behave identically.
 */
export function DiscoverHeader({ scope, query, onQuery, searchRef, onFocus, onBlur, filterCount, onOpenFilters }: {
  scope: 'seats' | 'all'; query: string; onQuery: (q: string) => void; searchRef: unknown; onFocus: () => void; onBlur: () => void; filterCount: number; onOpenFilters: () => void;
}) {
  const f = useExploreFilters();
  const [menu, setMenu] = useState(false);
  const [focused, setFocused] = useState(false);
  // Every active filter is one chip: a small label for what it is, and its value. All chips share one look.
  const chips: { key: string; k: string; v: string; remove: () => void }[] = [
    ...f.roles.map((r) => ({ key: `role:${r}`, k: 'Role', v: r, remove: () => setFilters({ roles: f.roles.filter((x) => x !== r) }) })),
    ...(f.experience ? [{ key: 'exp', k: 'Level', v: f.experience, remove: () => setFilters({ experience: null }) }] : []),
    ...(f.time ? [{ key: 'time', k: 'Time', v: TIMES.find((t) => t.key === f.time)!.label, remove: () => setFilters({ time: null }) }] : []),
    ...(f.stages.length ? [{ key: 'stages', k: 'Stage', v: f.stages.map((s) => (s === 'idea' ? 'Idea' : s === 'live' ? 'Shipped' : 'Building')).join(' or '), remove: () => setFilters({ stages: [] }) }] : []),
    ...f.categories.map((c) => ({ key: `cat:${c}`, k: 'Category', v: c, remove: () => setFilters({ categories: f.categories.filter((x) => x !== c) }) })),
    ...f.techs.map((t) => ({ key: `tech:${t}`, k: 'Stack', v: t, remove: () => setFilters({ techs: f.techs.filter((x) => x !== t) }) })),
    ...(f.country ? [{ key: 'country', k: 'Country', v: f.country, remove: () => setFilters({ country: null }) }] : []),
    ...(f.needsMySkills ? [{ key: 'skills', k: 'Fit', v: 'Needs my skills', remove: () => setFilters({ needsMySkills: false }) }] : []),
    ...(f.remote ? [{ key: 'remote', k: 'Work', v: 'Remote friendly', remove: () => setFilters({ remote: false }) }] : []),
    ...(f.international ? [{ key: 'intl', k: 'Open to', v: 'International', remove: () => setFilters({ international: false }) }] : []),
    ...(f.nearMe ? [{ key: 'near', k: 'Near', v: 'My country', remove: () => setFilters({ nearMe: false }) }] : []),
    ...(f.activeOnly ? [{ key: 'active', k: 'Activity', v: 'Active only', remove: () => setFilters({ activeOnly: false }) }] : []),
  ];
  const sort = SORTS.find((s) => s.key === f.sort) ?? SORTS[0];

  return (
    <View style={{ gap: 20 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', gap: 16 }}>
        <View style={{ gap: 4, flexShrink: 1 }}>
          <Tx s={22} w={600} lh={1.3}>{scope === 'all' ? 'All projects' : 'Seats for you'}</Tx>
          <Tx s={13} tone="ink3">{scope === 'all' ? 'Every project on Assembly, ranked by fit.' : 'Open roles ranked by fit. Check the hours before you read the pitch.'}</Tx>
        </View>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <View style={{ width: 300, height: 36, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, borderWidth: 1, borderColor: focused ? colors.ink : WEB_EXTRA.borderStrong, borderRadius: 8, backgroundColor: colors.surface }}>
            <Search size={14} color={colors.faint} />
            <TextInput ref={searchRef as never} value={query} onChangeText={onQuery} onFocus={() => { setFocused(true); onFocus(); }} onBlur={() => { setFocused(false); onBlur(); }}
              placeholder="Search seats, projects, stack" placeholderTextColor={colors.faint} accessibilityLabel="Search projects" autoCorrect={false}
              style={{ flex: 1, fontFamily: 'Geist_400Regular_Italic', fontSize: 13.5 * textScale, color: colors.ink, outlineStyle: 'none' as never, height: 34 }} />
            {query ? <Pressable onPress={() => onQuery('')} accessibilityLabel="Clear search"><X size={14} color={colors.faint} /></Pressable> : <Kbd>/</Kbd>}
          </View>
          <Btn icon={<Filter size={14} color={colors.ink} />} onPress={onOpenFilters} accessibilityLabel={`Filters${filterCount ? `, ${filterCount} active` : ''}`} style={{ height: 36 }}>
            <Tx s={13} w={500} lh={1}>Filters</Tx>
            {filterCount > 0 ? <Chip tone="or" style={{ height: 18, paddingHorizontal: 6 }}>{filterCount}</Chip> : null}
          </Btn>
        </View>
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, zIndex: 5 }}>
        {chips.map((c) => (
          <Pressable key={c.key} onPress={c.remove} accessibilityRole="button" accessibilityLabel={`Remove filter ${c.k}: ${c.v}`}
            style={(st) => ({ flexDirection: 'row', alignItems: 'center', gap: 9, height: 32, paddingLeft: 11, paddingRight: 8, borderRadius: 8, borderWidth: 1, borderColor: WEB_EXTRA.matchBorder,
              backgroundColor: (st as { hovered?: boolean }).hovered ? pick('#F6DDCE', '#4A2D1C') : colors.accentSoft, flexShrink: 0 })}>
            <Tx mono s={10.5} lh={1} ls={0.7} style={{ color: colors.accentInk, opacity: 0.7, textTransform: 'uppercase' }}>{c.k}</Tx>
            <View style={{ width: 1, height: 14, backgroundColor: WEB_EXTRA.matchBorder }} />
            <Tx s={13.5} w={500} lh={1} numberOfLines={1} style={{ color: colors.accentInk }}>{c.v}</Tx>
            <X size={13} color={colors.accentInk} />
          </Pressable>
        ))}
        <View style={{ marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: 16 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Toggle on={f.openOnly} onPress={() => setFilters({ openOnly: !f.openOnly })} label="Joinable only" /><Tx s={13} tone="ink2">Joinable only</Tx></View>
          <View>
            <Pressable onPress={() => setMenu((m) => !m)} accessibilityRole="button" accessibilityLabel={`Sort: ${sort.label}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Tx s={13} tone="ink2">Sort: {sort.label}</Tx><ChevronDown size={12} color={colors.mute} />
            </Pressable>
            {menu ? (
              <View style={{ position: 'absolute', top: 26, right: 0, width: 168, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 10, padding: 4, zIndex: 20, shadowColor: '#1B1915', shadowOpacity: 0.12, shadowRadius: 24, shadowOffset: { width: 0, height: 8 } }}>
                {SORTS.map((o) => (
                  <Pressable key={o.key} onPress={() => { setFilters({ sort: o.key }); setMenu(false); }} accessibilityRole="button" style={(st) => ({ height: 32, borderRadius: 7, paddingHorizontal: 10, justifyContent: 'center', backgroundColor: (st as { hovered?: boolean }).hovered || o.key === f.sort ? WEB_EXTRA.sunken : 'transparent' })}>
                    <Tx s={13} w={o.key === f.sort ? 500 : 400}>{o.label}</Tx>
                  </Pressable>
                ))}
              </View>
            ) : null}
          </View>
        </View>
      </View>
    </View>
  );
}
