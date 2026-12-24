import { router } from 'expo-router';
import { Send } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, TextInput, View, type ListRenderItemInfo } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar } from '@/components/ui/Avatar';
import { Tx } from '@/components/web/ui';
import { BackButton } from '@/components/ui/BackButton';
import { EmptyState } from '@/components/ui/EmptyState';
import { InlineBanner } from '@/components/ui/InlineBanner';
import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import { friendlyMessage } from '@/lib/errors';
import { shortAgo } from '@/lib/format';
import { select, warn } from '@/lib/haptics';
import { DM_MAX, useCanMessage, useThread, type DM } from '@/lib/messaging';
import { useIsOnline } from '@/lib/presence';
import { useStore } from '@/lib/store';
import { colors } from '@/theme';
import { MessageCircle } from 'lucide-react-native';
import { useBarInset, usePage, usePageTitle, useShell } from '@/lib/layout';

const WEB = Platform.OS === 'web';
const clock = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

/**
 * A 1:1 conversation, live (the /chat/[id] screen, and the right-hand pane of the desktop Inbox when `embedded`). Your messages appear immediately (sending → sent), wait as "queued" while you're offline
 * and go out when you reconnect, and show "Not sent · Tap to retry" if the server refused. Read receipts and the other
 * person's online dot update live. The database decides whether you may write to them.
 */
