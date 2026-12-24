import { useNetInfo } from '@react-native-community/netinfo';
import { WifiOff } from 'lucide-react-native';
import { View } from 'react-native';
import Animated, { FadeInDown, FadeOutUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '@/components/ui/Text';
import { colors } from '@/theme';

/** Floating pill shown only while the device has no connection. */
export function NetworkBanner() {
  const net = useNetInfo();
  const insets = useSafeAreaInsets();
  const offline = net.isConnected === false || net.isInternetReachable === false;
  if (!offline) return null;
  return (
    <Animated.View
      entering={FadeInDown.duration(250)}
      exiting={FadeOutUp.duration(200)}
      pointerEvents="none"
      style={{ position: 'absolute', top: insets.top + 6, left: 0, right: 0, alignItems: 'center', zIndex: 50 }}>
      <View className="flex-row items-center gap-2 rounded-full border border-line bg-raised px-4 py-2.5">
        <WifiOff size={16} color={colors.idea} />
        <Text variant="strong" className="text-[13px]">You’re offline · showing saved data</Text>
      </View>
    </Animated.View>
  );
}
