import { router } from 'expo-router';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar } from '@/components/ui/Avatar';
import { Btn, Card, Meta, Tx } from '@/components/web/ui';
import { friendlyMessage } from '@/lib/errors';
import { usePage, usePageTitle } from '@/lib/layout';
import { useBuilderLists, useListActions } from '@/lib/shortlists';
import { useStore } from '@/lib/store';

/** Saved builders: your private shortlists. Nobody on them is told. */
export default function Shortlists() {
  const insets = useSafeAreaInsets();
  const head = usePage('reading');
  usePageTitle('Saved builders');
  const users = useStore((s) => s.users);
  const q = useBuilderLists(); const act = useListActions();
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={[{ padding: 24, paddingTop: insets.top + 24, paddingBottom: 60, gap: 18 }, head]}>
      <View style={{ gap: 4 }}>
        <Tx s={24} w={600}>Saved builders</Tx>
        <Tx s={13.5} tone="ink2">Your private shortlists, for people you may want on a future team. Save someone from their application or their profile. Only you can see these lists.</Tx>
      </View>
      {q.isLoading ? <Tx tone="ink3">Loading…</Tx> : q.error ? <Tx tone="red">{friendlyMessage(q.error)}</Tx>
        : (q.data ?? []).length === 0 ? <Card pad={20}><Tx tone="ink2">No lists yet. Open an applicant and press “Save builder” to start one.</Tx></Card>
        : q.data!.map((l) => (
          <Card key={l.id} pad={18} gap={10}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Tx s={15.5} w={600}>{l.name} <Meta>{l.people.length}</Meta></Tx>
              <Btn size="sm" onPress={() => act.delete.mutate(l.id)}>Delete list</Btn>
            </View>
            {l.people.length === 0 ? <Tx s={13.5} tone="ink2">Empty.</Tx> : l.people.map((p) => {
              const u = users.find((x) => x.id === p.builderId);
              return (
                <View key={p.builderId} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  {u ? <Avatar user={u} size={30} /> : null}
                  <Pressable accessibilityRole="link" onPress={() => router.push(`/u/${p.builderId}` as never)} style={{ flex: 1 }}><Tx s={14} w={500}>{u?.name ?? 'A builder'}</Tx><Meta>{u?.headline || u?.skills.slice(0, 3).join(', ') || ''}</Meta></Pressable>
                  <Btn size="sm" onPress={() => act.remove.mutate({ listId: l.id, builderId: p.builderId })}>Remove</Btn>
                </View>
              );
            })}
          </Card>
        ))}
    </ScrollView>
  );
}
