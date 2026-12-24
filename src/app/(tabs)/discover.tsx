import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Search, SearchX, SlidersHorizontal, X } from 'lucide-react-native';
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { FlatList, RefreshControl, ScrollView, TextInput, View, type ListRenderItemInfo } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FilterSheet } from '@/components/FilterSheet';
import { ProjectListCard } from '@/components/ProjectListCard';
import { FitHint } from '@/components/FitHint';
import { Chip } from '@/components/ui/Chip';
import { Btn } from '@/components/web/ui';
import { EmptyState } from '@/components/ui/EmptyState';
import { InlineBanner } from '@/components/ui/InlineBanner';
import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import { friendlyMessage } from '@/lib/errors';
import { activeFilterCount, clearFilters, matchesFilters, rememberSearch, setFilters, TIMES, useExploreFilters } from '@/lib/exploreFilters';
import { select } from '@/lib/haptics';
import { hasProfileSignal, matchLabel, rankProjects } from '@/lib/recommend';
import { isListed } from '@/lib/projectState';
import { roleFamily } from '@/lib/roles';
import { useRecent, useSaved } from '@/lib/saved';
import { useBlocks } from '@/lib/safety';
import { searchScore, tokenize } from '@/lib/search';
import { logImpression } from '@/lib/discoveryLog';
import { useRecSignals } from '@/lib/recSignals';
import { useServerSearch } from '@/lib/serverSearch';
import { useGridCols, usePage, usePageTitle, useShell } from '@/lib/layout';
import { DiscoverEmpty } from '@/components/DiscoverEmpty';
import { DiscoverHeader } from '@/components/DiscoverHeader';
import { useTopBarActions } from '@/lib/topBar';
import { Bookmark } from 'lucide-react-native';
import { onSearchFocus } from '@/lib/searchFocus';
import { actions, useStore, useStoreStatus } from '@/lib/store';
import { colors } from '@/theme';
import type { Category, Project } from '@/types';
import { CATEGORIES } from '@/lib/categories';


