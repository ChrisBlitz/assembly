import { View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { Text } from './Text';
import { colors } from '@/theme';

import { pick } from '@/theme/scheme';
/**
 * The match % as a ring (web design). Orange is reserved for matching, and this is matching: the arc is the match
 * fill (#E5591B), the track a light orange, the number the dark match text. Same score the pill shows, never another one.
 * Geometry from the design: 52px = r 23.5, stroke 5; 40px = r 18, stroke 4.
 */
export function MatchRing({ score, size = 52 }: { score: number; size?: number }) {
  const stroke = size >= 52 ? 5 : 4;
  const r = size / 2 - stroke / 2;
  const c = 2 * Math.PI * r;
  return (
    <View accessibilityLabel={`${score}% match with your profile`} style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={pick('#F3E4D8', '#3A2418')} strokeWidth={stroke} fill="none" />
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={colors.accent} strokeWidth={stroke} fill="none" strokeLinecap="round"
          strokeDasharray={`${(c * Math.min(100, Math.max(0, score))) / 100} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      </Svg>
      <Text variant="strong" style={{ color: colors.accentInk, fontSize: 13, lineHeight: 16, fontFamily: 'GeistMono_500Medium' }}>{score}</Text>
    </View>
  );
}
