import { View } from 'react-native';
import { Alert } from '@/lib/alert';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { Text } from '@/components/ui/Text';
import { friendlyMessage } from '@/lib/errors';
import { useBlocks } from '@/lib/safety';
import { useStore } from '@/lib/store';

/** The people you've blocked, with a way to undo it. */
export function BlockedSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { ids, unblock } = useBlocks();
  const users = useStore((s) => s.users);
  return (
    <Sheet visible={visible} onClose={onClose} title="Blocked people">
      <View className="gap-3">
        {ids.length === 0 ? <Text variant="meta" className="py-2 text-[14px] leading-[20px]">You haven’t blocked anyone. If you do, they’ll be listed here and you can undo it any time.</Text> : null}
        {ids.map((id) => {
          const u = users.find((x) => x.id === id);
          return (
            <View key={id} className="flex-row items-center gap-3">
              {u ? <Avatar user={u} size={40} /> : <View className="h-10 w-10 rounded-full bg-raised" />}
              <Text variant="strong" className="flex-1 text-[15px]" numberOfLines={1}>{u?.name ?? 'Someone who left Assembly'}</Text>
              <Button label="Unblock" variant="secondary" size="sm" onPress={() => unblock(id).catch((e) => Alert.alert('Couldn’t unblock', friendlyMessage(e)))} />
            </View>
          );
        })}
      </View>
    </Sheet>
  );
}
