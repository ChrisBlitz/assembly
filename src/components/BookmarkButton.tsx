import { Bookmark } from 'lucide-react-native';
import { Alert } from '@/lib/alert';
import { View } from 'react-native';
import { PressableScale } from '@/components/ui/PressableScale';
import { friendlyMessage } from '@/lib/errors';
import { success } from '@/lib/haptics';
import { useSaved } from '@/lib/saved';
import { colors } from '@/theme';

/** Save / unsave a project. Filled blue when saved. */
export function BookmarkButton({ projectId, size = 20, plain }: { projectId: string; size?: number; plain?: boolean }) {
  const { saved, toggle } = useSaved();
  const on = saved.has(projectId);
  return (
    <PressableScale onPress={() => { success(); toggle(projectId).catch((e) => Alert.alert('Couldn’t save', friendlyMessage(e))); }} hitSlop={10} to={0.88} haptic={false} accessibilityLabel={on ? 'Remove from saved' : 'Save project'} pressed={on}>
      <View
        className={plain ? 'h-8 w-8 items-center justify-center' : 'h-10 w-10 items-center justify-center rounded-full border border-line bg-bg/70'}>
        <Bookmark size={size} color={on ? colors.ink : colors.mute} fill={on ? colors.ink : 'transparent'} />
      </View>
    </PressableScale>
  );
}
