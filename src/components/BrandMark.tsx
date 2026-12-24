import Svg, { Rect } from 'react-native-svg';
import { colors } from '@/theme';

/**
 * The Assembly mark: an "A" built from blocks, so it reads as a letter and as something being put together.
 * Five off-white blocks (the apex and the two pairs of legs) and one orange block, the crossbar: the seat that is open for you.
 * Ink tile, off-white blocks and the one orange accent are all colours the site already uses.
 */
export function BrandMark({ size = 30 }: { size?: number }) {
  const block = colors.bg;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityLabel="Assembly">
      <Rect width={24} height={24} rx={6.5} fill={colors.ink} />
      <Rect x={9.2} y={4.2} width={5.6} height={4.6} rx={0.9} fill={block} />
      <Rect x={5.6} y={10.2} width={4.6} height={4.4} rx={0.9} fill={block} />
      <Rect x={10.8} y={10.2} width={2.4} height={4.4} rx={0.7} fill={colors.accent} />
      <Rect x={13.8} y={10.2} width={4.6} height={4.4} rx={0.9} fill={block} />
      <Rect x={2.9} y={16} width={4.8} height={3.8} rx={0.9} fill={block} />
      <Rect x={16.3} y={16} width={4.8} height={3.8} rx={0.9} fill={block} />
    </Svg>
  );
}
