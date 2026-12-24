import { useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { Avatar } from '@/components/ui/Avatar';
import { PublicFrame, PublicProjectCard, VerifiedPill } from '@/components/PublicWork';
import { Card, Chip, Meta, Tx } from '@/components/web/ui';
import { usePageTitle } from '@/lib/layout';
import { usePublicProfile } from '@/lib/publicProfile';

/** A builder's public page: opt-in, work only (migration 058). Opens without signing in. */
export default function PublicBuilder() {
  const { handle } = useLocalSearchParams<{ handle: string }>();
  const q = usePublicProfile(handle);
  const p = q.data;
  usePageTitle(p ? `${p.name} · Assembly` : 'Builder · Assembly');
  return (
    <PublicFrame>
      {q.isLoading ? <Tx tone="ink3">Loading…</Tx> : !p ? (
        <Card pad={24} gap={8}>
          <Tx s={20} w={600}>This profile isn’t public</Tx>
          <Tx tone="ink2">Either there is no builder called @{handle}, or they keep their profile private. Builders choose whether to share their work.</Tx>
        </Card>
      ) : (
        <>
          <View style={{ flexDirection: 'row', gap: 18, alignItems: 'center', flexWrap: 'wrap' }}>
            <Avatar user={{ id: p.handle, name: p.name, handle: p.handle, hue: p.hue, avatarUrl: p.avatarUrl } as never} size={72} />
            <View style={{ gap: 6, flexShrink: 1 }}>
              <Tx s={30} serif style={{ fontFamily: 'Newsreader_500Medium' }}>{p.name}</Tx>
              <Meta>@{p.handle}</Meta>
              {p.headline ? <Tx s={15} tone="ink2">{p.headline}</Tx> : null}
              {p.verified ? <VerifiedPill /> : null}
            </View>
          </View>
          {p.skills.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{p.skills.map((s) => <Chip key={s}>{s}</Chip>)}</View> : null}
          <View style={{ gap: 12 }}>
            <Tx s={18} w={600}>Shipped work</Tx>
            {p.projects.length === 0 ? <Tx tone="ink2">No shipped projects yet.</Tx> : p.projects.map((x) => <PublicProjectCard key={x.id} p={x} mine />)}
          </View>
        </>
      )}
    </PublicFrame>
  );
}
