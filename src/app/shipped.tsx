import { router } from 'expo-router';
import { ExternalLink, Rocket, Search, SearchX, X } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { ScrollView, TextInput, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AvatarStack } from '@/components/ui/Avatar';
import { Chip } from '@/components/ui/Chip';
import { BackButton } from '@/components/ui/BackButton';
import { EmptyState } from '@/components/ui/EmptyState';
import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import { CoverArt } from '@/components/ui/CoverArt';
import { CATEGORIES } from '@/lib/categories';
import { useBlocks } from '@/lib/safety';
import { searchScore, tokenize } from '@/lib/search';
import { timeAgo } from '@/lib/format';
import type { Category } from '@/types';
import { useStore } from '@/lib/store';
import { colors } from '@/theme';
import { openUrl } from '@/lib/links';
import { usePage, usePageTitle } from '@/lib/layout';

/** Public gallery of finished work: the proof that this place ships. */
export default function Shipped() {
  const insets = useSafeAreaInsets();
  // Browser layout (no-ops on phones): centred page width.
  const head = usePage('reading');
  const body = usePage('reading', false);
  usePageTitle('Shipped');
  const projects = useStore((s) => s.projects);
  const users = useStore((s) => s.users);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<Category | null>(null);
  const { blocked } = useBlocks();
  const all = useMemo(() => projects.filter((p) => p.shippedAt && !blocked.has(p.ownerId)).sort((a, b) => b.shippedAt!.localeCompare(a.shippedAt!)), [projects, blocked]);
  const tokens = useMemo(() => tokenize(query), [query]);
  const categories = useMemo(() => CATEGORIES.filter((c) => all.some((p) => p.category === c)), [all]);
  // Newest first by default; with a search, best match first. No likes, views or popularity anywhere.
  const list = useMemo(() => {
    const rows = all.filter((p) => (!category || p.category === category)).map((p) => ({ p, rel: searchScore(p, tokens) })).filter((r) => r.rel !== null) as { p: typeof all[number]; rel: number }[];
    if (tokens.length) rows.sort((a, b) => b.rel - a.rel);
    return rows.map((r) => r.p);
  }, [all, category, tokens]);

  return (
    <View className="flex-1 bg-bg">
      <View style={[{ paddingTop: insets.top + 8 }, head]} className="px-5 pb-3"><BackButton /></View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[{ paddingHorizontal: 20, paddingBottom: insets.bottom + 40 }, body]}>
        <Text variant="hero">Demo Day</Text>
        <Text variant="soft" className="mb-4 mt-1">Real projects built and shipped by people on Assembly. See what was made, and who made it.</Text>

        {all.length > 0 ? (
          <View className="mb-5 gap-3">
            <View className="h-12 flex-row items-center gap-3 rounded-xl border border-line bg-surface px-4">
              <Search size={18} color={colors.faint} />
              <TextInput value={query} onChangeText={setQuery} placeholder="Search by name, technology or idea" placeholderTextColor={colors.faint} selectionColor={colors.ink}
                autoCorrect={false} returnKeyType="search" maxFontSizeMultiplier={1.25} accessibilityLabel="Search shipped projects" className="flex-1 text-[14.5px] text-ink" />
              {query ? <PressableScale onPress={() => setQuery('')} hitSlop={10}><X size={16} color={colors.mute} /></PressableScale> : null}
            </View>
            {categories.length > 1 ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ marginHorizontal: -20 }} contentContainerStyle={{ paddingHorizontal: 20, gap: 8 }}>
                <Chip label="All" tone="brand" active={!category} onPress={() => setCategory(null)} />
                {categories.map((c) => <Chip key={c} label={c} tone="brand" active={category === c} onPress={() => setCategory(category === c ? null : c)} />)}
              </ScrollView>
            ) : null}
          </View>
        ) : null}

        {all.length > 0 && list.length === 0 ? (
          <EmptyState icon={SearchX} title="No shipped projects match" body="Try a different word, or clear the category." actionLabel="Clear filters" onAction={() => { setQuery(''); setCategory(null); }} />
        ) : list.length === 0 ? (
          <EmptyState icon={Rocket} title="Nothing shipped yet" body="When a team ships a project, it lands here — with everyone who built it." actionLabel="Browse projects" onAction={() => router.navigate('/discover')} />
        ) : (
          <View className="gap-4">
            {list.map((p, i) => {
              const team = p.team.map((t) => users.find((u) => u.id === t.userId)).filter(Boolean) as typeof users;
              const link = p.demoVideoUrl ?? p.demoUrl ?? p.githubUrl; // the most revealing link first
              return (
                <Animated.View key={p.id} entering={FadeInDown.delay(Math.min(i, 5) * 50).duration(320)}>
                  <PressableScale onPress={() => router.push(`/showcase/${p.id}`)} to={0.985}>
                    <View className="overflow-hidden rounded-[18px] border border-live/25 bg-surface p-5">
                      <View className="-mx-5 -mt-5 mb-4"><CoverArt category={p.category} name={p.name} uri={p.coverUrl} height={120} radius={0} /></View>
                      <View className="flex-row items-center gap-2"><Rocket size={14} color={colors.live} /><Text variant="meta" className="font-semibold text-live">Shipped {timeAgo(p.shippedAt!)}</Text></View>
                      <Text variant="cardTitle" className="mt-3" numberOfLines={2}>{p.name}</Text>
                      <Text variant="soft" className="mt-2 text-[15px]" numberOfLines={3}>{p.shippedNote || p.tagline}</Text>
                      {p.techStack.length > 0 ? <View className="mt-3 flex-row flex-wrap gap-1.5">{p.techStack.slice(0, 4).map((t) => <Chip key={t} size="sm" label={t} />)}</View> : null}
                      <View className="mt-4 flex-row items-center justify-between border-t border-line pt-4">
                        <View className="flex-row items-center gap-3">
                          <AvatarStack users={team} size={28} max={4} />
                          <Text variant="meta">{p.team.length} {p.team.length === 1 ? 'builder' : 'builders'}</Text>
                        </View>
                        {link ? (
                          <PressableScale onPress={() => openUrl(link)} hitSlop={8}>
                            <View className="flex-row items-center gap-1.5"><Text variant="strong" className="text-[13.5px] text-ink">{p.demoVideoUrl ? 'Watch demo' : p.demoUrl ? 'Try it' : 'Repository'}</Text><ExternalLink size={14} color={colors.ink} /></View>
                          </PressableScale>
                        ) : null}
                      </View>
                    </View>
                  </PressableScale>
                </Animated.View>
              );
            })}
          </View>
        )}
      </ScrollView>
    </View>
  );
}