/** Discover: title, search, category pills, then projects sorted by match. */
export default function Discover() {
  const insets = useSafeAreaInsets();
  const allProjects = useStore((s) => s.projects);
  const projects = useMemo(() => allProjects.filter(isListed), [allProjects]);   // no drafts, no archived projects
  const me = useStore((s) => s.me);
  const users = useStore((s) => s.users);
  const applications = useStore((s) => s.applications);
  const { refreshError } = useStoreStatus();
  const { blocked } = useBlocks();
  const filters = useExploreFilters();
  const { query, categories } = filters;
  const [filterOpen, setFilterOpen] = useState(false);
  const filterCount = activeFilterCount(filters) - categories.length;
  const [focused, setFocused] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  // Browser layout (all no-ops on phones): centred page, a grid of cards on desktop, ⌘K focuses the search box.
  usePageTitle('Discover');
  const page = usePage('wide');
  const { wide } = useShell();
  const { scope: scopeParam } = useLocalSearchParams<{ scope?: string }>();
  // Browsers: "Seats for you" (open seats only, the default) or "All projects"; phones keep their single list.
  const scope: 'seats' | 'all' = wide && scopeParam !== 'all' ? 'seats' : 'all';
  useTopBarActions(<Btn kind="ghost" size="sm" icon={<Bookmark size={14} color={colors.ink} />} onPress={() => router.navigate('/library?tab=saved')}>Saved</Btn>);
  const cols = useGridCols(340, 16); // 1 on phones; 2–3 cards per row in a browser, by the page's width
  const searchRef = useRef<ComponentRef<typeof TextInput>>(null);
  useEffect(() => onSearchFocus(() => searchRef.current?.focus()), []);

  const deferred = useDeferredValue(query);
  const tokens = useMemo(() => tokenize(deferred), [deferred]);
  const searching = tokens.length > 0;
  // What this person actually does tells us more than what they say they like.
  const { ids: savedIds } = useSaved();
  const { ids: recentIds, reload: reloadRecent } = useRecent(me.id);
  useFocusEffect(useCallback(() => { reloadRecent(); }, [reloadRecent])); // coming back from a project → it counts as seen
  const dayKey = useMemo(() => Math.floor(Date.now() / 86_400_000), []);
  // pgvector similarity for people in the "embedding" A/B group (undefined for control, or before embeddings exist).
  const { affinity } = useRecSignals(me.id);
  // Typing searches in Postgres (ranked, typo-tolerant); on-device search is the fallback when it can't be reached.
  const server = useServerSearch(deferred, { categories });
  const ranking = useMemo(() => {
    const byId = new Map(projects.map((p) => [p.id, p]));
    const liked: { project: Project; how: 'applied' | 'saved' | 'viewed' }[] = [];
    const seenIds = new Set<string>();
    const add = (id: string, how: 'applied' | 'saved' | 'viewed') => { const p = byId.get(id); if (p && !seenIds.has(id)) { seenIds.add(id); liked.push({ project: p, how }); } };
    applications.filter((a) => a.applicantId === me.id).forEach((a) => add(a.projectId, 'applied'));
    savedIds.forEach((id) => add(id, 'saved'));
    recentIds.slice(0, 5).forEach((id) => add(id, 'viewed'));
    return rankProjects(projects, me, applications, { liked, seen: new Set(recentIds), dayKey, affinity });
  }, [projects, me, applications, savedIds, recentIds, dayKey, affinity]);

  const personalised = hasProfileSignal(me);
  // Built once per ranking so each card receives the same object between renders (lets the memoised card skip work).
  const matches = useMemo(() => {
    const m = new Map<string, { label?: string; reasons: string[]; score?: number }>();
    if (searching || !personalised) return m;
    // Every project gets its real match %, not only the good ones, so the numbers can be compared.
    ranking.scores.forEach((rec, id) => { if (rec.score >= 0) m.set(id, { label: matchLabel(rec.score) ?? undefined, reasons: rec.reasons, score: rec.score }); });
    return m;
  }, [ranking, searching, personalised]);
  const hiddenCount = useMemo(() => projects.filter((p) => p.ownerId !== me.id && !blocked.has(p.ownerId) && !(p.recruiting && !p.shippedAt && p.lifecycle === 'active' && p.roles.some((r) => !r.filled))).length, [projects, me.id, blocked]);
  const anyFilter = filterCount > 0 || categories.length > 0 || query.trim().length > 0;

  const data = useMemo(() => {
    const seatOpen = (p: Project) => scope === 'all' || (p.recruiting && !p.shippedAt && p.lifecycle === 'active' && p.roles.some((r) => !r.filled));
    const keep = (p: Project) => p.ownerId !== me.id /* your own live in Build */ && !blocked.has(p.ownerId) && seatOpen(p) && matchesFilters(p, filters, undefined, me.country, me.skills);
    if (searching && server.ids) {
      // The server's rank order (full-text + typo similarity), then the same filters as the feed.
      const byId = new Map(projects.map((p) => [p.id, p]));
      return server.ids.map((id) => byId.get(id)).filter((p): p is Project => !!p && keep(p));
    }
    const rows: { p: Project; rel: number }[] = [];
    for (const p of ranking.order) {
      if (!keep(p)) continue;
      const rel = searchScore(p, tokens);
      if (rel !== null) rows.push({ p, rel });
    }
    if (searching) rows.sort((a, b) => b.rel - a.rel);
    else if (filters.sort === 'new') rows.sort((a, b) => b.p.createdAt.localeCompare(a.p.createdAt));
    else if (filters.sort === 'trending') rows.sort((a, b) => b.p.lastActivityAt.localeCompare(a.p.lastActivityAt));
    return rows.map((r) => r.p);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ranking, filters, tokens, searching, me.country, me.id, me.skills, blocked, server.ids, projects, scope]);

  // Measurement: every card that is actually seen counts once a day, with its rank and the % shown (lib/discoveryLog).
  const surface = searching ? 'search' : 'discover';
  const viewState = useRef({ surface: surface as 'search' | 'discover', scores: ranking.scores, embeddings: !!affinity });
  useEffect(() => { viewState.current = { surface, scores: ranking.scores, embeddings: !!affinity }; }, [surface, ranking.scores, affinity]);
  const onViewable = useCallback(({ viewableItems }: { viewableItems: { item: unknown; index?: number | null; isViewable: boolean }[] }) => {
    for (const v of viewableItems) {
      const p = v.item as Project | undefined;
      if (v.isViewable && p && v.index != null) logImpression(p.id, viewState.current.surface, v.index + 1, viewState.current.scores.get(p.id)?.score, viewState.current.embeddings);
    }
  }, []);

  /** Countries that have projects, for the filter sheet. */
  const countries = useMemo(() => {
    const m = new Map<string, number>();
    projects.forEach((p) => p.country && m.set(p.country, (m.get(p.country) ?? 0) + 1));
    return [...m.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
  }, [projects]);

  /** Most common technologies and open role titles, offered as filter chips. */
  const facets = useMemo(() => {
    const t = new Map<string, number>(); const r = new Map<string, number>();
    projects.forEach((p) => {
      if (p.ownerId === me.id || p.lifecycle === 'dormant') return;
      p.techStack.forEach((x) => t.set(x, (t.get(x) ?? 0) + 1));
      p.roles.forEach((x) => { if (x.filled) return; const fam = roleFamily(x.title, x.skills); if (fam !== 'Other') r.set(fam, (r.get(fam) ?? 0) + 1); });
    });
    const top = (m: Map<string, number>, n: number) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k]) => k);
    return { techs: top(t, 12), roles: top(r, 8) };
  }, [projects, me.id]);

  /** Popular tech to suggest when a search finds nothing. */
  const suggestions = useMemo(() => {
    const m = new Map<string, number>();
    projects.forEach((p) => p.techStack.forEach((t) => m.set(t, (m.get(t) ?? 0) + 1)));
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([t]) => t);
  }, [projects]);

  /** When nothing matches: which single change would bring projects back, and how many. */
  const rescues = useMemo(() => {
    if (data.length > 0) return [];
    const others = projects.filter((p) => p.ownerId !== me.id);
    const count = (f: typeof filters, toks: string[]) => others.filter((p) => matchesFilters(p, f, undefined, me.country, me.skills) && searchScore(p, toks) !== null).length;
    const out: { key: string; label: string; n: number; apply: Partial<typeof filters> }[] = [];
    const tryDrop = (key: string, label: string, apply: Partial<typeof filters>) => {
      const n = count({ ...filters, ...apply }, tokens);
      if (n > 0) out.push({ key, label, n, apply });
    };
    if (filters.categories.length) tryDrop('cat', filters.categories.join(', '), { categories: [] });
    if (filters.stages.length) tryDrop('stage', 'Stage', { stages: [] });
    if (filters.techs.length) tryDrop('tech', filters.techs.join(', '), { techs: [] });
    if (filters.roles.length) tryDrop('role', filters.roles.join(', '), { roles: [] });
    if (filters.time) tryDrop('time', TIMES.find((t) => t.key === filters.time)!.label, { time: null });
    if (filters.experience) tryDrop('exp', filters.experience, { experience: null });
    if (filters.country) tryDrop('country', filters.country, { country: null });
    if (filters.needsMySkills) tryDrop('skills', 'Needs my skills', { needsMySkills: false });
    if (filters.openOnly) tryDrop('open', 'Open roles only', { openOnly: false });
    if (filters.remote) tryDrop('remote', 'Remote friendly', { remote: false });
    if (filters.international) tryDrop('intl', 'International welcome', { international: false });
    if (filters.nearMe) tryDrop('near', 'In my country', { nearMe: false });
    if (filters.activeOnly) tryDrop('active', 'Active only', { activeOnly: false });
    if (tokens.length > 1) {
      // Multi-word search that's too strict: show which single words do have results.
      tokens.forEach((t) => {
        const n = count(filters, [t]);
        if (n > 0) out.push({ key: `w:${t}`, label: `Just “${t}”`, n, apply: { query: t } });
      });
    }
    return out.sort((a, b) => b.n - a.n).slice(0, 5);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.length, projects, filters, tokens, me.id, me.country, me.skills]);

  /** Quick picks under the search box: recents + popular when empty, matching techs/roles/categories while typing. */
  const picks = useMemo(() => {
    const q = query.trim().toLowerCase();
    const last = tokens[tokens.length - 1];
    const out: { key: string; label: string; apply: Partial<typeof filters> }[] = [];
    if (!q) {
      filters.recent.forEach((r) => out.push({ key: `r:${r}`, label: r, apply: { query: r } }));
      facets.techs.slice(0, 6).forEach((t) => out.push({ key: `t:${t}`, label: t, apply: { query: t } }));
      return out.slice(0, 8);
    }
    if (!last) return out;
    const hit = (s: string) => { const l = s.toLowerCase(); return l !== q && (l.startsWith(last) || l.split(/[^a-z0-9+#.]+/).some((w) => w.startsWith(last))); };
    CATEGORIES.filter(hit).forEach((c) => out.push({ key: `c:${c}`, label: c, apply: { query: '', categories: [c] } }));
    facets.roles.filter(hit).forEach((r) => out.push({ key: `o:${r}`, label: `${r} role`, apply: { query: '', roles: [r], categories: [] } }));
    facets.techs.filter(hit).forEach((t) => out.push({ key: `t:${t}`, label: t, apply: { query: tokens.slice(0, -1).concat(t.toLowerCase()).join(' ') } }));
    return out.slice(0, 6);
  }, [query, tokens, facets, filters.recent]);

  const onRefresh = useCallback(async () => { setRefreshing(true); await actions.refresh(); setRefreshing(false); }, []);
  const toggle = (c: Category) => { select(); setFilters({ categories: categories.includes(c) ? categories.filter((x) => x !== c) : [...categories, c] }); };

  return (
    <View className="flex-1 bg-bg">
      <FlatList
        key={cols}
        numColumns={cols}
        columnWrapperStyle={cols > 1 ? { gap: 16 } : undefined}
        data={data}
        keyExtractor={(p) => p.id}
        onViewableItemsChanged={onViewable}
        viewabilityConfig={{ itemVisiblePercentThreshold: 60, minimumViewTime: 500 }}
        contentContainerStyle={[{ paddingTop: insets.top + 8, paddingHorizontal: 16, paddingBottom: 24, gap: cols > 1 ? 16 : 10 }, page, wide ? { paddingBottom: 48, gap: 16, maxWidth: 1500 } : null]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        initialNumToRender={6}
        windowSize={9}
        maxToRenderPerBatch={8}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.mute} />}
        ListHeaderComponent={wide ? (
          <View style={{ gap: 12, marginBottom: 4 }}>
            {refreshError ? <InlineBanner message={friendlyMessage(refreshError)} actionLabel="Retry" onAction={onRefresh} /> : null}
            <DiscoverHeader scope={scope} query={query} onQuery={(v) => setFilters({ query: v })} searchRef={searchRef} onFocus={() => setFocused(true)} onBlur={() => { setFocused(false); rememberSearch(query); }} filterCount={filterCount} onOpenFilters={() => setFilterOpen(true)} />
            {focused && picks.length > 0 ? (
              <View className="flex-row flex-wrap gap-2">{picks.map((x) => <Chip key={x.key} label={x.label} size="sm" onPress={() => { select(); setFilters(x.apply); }} />)}</View>
            ) : null}
          </View>
        ) : (
          <View className="mb-1 gap-3">
            {refreshError ? <InlineBanner message={friendlyMessage(refreshError)} actionLabel="Retry" onAction={onRefresh} /> : null}

            <Text variant="display" style={wide ? { marginHorizontal: 0 } : undefined} className="mx-1 tracking-tight">Discover</Text>

            <View className={`h-[46px] flex-row items-center gap-2.5 rounded-xl border bg-surface pl-3.5 pr-1.5 ${focused ? 'border-ink/50' : 'border-line'}`}>
              <Search size={18} color={colors.faint} />
              <TextInput
                ref={searchRef}
                value={query}
                onChangeText={(v) => setFilters({ query: v })}
                onFocus={() => setFocused(true)}
                onBlur={() => { setFocused(false); rememberSearch(query); }}
                placeholder="Search projects, skills, roles, topics…"
                placeholderTextColor={colors.faint}
                selectionColor={colors.ink}
                returnKeyType="search"
                autoCorrect={false}
                maxFontSizeMultiplier={1.25}
                accessibilityLabel="Search projects"
                style={{ fontFamily: 'Geist_400Regular' }}
                className="h-full flex-1 text-[15px] text-ink"
              />
              {query ? (
                <PressableScale onPress={() => setFilters({ query: '' })} hitSlop={10} accessibilityLabel="Clear search">
                  <View className="h-7 w-7 items-center justify-center rounded-full bg-raised"><X size={13} color={colors.faint} /></View>
                </PressableScale>
              ) : null}
              <PressableScale onPress={() => setFilterOpen(true)} to={0.92}>
                <View accessibilityLabel={`Filters${filterCount ? `, ${filterCount} active` : ''}`} className={`h-[34px] w-[34px] items-center justify-center rounded-[9px] ${filterCount ? 'bg-ink' : ''}`}>
                  <SlidersHorizontal size={17} color={filterCount ? colors.onInk : colors.ink} />
                  {filterCount > 0 ? <View className="absolute -right-1 -top-1 h-4 min-w-4 items-center justify-center rounded-full border-2 border-surface bg-ink px-0.5"><Text variant="caption" className="text-[9px] font-bold leading-[11px] text-white">{filterCount}</Text></View> : null}
                </View>
              </PressableScale>
            </View>

            {focused && picks.length > 0 ? (
              <View className="gap-2">
                <Text variant="label" className="px-1">{query.trim() ? 'Try' : filters.recent.length ? 'Recent & popular' : 'Popular'}</Text>
                <View className="flex-row flex-wrap gap-2">
                  {picks.map((x) => <Chip key={x.key} label={x.label} size="sm" onPress={() => { select(); setFilters(x.apply); }} />)}
                </View>
              </View>
            ) : null}

            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ marginHorizontal: -16 }} contentContainerStyle={{ paddingHorizontal: 16, gap: 6 }}>
              <Chip label="All" size="sm" tone="brand" active={categories.length === 0} onPress={() => { select(); setFilters({ categories: [] }); }} />
              {CATEGORIES.map((c) => <Chip key={c} label={c} size="sm" tone="brand" active={categories.includes(c)} onPress={() => toggle(c)} />)}
            </ScrollView>

            <View style={wide ? { paddingHorizontal: 0 } : undefined} className="mt-1 flex-row items-center justify-between px-1">
              <Text variant="label" className="flex-1 pr-3" numberOfLines={1}>
                {searching ? `Results for “${deferred.trim()}”` : `${data.length} ${data.length === 1 ? 'project' : 'projects'}${personalised ? ' · sorted by match' : ''}`}
              </Text>
              {anyFilter ? (
                <PressableScale onPress={() => { select(); clearFilters(); }} hitSlop={8}>
                  <Text variant="strong" className="text-[13px]">Clear all</Text>
                </PressableScale>
              ) : null}
            </View>
            {!searching && !personalised ? <Text variant="caption" className="-mt-1 px-1 text-[12px]">Add skills in your profile to personalise this</Text> : null}
            {!searching && personalised ? <FitHint /> : null}
          </View>
        )}
        ListFooterComponent={wide && scope === 'seats' && hiddenCount > 0 ? (
          <Text variant="caption" className="pt-2 text-[13px]">{hiddenCount} {hiddenCount === 1 ? 'project has' : 'projects have'} no open seats. {hiddenCount === 1 ? 'It appears' : 'They appear'} under All projects.</Text>
        ) : undefined}
        ListEmptyComponent={
          projects.filter((p) => p.ownerId !== me.id).length === 0 ? (
            <EmptyState title="No projects yet" body="Assembly is new, so be one of the first: post your idea, and Copilot can help you write it up in a few minutes. Anyone whose skills fit gets a notification when a new project goes live, so check back soon." actionLabel="Create a project" onAction={() => router.navigate('/create')} />
          ) : (
            wide ? (
              <DiscoverEmpty searching={searching} query={deferred} rescues={rescues} suggestions={rescues.length === 0 ? suggestions : []} onClear={clearFilters}
                onRescue={(k) => { select(); const r = rescues.find((x) => x.key === k); if (r) setFilters(r.apply); }} onSuggest={(t) => setFilters({ query: t, categories: [] })} />
            ) : (
            <View>
              <EmptyState icon={SearchX} title="No matches" body={searching ? `Nothing found for “${deferred.trim()}”. Try fewer words, or one of these.` : 'No projects fit those filters yet.'}
                actionLabel="Clear search & filters" onAction={clearFilters} />
              {rescues.length > 0 ? (
                <View className="-mt-6 mb-4 items-center gap-2 px-6">
                  <Text variant="caption" className="text-[12px]">Closest options</Text>
                  <View className="flex-row flex-wrap justify-center gap-2">
                    {rescues.map((r) => <Chip key={r.key} size="sm" label={r.key.startsWith('w:') ? `${r.label} · ${r.n}` : `Remove ${r.label} · ${r.n}`} onPress={() => { select(); setFilters(r.apply); }} />)}
                  </View>
                </View>
              ) : null}
              {suggestions.length > 0 && rescues.length === 0 ? (
                <View className="-mt-6 flex-row flex-wrap justify-center gap-2 px-6">
                  {suggestions.map((t) => <Chip key={t} label={t} size="sm" onPress={() => setFilters({ query: t, categories: [] })} />)}
                </View>
              ) : null}
            </View>
            )
          )
        }
        renderItem={({ item, index }: ListRenderItemInfo<Project>) => (
          <Animated.View entering={index < 5 ? FadeInDown.delay(index * 40).duration(280) : undefined} style={cols > 1 ? { flex: 1, maxWidth: `calc(${100 / cols}% - ${(16 * (cols - 1)) / cols}px)` as unknown as number } : undefined}>
            <ProjectListCard project={item} match={matches.get(item.id)} surface={surface} rank={index + 1} fill={cols > 1} />
          </Animated.View>
        )}
      />
      <FilterSheet visible={filterOpen} onClose={() => setFilterOpen(false)} resultCount={data.length} countries={countries} techs={facets.techs} roles={facets.roles} hasSkills={me.skills.length > 0} />
    </View>
  );
}
