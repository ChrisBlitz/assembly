import AsyncStorage from '@react-native-async-storage/async-storage';
import { X } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { PressableScale } from '@/components/ui/PressableScale';
import { RoleChip } from '@/components/ui/MatchBadge';
import { Text } from '@/components/ui/Text';
import { colors } from '@/theme';

const KEY = 'assembly.hint.fitChips.v1';

/** One-time explanation of the orange role chips on Discover. Dismissed for good on this device. */
export function FitHint() {
  const [show, setShow] = useState(false);
  useEffect(() => { AsyncStorage.getItem(KEY).then((v) => setShow(!v)).catch(() => {}); }, []);
  if (!show) return null;
  const dismiss = () => { setShow(false); AsyncStorage.setItem(KEY, '1').catch(() => {}); };
  return (
    <View accessibilityRole="summary" className="flex-row items-center gap-3 rounded-2xl border border-line bg-surface py-2 pl-3.5 pr-1">
      <RoleChip title="Role" fits />
      <Text variant="body" className="flex-1 text-[13.5px] leading-[19px] text-mute">Orange roles use your skills. The % is how well the project matches your profile.</Text>
      <PressableScale onPress={dismiss} hitSlop={6} to={0.9} accessibilityLabel="Dismiss tip">
        <View className="h-11 w-11 items-center justify-center"><X size={18} color={colors.faint} /></View>
      </PressableScale>
    </View>
  );
}
