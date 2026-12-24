import { useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { PublicFrame, PublicProjectCard } from '@/components/PublicWork';
import { Card, Tx } from '@/components/web/ui';
import { usePageTitle } from '@/lib/layout';
import { usePublicShowcase } from '@/lib/publicProfile';

/** A shipped project's public showcase (the founder switched it on; migration 058). Opens without signing in. */
export default function PublicShowcase() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = usePublicShowcase(id);
  const p = q.data;
  usePageTitle(p ? `${p.name} · Built on Assembly` : 'Showcase · Assembly');
  return (
    <PublicFrame>
      {q.isLoading ? <Tx tone="ink3">Loading…</Tx> : !p ? (
        <Card pad={24} gap={8}><Tx s={20} w={600}>This showcase isn’t public</Tx><Tx tone="ink2">The project may not exist, may not have shipped, or its founder keeps it private.</Tx></Card>
      ) : (
        <View style={{ gap: 12 }}>
          <Tx s={13} tone="ink3">Built on Assembly</Tx>
          <PublicProjectCard p={p} showTeamWork />
          {p.shippedNote ? <Tx s={13.5} tone="ink2">“{p.shippedNote}”</Tx> : null}
        </View>
      )}
    </PublicFrame>
  );
}
