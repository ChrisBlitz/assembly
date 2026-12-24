import { router } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import { View } from 'react-native';
import { PressableScale } from './PressableScale';
import { colors } from '@/theme';

export function BackButton({ onPress }: { onPress?: () => void }) {
  return (
    // With no screen to go back to (a link opened straight to this page, e.g. in a browser), go Home instead.
    <PressableScale onPress={onPress ?? (() => (router.canGoBack() ? router.back() : router.replace('/')))} hitSlop={8} accessibilityLabel="Back">
      <View className="h-10 w-10 items-center justify-center rounded-full border border-line bg-surface">
        <ChevronLeft size={22} color={colors.ink} />
      </View>
    </PressableScale>
  );
}
