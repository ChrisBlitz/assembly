import { SearchX } from 'lucide-react-native';
import { Pressable, View } from 'react-native';
import type { DiscoverEmptyProps } from '@/components/DiscoverEmpty';
import { Btn, Tx } from '@/components/web/ui';
import { colors } from '@/theme';
import { WEB_EXTRA } from '@/theme/webTokens';

const Pill = ({ label, onPress }: { label: string; onPress: () => void }) => (
  <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label}
    style={(st) => ({ height: 34, paddingHorizontal: 14, borderRadius: 17, borderWidth: 1, borderColor: WEB_EXTRA.borderStrong, backgroundColor: (st as { hovered?: boolean }).hovered ? WEB_EXTRA.sunken : colors.surface, justifyContent: 'center' })}>
    <Tx s={13.5} lh={1}>{label}</Tx>
  </Pressable>
);

/** Nothing matches: one centred column. What happened, what would bring results back (with how many), and a single way to start over. */
export function DiscoverEmpty({ searching, query, rescues, suggestions, onClear, onRescue, onSuggest }: DiscoverEmptyProps) {
  return (
    <View accessibilityRole={'status' as never} style={{ alignSelf: 'center', width: '100%', maxWidth: 560, alignItems: 'center', gap: 14, paddingTop: 72, paddingBottom: 48 }}>
      <View style={{ width: 56, height: 56, borderRadius: 16, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' }}><SearchX size={24} color={colors.faint} /></View>
      <Tx serif s={30} lh={1.15} style={{ textAlign: 'center' }}>{searching ? `Nothing found for “${query.trim()}”` : 'No seats match these filters'}</Tx>
      <Tx s={14.5} tone="ink3" lh={1.5} style={{ textAlign: 'center', maxWidth: 440 }}>{searching ? 'Try fewer words, or one of these.' : 'Loosen one of your filters, or start again to see every open seat.'}</Tx>

      {rescues.length ? (
        <View style={{ alignItems: 'center', gap: 10, marginTop: 14 }}>
          <Tx mono s={11} w={500} tone="ink3" ls={0.9} style={{ textTransform: 'uppercase' }}>Closest options</Tx>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
            {rescues.map((r) => <Pill key={r.key} label={r.key.startsWith('w:') ? `${r.label} · ${r.n}` : `Remove ${r.label} · ${r.n}`} onPress={() => onRescue(r.key)} />)}
          </View>
        </View>
      ) : suggestions.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center', marginTop: 10 }}>
          {suggestions.map((t) => <Pill key={t} label={t} onPress={() => onSuggest(t)} />)}
        </View>
      ) : null}

      <View style={{ marginTop: 18 }}><Btn onPress={onClear}>Clear search and filters</Btn></View>
    </View>
  );
}
