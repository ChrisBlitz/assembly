import { router } from 'expo-router';
import { MessageCircle } from 'lucide-react-native';
import { View } from 'react-native';
import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import { useCanMessage } from '@/lib/messaging';
import { useStore } from '@/lib/store';
import { colors } from '@/theme';

/** "Message" on someone's profile, shown only when the database allows you to write to them. */
export function MessageButton({ userId }: { userId: string }) {
  const me = useStore((s) => s.me);
  const can = useCanMessage(userId, me.id);
  if (userId === me.id || !can.data) return null;
  return (
    <PressableScale onPress={() => router.push(`/chat/${userId}`)} hitSlop={8} to={0.92} accessibilityLabel="Send a message">
      <View className="h-10 flex-row items-center gap-2 rounded-full border border-line bg-surface/90 px-4"><MessageCircle size={16} color={colors.ink} /><Text variant="strong" className="text-[14px]">Message</Text></View>
    </PressableScale>
  );
}
