import { Image } from 'expo-image';
import { Brain, Code2, GraduationCap, Gamepad2, HeartPulse, Landmark, Leaf, Terminal, Users, type LucideIcon } from 'lucide-react-native';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import type { Category } from '@/types';
import { colors } from '@/theme';

/**
 * Generated cover art. Projects don't carry photos, so every project gets the same calm cover: the site's own ink colour
 * with one clear category symbol, centred and upright. Same colour for every project (it follows the light and dark theme),
 * so the only thing that tells projects apart is what the symbol says: what kind of project this is.
 */
const ICON: Record<Category, LucideIcon> = {
  Software: Code2,
  'Developer Tools': Terminal,
  'AI / ML': Brain,
  Fintech: Landmark,
  Health: HeartPulse,
  Climate: Leaf,
  Education: GraduationCap,
  Games: Gamepad2,
  Social: Users,
};

export function CoverArt({ category, name, size, height, radius = 16, style, uri }: {
  category: Category; name: string; size?: number; height?: number; radius?: number; style?: StyleProp<ViewStyle>;
  /** A real cover image. When set it replaces the generated art. */
  uri?: string;
}) {
  const Icon = ICON[category] ?? Code2;
  const w = size ?? '100%';
  const ht = height ?? size ?? 120;
  const glyph = Math.round((typeof ht === 'number' ? ht : 120) * 0.38);

  if (uri) {
    return (
      <View style={[{ width: w, height: ht, borderRadius: radius, overflow: 'hidden', backgroundColor: colors.raised }, style]}>
        <Image source={{ uri }} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={200} accessibilityLabel={`${name} cover`} />
      </View>
    );
  }

  return (
    <View aria-hidden style={[{ width: w, height: ht, borderRadius: radius, overflow: 'hidden', backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' }, style]}>
      <Icon size={glyph} color={colors.onInk} strokeWidth={1.75} />
    </View>
  );
}
