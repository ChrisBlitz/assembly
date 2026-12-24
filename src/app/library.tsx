import { Bookmark } from 'lucide-react-native';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ProjectListCard } from '@/components/ProjectListCard';
import { BackButton } from '@/components/ui/BackButton';
import { EmptyState } from '@/components/ui/EmptyState';
import { Text } from '@/components/ui/Text';
import { UnderlineTabs } from '@/components/ui/UnderlineTabs';
import { useRecent, useSaved } from '@/lib/saved';
import { useStore } from '@/lib/store';
import { router } from 'expo-router';
import { usePage, usePageTitle } from '@/lib/layout';

/** Saved projects and what you looked at recently. */
export default function Library() {
  const insets = useSafeAreaInsets();
  // Browser layout (no-ops on phones): centred page width.
  const head = usePage('reading');
  const body = usePage('reading', false);
  usePageTitle('Saved');
  const me = useStore((s) => s.me);
  const projects = useStore((s) => s.projects);
  const { ids: savedIds } = useSaved();
  const { ids: recentIds, reload } = useRecent(me.id);
  const { tab: tabParam } = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<'saved' | 'recent'>(tabParam === 'recent' ? 'recent' : 'saved');
  const [seenParam, setSeenParam] = useState(tabParam);
  if (seenParam !== tabParam) { setSeenParam(tabParam); setTab(tabParam === 'recent' ? 'recent' : 'saved'); } // the sidebar's Saved / Recently viewed links change it
  useFocusEffect(useCallback(() => { reload(); }, [reload]));

  const list = useMemo(() => (tab === 'saved' ? savedIds : recentIds).map((id) => projects.find((p) => p.id === id)).filter(Boolean) as typeof projects, [tab, savedIds, recentIds, projects]);

  return (
    <View className="flex-1 bg-bg">
      <View style={[{ paddingTop: insets.top + 8 }, head]} className="px-5 pb-3">
        <BackButton />
        <Text variant="hero" className="mt-4 text-[26px] leading-[31px]">Saved</Text>
        <View className="mt-4"><UnderlineTabs value={tab} onChange={setTab} tabs={[{ key: 'saved', label: `Saved ${savedIds.length}` }, { key: 'recent', label: 'Recently viewed' }]} /></View>
      </View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: insets.bottom + 30, gap: 12 }, body]}>
        {list.length === 0 ? (
          <EmptyState icon={Bookmark} title={tab === 'saved' ? 'Nothing saved yet' : 'Nothing viewed yet'} body={tab === 'saved' ? 'Tap the bookmark on a project to keep it here.' : 'Projects you open show up here.'} actionLabel="Browse projects" onAction={() => router.navigate('/discover')} />
        ) : list.map((p) => <ProjectListCard key={p.id} project={p} />)}
      </ScrollView>
    </View>
  );
}
