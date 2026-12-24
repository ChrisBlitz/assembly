import { View } from 'react-native';
import Svg, { Rect } from 'react-native-svg';
import { Text } from './Text';

import { pick } from '@/theme/scheme';
/** The Assembly mark: four blocks coming together, one in the accent colour. Pure SVG, scales to any size. */
export function LogoMark({ size = 32 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 23 23" accessibilityLabel="Assembly logo">
      <Rect x="0" y="0" width="10" height="10" rx="2" fill={pick('#17171A', '#EFEDE8')} />
      <Rect x="13" y="0" width="10" height="10" rx="2" fill={pick('#17171A', '#EFEDE8')} />
      <Rect x="0" y="13" width="10" height="10" rx="2" fill={pick('#17171A', '#EFEDE8')} />
      <Rect x="13" y="13" width="10" height="10" rx="2" fill="#C2410C" />
    </Svg>
  );
}

export function Wordmark({ size = 32 }: { size?: number }) {
  return (
    <View className="flex-row items-center gap-2.5">
      <LogoMark size={size * 0.7} />
      <Text variant="title" style={{ fontSize: size * 0.56 }} className="font-semibold tracking-tight">Assembly</Text>
    </View>
  );
}
