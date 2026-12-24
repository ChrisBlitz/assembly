import { router } from 'expo-router';
import { View } from 'react-native';
import { Avatar } from '@/components/ui/Avatar';
import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import { shortAgo } from '@/lib/format';
import { useConversations } from '@/lib/messaging';
import { useOnline } from '@/lib/presence';
import { colors } from '@/theme';
import type { User } from '@/types';

import { WEB_EXTRA } from '@/theme/webTokens';
/** Direct messages, newest first, live: unread counts, last line, and who's online. */
export function Conversations({ meId, users, onOpen, selectedId, query }: { meId: string; users: User[];
  /** Desktop Inbox: open the conversation in the pane beside the list instead of on its own screen. */
  onOpen?: (otherId: string) => void; selectedId?: string; query?: string }) {
  const q = useConversations(meId);
  const online = useOnline();
  const needle = (query ?? '').trim().toLowerCase();
  const items = (q.data ?? []).filter((c) => users.some((u) => u.id === c.otherId)).filter((c) => !needle || users.find((u) => u.id === c.otherId)!.name.toLowerCase().includes(needle) || (c.lastBody ?? '').toLowerCase().includes(needle));
  if (!items.length) return null;
  return (
    <View className="gap-2">
      <Text variant="label" className="px-1">Direct messages</Text>
      <View className="overflow-hidden rounded-2xl border border-line bg-surface">
        {items.map((c, i) => {
          const u = users.find((x) => x.id === c.otherId)!;
          return (
            <PressableScale key={c.otherId} onPress={() => (onOpen ? onOpen(c.otherId) : router.push(`/chat/${c.otherId}`))} to={0.99} haptic={false}
              accessibilityLabel={`${u.name}${c.unread ? `, ${c.unread} unread` : ''}: ${c.lastBody}`}>
              <View style={onOpen ? { borderLeftWidth: 3, borderLeftColor: selectedId === c.otherId ? colors.ink : 'transparent' } : undefined}
                className={`flex-row items-center gap-3 px-4 py-3.5 ${i ? 'border-t border-line' : ''} ${selectedId === c.otherId ? 'bg-raised' : ''}`}>
                <View>
                  <Avatar user={u} size={40} />
                  {online.has(u.id) ? <View className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-surface bg-live" /> : null}
                </View>
                <View className="flex-1 gap-0.5">
                  <View className="flex-row items-baseline justify-between gap-2">
                    <Text variant="strong" className={`flex-1 text-[15px] ${c.unread ? 'font-semibold' : ''}`} numberOfLines={1}>{u.name}</Text>
                    <Text variant="caption" className="text-[12px]">{shortAgo(c.lastAt)}</Text>
                  </View>
                  <View className="flex-row items-center gap-2">
                    <Text variant="caption" className={`flex-1 text-[13px] ${c.unread ? 'text-ink' : ''}`} numberOfLines={1}>{c.lastFromMe ? 'You: ' : ''}{c.lastBody}</Text>
                    {c.unread ? (onOpen ? <View style={{ minWidth: 20, height: 20, paddingHorizontal: 6, borderRadius: 6, borderWidth: 1, borderColor: WEB_EXTRA.matchBorder, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' }}><Text variant="strong" style={{ color: colors.accentInk, fontSize: 12, lineHeight: 14 }}>{c.unread}</Text></View> : <View className="min-w-[20px] items-center rounded-full bg-ink px-1.5 py-0.5"><Text variant="strong" className="text-[12px] text-white">{c.unread}</Text></View>) : null}
                  </View>
                </View>
              </View>
            </PressableScale>
          );
        })}
      </View>
    </View>
  );
}