export function ChatThread({ otherId: id, embedded }: { otherId: string | undefined; embedded?: boolean }) {
  const safe = useSafeAreaInsets();
  const insets = embedded ? { top: 0, bottom: 0 } : safe;
  // Browser layout (no-ops on phones): centred page width; the desktop Inbox pane fills its column instead.
  const page = usePage('reading');
  const pageBody = usePage('reading', false);
  const bar = useBarInset('reading');
  const { wide } = useShell();
  const head = embedded ? undefined : page;
  const body = embedded ? { width: '100%' as const, maxWidth: 808, alignSelf: 'center' as const, paddingHorizontal: 24, paddingVertical: 24 } : pageBody;
  const me = useStore((s) => s.me);
  const other = useStore((s) => s.users.find((u) => u.id === id));
  usePageTitle(embedded ? false : other?.name ?? 'Messages');
  const online = useIsOnline(id);
  const t = useThread(me.id, id);
  const can = useCanMessage(id, me.id);
  const [text, setText] = useState('');
  const [error, setError] = useState<string>();
  const list = useRef<FlatList<DM>>(null);
  const messages = t.messages;
  const lastMine = [...messages].reverse().find((m) => m.fromId === me.id && m.status === 'sent');
  const allowed = can.data !== false || messages.some((m) => m.fromId === id);

  useEffect(() => { if (messages.length) setTimeout(() => list.current?.scrollToEnd({ animated: true }), 50); }, [messages.length]);

  const send = async () => {
    const body = text.trim();
    if (!body) return;
    if (body.length > DM_MAX) { setError(`Keep it to ${DM_MAX.toLocaleString()} characters.`); warn(); return; }
    setText(''); setError(undefined); select();
    try { await t.send(body); } catch (e) { setError(friendlyMessage(e)); setText(body); }
  };

  if (!id || id === me.id) return <View className="flex-1 bg-bg px-5" style={{ paddingTop: insets.top + 8 }}><BackButton /><EmptyState icon={MessageCircle} title="Conversation not found" body="Pick someone to message from a profile or a team." actionLabel="Back" onAction={() => router.back()} /></View>;

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }} className="bg-bg">
      <View style={[{ paddingTop: insets.top + (embedded ? 14 : 8) }, head]} className="flex-row items-center gap-3 border-b border-line px-4 pb-3">
        {embedded ? null : <BackButton />}
        <PressableScale onPress={() => other && router.push(`/u/${other.id}`)} disabled={!other} haptic={false} to={0.98}>
          <View className="flex-row items-center gap-2.5">
            <View>
              {other ? <Avatar user={other} size={36} /> : <View className="h-9 w-9 rounded-full bg-raised" />}
              {online ? <View accessibilityLabel="Online" className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-bg bg-live" /> : null}
            </View>
            <View>
              <Text variant="strong" className="text-[16px] font-semibold" numberOfLines={1}>{other?.name ?? 'Assembly member'}</Text>
              <Text variant="caption" className="text-[12px]">{online ? 'Online now' : t.live === 'live' ? 'Offline' : 'Reconnecting…'}</Text>
            </View>
          </View>
        </PressableScale>
      </View>

      {t.error ? <View className="px-4 pt-3"><InlineBanner message={friendlyMessage(t.error)} actionLabel="Retry" onAction={() => t.refetch()} /></View> : null}

      <FlatList
        ref={list}
        data={messages}
        keyExtractor={(m) => m.clientId ?? m.id}
        contentContainerStyle={[{ padding: 16, gap: 6, flexGrow: 1, justifyContent: messages.length ? 'flex-end' : 'center' }, body]}
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => list.current?.scrollToEnd({ animated: false })}
        ListEmptyComponent={t.isLoading ? undefined : <Text variant="caption" className="text-center text-[13px]">{allowed ? `Say hi to ${other?.name.split(' ')[0] ?? 'them'}.` : 'You can message teammates, founders you applied to, and people who wrote to you.'}</Text>}
        renderItem={({ item: m, index }: ListRenderItemInfo<(typeof messages)[number]>) => {
          const mine = m.fromId === me.id;
          // Browsers: breathing room between runs of one person's messages, and a time under the last of each run.
          const prev = messages[index - 1], next = messages[index + 1];
          const runEnd = !next || next.fromId !== m.fromId || new Date(next.createdAt).getTime() - new Date(m.createdAt).getTime() > 5 * 60_000;
          const runStart = !prev || prev.fromId !== m.fromId || new Date(m.createdAt).getTime() - new Date(prev.createdAt).getTime() > 5 * 60_000;
          if (embedded) {
            // Desktop Inbox (web design): flat messages, the person's name and the time above the first of each run, no bubbles.
            const who = mine ? me : other;
            return (
              <View style={{ flexDirection: 'row', gap: 10, marginTop: runStart && index > 0 ? 14 : 0 }}>
                <View style={{ width: 28 }}>{runStart && who ? <Avatar user={who} size={28} /> : null}</View>
                <View style={{ flex: 1, gap: 2 }}>
                  {runStart ? <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}><Tx s={13} w={600}>{mine ? 'You' : who?.name ?? 'Member'}</Tx><Tx mono s={12} tone="ink3">{clock(m.createdAt)}</Tx></View> : null}
                  <PressableScale disabled={m.status !== 'failed'} onPress={() => t.retry(m)} haptic={false} to={0.995} accessibilityLabel={m.status === 'failed' ? 'Not sent. Tap to retry' : undefined}>
                    <Tx s={14} tone="ink2" lh={1.5} style={{ opacity: m.status === 'sending' || m.status === 'queued' ? 0.6 : 1 }}>{m.body}</Tx>
                  </PressableScale>
                  {mine && m.status !== 'sent' ? <Tx mono s={12} tone={m.status === 'failed' ? 'orx' : 'ink3'}>{m.status === 'sending' ? 'Sending…' : m.status === 'queued' ? 'Waiting for connection' : 'Not sent · tap to retry'}</Tx>
                    : m === lastMine ? <Tx mono s={12} tone="ink3">{m.readAt ? `Read ${shortAgo(m.readAt)}` : `Sent ${shortAgo(m.createdAt)}`}</Tx> : null}
                </View>
              </View>
            );
          }
          return (
            <View style={WEB && runStart && index > 0 ? { marginTop: 10 } : undefined} className={mine ? 'items-end' : 'items-start'}>
              <PressableScale disabled={m.status !== 'failed'} onPress={() => t.retry(m)} haptic={false} to={0.98} accessibilityLabel={m.status === 'failed' ? 'Not sent. Tap to retry' : undefined}>
                <View style={{ maxWidth: wide ? 520 : 290, opacity: m.status === 'sending' || m.status === 'queued' ? 0.65 : 1 }} className={`rounded-2xl px-3.5 py-2.5 ${mine ? 'bg-ink' : 'border border-line bg-surface'}`}>
                  <Text variant="body" className={`text-[15px] leading-[21px] ${mine ? 'text-white' : 'text-ink'}`}>{m.body}</Text>
                </View>
              </PressableScale>
              {mine && m.status !== 'sent' ? (
                <Text variant="caption" className={`mt-0.5 text-[12px] ${m.status === 'failed' ? 'text-idea' : ''}`}>{m.status === 'sending' ? 'Sending…' : m.status === 'queued' ? 'Waiting for connection' : 'Not sent · Tap to retry'}</Text>
              ) : m === lastMine ? <Text variant="caption" className="mt-0.5 text-[12px]">{WEB ? `${clock(m.createdAt)} · ` : ''}{m.readAt ? `Read ${shortAgo(m.readAt)}` : `Sent ${shortAgo(m.createdAt)}`}</Text>
              : WEB && runEnd ? <Text variant="caption" className="mt-0.5 text-[12px]">{clock(m.createdAt)}</Text> : null}
            </View>
          );
        }}
      />

      {allowed ? (
        <View style={[{ paddingBottom: insets.bottom + 8 }, embedded ? { paddingHorizontal: 16 } : bar]} className="gap-1 border-t border-line bg-surface px-3 pt-2">
          {error ? <Text variant="caption" className="px-1 text-[12px] text-idea">{error}</Text> : null}
          <View style={embedded ? { width: '100%', maxWidth: 760, alignSelf: 'center' } : undefined} className="flex-row items-end gap-2">
            <TextInput value={text} onChangeText={setText} placeholder={WEB ? 'Message · Enter to send, Shift+Enter for a new line' : 'Message'} placeholderTextColor={colors.faint} multiline maxLength={DM_MAX + 50}
              // Browsers: Enter sends, Shift+Enter adds a line (phones keep the return key as a new line).
              onKeyPress={WEB ? (e) => { const k = e.nativeEvent as unknown as { key: string; shiftKey?: boolean; preventDefault?: () => void }; if (k.key === 'Enter' && !k.shiftKey) { (e as unknown as { preventDefault: () => void }).preventDefault(); void send(); } } : undefined}
              accessibilityLabel={`Message ${other?.name ?? ''}`} style={WEB ? { minHeight: 46, maxHeight: 160, outlineStyle: 'none' as never } : undefined} className="max-h-28 flex-1 rounded-2xl border border-line bg-bg px-3.5 py-2.5 text-[15px] text-ink" />
            <PressableScale onPress={send} disabled={!text.trim()} to={0.9} accessibilityLabel="Send">
              <View className={`h-10 w-10 items-center justify-center rounded-full ${text.trim() ? 'bg-ink' : 'bg-raised'}`}><Send size={18} color={text.trim() ? colors.onInk : colors.faint} /></View>
            </PressableScale>
          </View>
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}
