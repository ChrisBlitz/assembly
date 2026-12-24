import { View } from 'react-native';
import { CoverArt } from '@/components/ui/CoverArt';
import { StageBadge } from '@/components/ui/StageBadge';
import { Tag } from '@/components/ui/Tag';
import { Text } from '@/components/ui/Text';
import { flag } from '@/lib/geo';
import { SERIF } from '@/lib/layout';
import { useStore } from '@/lib/store';
import { colors } from '@/theme';
import type { Category, ExperienceLevel, Stage } from '@/types';

export interface PreviewRole { title: string; hours: number; skills: string[] }
export interface StudioPreviewProps {
  title: string; pitch: string; category: Category | null; stage: Stage; level: ExperienceLevel; coverUri: string | null; tech: string[];
  roles: PreviewRole[]; isRemote: boolean; international: boolean; country: string | null; weeks: number; milestones: number; hours: number;
}

/**
 * The live listing: what the project looks like to someone browsing Discover, built from the same values that get published.
 * Nothing here is stored; it is drawn from the form as the founder types.
 */
export function StudioPreview(p: StudioPreviewProps & { large?: boolean }) {
  const L = !!p.large;
  const me = useStore((s) => s.me);
  const name = p.title.trim() || 'Your project';
  const seatHours = p.roles.reduce((a, r) => a + r.hours, 0);
  return (
    <View accessibilityLabel="Live preview of your project listing" style={{ gap: 14 }}>
      <View style={{ borderWidth: 1, borderColor: colors.line, borderRadius: 16, backgroundColor: colors.surface, overflow: 'hidden' }}>
        <CoverArt category={p.category ?? 'Software'} name={name} uri={p.coverUri ?? undefined} height={L ? 240 : 120} radius={0} />
        <View style={{ padding: L ? 30 : 18, gap: L ? 18 : 12 }}>
          <View style={{ gap: 4 }}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
              <Text variant="strong" style={[SERIF, { fontSize: L ? 38 : 24, lineHeight: L ? 42 : 28 }]} numberOfLines={2}>{name}</Text>
              <StageBadge stage={p.stage} />
            </View>
            <Text variant="caption" style={{ fontSize: 13 }}>Founder {me.name}</Text>
          </View>
          <Text variant="body" style={{ fontSize: L ? 19 : 15, lineHeight: L ? 28 : 22 }}>{p.pitch.trim() || 'Your one-line pitch will show here.'}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {p.category ? <Tag label={p.category} /> : null}
            {p.level !== 'Any' ? <Tag label={p.level === 'Beginner' ? 'Beginner friendly' : p.level} /> : null}
            <Tag label={p.isRemote ? 'Remote' : 'On-site'} />
            {p.international ? <Tag tone="live" label="International welcome" /> : null}
            {p.country ? <Tag label={`${flag(p.country)} ${p.country}`} /> : null}
          </View>
          {p.tech.length ? <Text variant="caption" className="font-mono" style={{ fontSize: 12.5 }}>{p.tech.slice(0, 5).join(' · ')}{p.tech.length > 5 ? ` +${p.tech.length - 5}` : ''}</Text> : null}
          <View style={{ borderTopWidth: 1, borderTopColor: colors.hairline, paddingTop: 12, gap: 10 }}>
            <Text variant="label">{p.roles.length ? 'Looking for' : 'Open seats'}</Text>
            {p.roles.length ? p.roles.map((r) => (
              <View key={r.title} style={{ gap: 6 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
                  <Text variant="strong" style={{ fontSize: L ? 17 : 14.5, flex: 1 }} numberOfLines={1}>{r.title}</Text>
                  <Text variant="caption" className="font-mono" style={{ fontSize: 12.5 }}>{r.hours} h/wk</Text>
                </View>
                {r.skills.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{r.skills.slice(0, 4).map((k) => <View key={k} style={{ borderWidth: 1, borderColor: colors.line, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 2 }}><Text variant="strong" style={{ fontSize: 12 }}>{k}</Text></View>)}</View> : null}
              </View>
            )) : <Text variant="caption" style={{ fontSize: 13 }}>Roles you add will appear here.</Text>}
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' }}><Text variant="strong" style={{ fontSize: 10, color: colors.accentInk }}>{me.name.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase()}</Text></View>
              <Text variant="caption" style={{ fontSize: 12.5 }}>Team of 1</Text>
            </View>
            <Text variant="strong" style={{ fontSize: 12.5, color: p.roles.length ? colors.liveInk : colors.faint }}>{p.roles.length ? `Recruiting · ${p.roles.length} open role${p.roles.length === 1 ? '' : 's'}` : 'Not recruiting yet'}</Text>
          </View>
          <Text variant="caption" style={{ fontSize: 12.5 }}>{p.milestones ? `${p.weeks}-week plan · ${p.milestones} milestone${p.milestones === 1 ? '' : 's'}` : `${p.weeks}-week plan`} · about {p.hours} h/week{seatHours ? ` · ${seatHours} h of help sought` : ''}</Text>
        </View>
      </View>
    </View>
  );
}
