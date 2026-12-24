import { useRef, type ComponentRef, type ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { PressableScale } from './PressableScale';
import { openProjectFromCard } from '@/lib/cardExpand';
import { useShell } from '@/lib/layout';
import { logOpen, type Surface } from '@/lib/discoveryLog';

/**
 * A project card that opens its project page by growing out of itself (no slide).
 * Same press feel as PressableScale; `radius` is the card's corner radius.
 */
export function ExpandPress({ projectId, href, radius = 16, to = 0.985, haptic, style, children, surface = 'other', rank, fill, hoverDim }: {
  projectId: string; href?: string; radius?: number; to?: number; haptic?: boolean; style?: StyleProp<ViewStyle>; children: ReactNode;
  /** Where the card is, for measuring recommendations (lib/discoveryLog). */
  surface?: Surface; rank?: number;
  /** Fill the parent's height (cards in a desktop grid row). */
  fill?: boolean;
  /** Browsers: dim on hover (default); cards that darken their border instead pass false. */
  hoverDim?: boolean;
}) {
  const card = useRef<ComponentRef<typeof View>>(null);
  const { wide } = useShell(); // wide browser windows open the page in place, beside the sidebar (always false on phones)
  return (
    <PressableScale onPress={() => { logOpen(projectId, surface, rank); openProjectFromCard(wide ? null : card.current, projectId, href, radius); }} to={to} haptic={haptic} hoverDim={hoverDim ?? false} style={fill ? [{ flex: 1 }, style] : style} className={fill ? 'flex-1' : undefined}>
      <View ref={card} collapsable={false} style={fill ? { flex: 1 } : undefined}>{children}</View>
    </PressableScale>
  );
}
