import { router } from 'expo-router';
import { ShieldCheck } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BrandMark } from '@/components/BrandMark';
import { Btn, Card, Chip, Meta, Tx, Up } from '@/components/web/ui';
import { useSession } from '@/lib/auth';
import { openUrl } from '@/lib/links';
import type { PublicProject, PublicTeammate, PublicWork } from '@/lib/publicProfile';
import { colors } from '@/theme';

/** Shared parts of the public (signed-out) pages: frame, verified pill, a project with team credit. */
export function PublicFrame({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const { session } = useSession();
  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.bg }} contentContainerStyle={{ paddingTop: insets.top + 20, paddingBottom: 60, paddingHorizontal: 20, alignItems: 'center' }}>
      <View style={{ width: '100%', maxWidth: 820, gap: 24 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Pressable accessibilityRole="link" accessibilityLabel="Assembly" onPress={() => router.push((session ? '/' : '/sign-in') as never)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <BrandMark size={30} /><Tx s={17} w={600}>Assembly</Tx>
          </Pressable>
          {session ? null : <Btn kind="primary" size="sm" onPress={() => router.push('/sign-in' as never)}>Join Assembly</Btn>}
        </View>
        {children}
        <Tx s={12.5} tone="ink3" lh={1.5}>On Assembly, people build real projects in small teams. Contributions shown here were acknowledged by a teammate, not written by the person alone. Assembly does not check outside links itself.</Tx>
      </View>
    </ScrollView>
  );
}

export const VerifiedPill = () => (
  <View accessibilityLabel="Verified Builder" style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 24, paddingLeft: 7, paddingRight: 9, borderRadius: 12, backgroundColor: colors.ink, alignSelf: 'flex-start' }}>
    <ShieldCheck size={13} color={colors.onInk} /><Tx s={12} w={500} tone="white" lh={1}>Verified Builder</Tx>
  </View>
);

const shipped = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });

function WorkList({ items }: { items: PublicWork[] }) {
  if (!items.length) return null;
  return (
    <View style={{ gap: 6 }}>
      {items.map((w, i) => (
        <View key={i} style={{ flexDirection: 'row', gap: 8 }}>
          <Tx s={13} tone="ink3">✓</Tx>
          <View style={{ flex: 1, gap: 2 }}>
            <Tx s={13.5} lh={1.45}>{w.myPart || w.summary}</Tx>
            {w.url ? <Pressable accessibilityRole="link" onPress={() => openUrl(w.url)}><Tx s={12.5} tone="ink2" style={{ textDecorationLine: 'underline' }} numberOfLines={1}>{w.url.replace(/^https:\/\//, '')}</Tx></Pressable> : null}
          </View>
        </View>
      ))}
    </View>
  );
}

function Teammate({ m }: { m: PublicTeammate }) {
  const label = `${m.role}${m.isFounder ? ' · founder' : ''}`;
  if (!m.name) return <Tx s={13} tone="ink2">{label}</Tx>;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
      <Pressable accessibilityRole="link" onPress={() => router.push(`/b/${m.handle}` as never)}><Tx s={13} w={600} style={{ textDecorationLine: 'underline' }}>{m.name}</Tx></Pressable>
      <Tx s={13} tone="ink2">{label}</Tx>
      {m.badge ? <Chip tone="flat">Verified</Chip> : null}
    </View>
  );
}

/** One shipped project: what it is, this person's part (if given) and the team, credited as a team. */
export function PublicProjectCard({ p, mine, showTeamWork }: { p: PublicProject; mine?: boolean; showTeamWork?: boolean }) {
  return (
    <Card pad={20} gap={12}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <View style={{ gap: 2, flexShrink: 1 }}><Tx s={18} w={600}>{p.name}</Tx>{p.tagline ? <Tx s={13.5} tone="ink2">{p.tagline}</Tx> : null}</View>
        <Meta>Shipped {shipped(p.shippedAt)}</Meta>
      </View>
      {p.built ? <Tx s={13.5} lh={1.5}>{p.built}</Tx> : null}
      {p.tech.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{p.tech.map((t) => <Chip key={t} tone="flat">{t}</Chip>)}</View> : null}
      {mine ? (
        <View style={{ gap: 8 }}>
          <Up>{`Their part · ${p.role ?? 'Teammate'}${p.isFounder ? ' · founder' : ''}`}</Up>
          {p.myWork.length ? <WorkList items={p.myWork} /> : <Tx s={13} tone="ink3">No acknowledged contributions recorded for this project.</Tx>}
        </View>
      ) : null}
      <View style={{ gap: 6 }}>
        <Up>The team</Up>
        {p.team.map((m, i) => (
          <View key={i} style={{ gap: 4 }}>
            <Teammate m={m} />
            {showTeamWork && m.work.length ? <View style={{ paddingLeft: 12 }}><WorkList items={m.work} /></View> : null}
          </View>
        ))}
        <Tx s={12} tone="ink3">A shipped project is the whole team’s work. Teammates who keep their profile private are shown by role only.</Tx>
      </View>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        {p.demoUrl ? <Btn size="sm" onPress={() => openUrl(p.demoUrl)}>Live demo</Btn> : null}
        {p.githubUrl ? <Btn size="sm" onPress={() => openUrl(p.githubUrl)}>Code</Btn> : null}
        {p.showcasePublic ? <Btn size="sm" onPress={() => router.push(`/built/${p.id}` as never)}>Project showcase</Btn> : null}
      </View>
    </Card>
  );
}
