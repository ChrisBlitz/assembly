import NetInfo from '@react-native-community/netinfo';
import { AppState } from 'react-native';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef } from 'react';
import { toError } from '@/lib/errors';
import { newClientId, useLiveChanges, type LiveStatus } from '@/lib/realtime';
import { supabase } from '@/lib/supabase';
import { mergeMessage, type DM } from '@/lib/messageMerge';
export { mergeMessage };

/**
 * 1:1 direct messages, live (migration 045).
 *  - Sending is optimistic: the bubble appears at once as "sending", then turns into the stored message.
 *  - Every send carries a client id; a retry after a dropped connection is stored once (the database refuses a
 *    duplicate, which we treat as "it already went through").
 *  - Offline, messages wait as "queued" and go out when the connection returns; a real failure shows "tap to retry".
 *  - Incoming messages arrive over Realtime; after any gap the thread refetches so nothing is missed.
 * Who may message whom is decided by the database (can_message: teammates, applicant ↔ founder, a recruiting founder
 * reaching out, and replies), and blocks apply both ways.
 */
export const DM_MAX = 1000;
export type { DM, DMStatus } from '@/lib/messageMerge';
export interface Conversation { otherId: string; lastBody: string; lastAt: string; lastFromMe: boolean; unread: number; canReply: boolean }

export const threadKey = (meId: string, otherId: string) => ['dm-thread', meId, otherId] as const;
export const conversationsKey = (meId: string) => ['dm-conversations', meId] as const;

const toDM = (r: any): DM => ({ id: r.id, clientId: r.client_id ?? undefined, fromId: r.sender_id, toId: r.recipient_id, body: r.body, createdAt: r.created_at, readAt: r.read_at ?? undefined, status: 'sent' });



export function useConversations(meId: string | undefined) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: conversationsKey(meId ?? ''), enabled: !!meId, staleTime: 15_000, retry: 0,
    queryFn: async (): Promise<Conversation[]> => {
      const { data, error } = await supabase.rpc('my_conversations');
      if (error) throw toError(error);
      return ((data ?? []) as any[]).map((r) => ({ otherId: r.other_id, lastBody: r.last_body, lastAt: r.last_at, lastFromMe: r.last_from_me, unread: r.unread, canReply: r.can_reply }));
    },
  });
  const refresh = useCallback(() => { if (meId) void qc.invalidateQueries({ queryKey: conversationsKey(meId) }); }, [qc, meId]);
  const status = useLiveChanges(meId ? `dm-list:${meId}` : null,
    [{ table: 'direct_messages', filter: `recipient_id=eq.${meId}` }, { table: 'direct_messages', filter: `sender_id=eq.${meId}` }], refresh, refresh);
  return { ...q, live: status };
}

async function insertDM(meId: string, otherId: string, body: string, clientId: string): Promise<DM | 'duplicate'> {
  const { data, error } = await supabase.from('direct_messages').insert({ sender_id: meId, recipient_id: otherId, body, client_id: clientId }).select('*').single();
  if (error) { if (error.code === '23505') return 'duplicate'; throw toError(error); }
  return toDM(data);
}

const isOffline = async () => { const n = await NetInfo.fetch(); return n.isConnected === false || n.isInternetReachable === false; };

function patch(qc: QueryClient, key: readonly unknown[], fn: (l: DM[]) => DM[]) { qc.setQueryData<DM[]>(key, (old) => fn(old ?? [])); }

export function useThread(meId: string, otherId: string | undefined) {
  const qc = useQueryClient();
  const key = threadKey(meId, otherId ?? '');
  const q = useQuery({
    queryKey: key, enabled: !!otherId, staleTime: 10_000, retry: 0,
    queryFn: async (): Promise<DM[]> => {
      const { data, error } = await supabase.from('direct_messages').select('*')
        .or(`and(sender_id.eq.${meId},recipient_id.eq.${otherId}),and(sender_id.eq.${otherId},recipient_id.eq.${meId})`)
        .order('created_at', { ascending: false }).limit(200);
      if (error) throw toError(error);
      const stored = ((data ?? []) as any[]).map(toDM).reverse();
      // Keep anything still sending/queued/failed on top of what the server returned.
      const local = (qc.getQueryData<DM[]>(key) ?? []).filter((m) => m.status !== 'sent' && !stored.some((s) => s.clientId && s.clientId === m.clientId));
      return local.reduce(mergeMessage, stored);
    },
  });

  const markRead = useCallback(() => {
    if (!otherId) return;
    supabase.rpc('mark_conversation_read', { p_other: otherId }).then(({ data }) => {
      if (data) { void qc.invalidateQueries({ queryKey: conversationsKey(meId) }); void qc.invalidateQueries({ queryKey: ['notifications'] }); }
    });
  }, [qc, meId, otherId]);

  const resync = useCallback(() => { void q.refetch(); markRead(); }, [q, markRead]);
  const live: LiveStatus = useLiveChanges(otherId ? `dm:${meId}:${otherId}` : null,
    [{ table: 'direct_messages', filter: `recipient_id=eq.${meId}` }, { table: 'direct_messages', filter: `sender_id=eq.${meId}` }],
    (c) => {
      const r = c.eventType === 'DELETE' ? c.old : c.new;
      const between = (r.sender_id === meId && r.recipient_id === otherId) || (r.sender_id === otherId && r.recipient_id === meId);
      if (!between) return;
      if (c.eventType === 'DELETE') patch(qc, key, (l) => l.filter((m) => m.id !== r.id));
      // Only mark it read if the person can see it: a browser tab in the background stays connected (phones suspend),
      // so without this a read receipt would show for a message nobody has looked at. Coming back resyncs and marks it.
      else { patch(qc, key, (l) => mergeMessage(l, toDM(r))); if (r.sender_id === otherId && AppState.currentState === 'active') markRead(); }
    }, resync);

  useEffect(() => { markRead(); }, [markRead]);

  // Messages waiting for a connection go out as soon as it's back.
  const flushing = useRef(false);
  const deliver = useCallback(async (m: DM) => {
    patch(qc, key, (l) => mergeMessage(l, { ...m, status: 'sending' }));
    try {
      const saved = await insertDM(meId, m.toId, m.body, m.clientId!);
      if (saved === 'duplicate') { patch(qc, key, (l) => mergeMessage(l, { ...m, status: 'sent' })); void q.refetch(); }
      else patch(qc, key, (l) => mergeMessage(l, { ...saved, clientId: m.clientId }));
      void qc.invalidateQueries({ queryKey: conversationsKey(meId) });
    } catch {
      patch(qc, key, (l) => mergeMessage(l, { ...m, status: 'failed' }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qc, meId, otherId]);

  useEffect(() => NetInfo.addEventListener(async (n) => {
    if (n.isConnected === false || n.isInternetReachable === false || flushing.current) return;
    const queued = (qc.getQueryData<DM[]>(key) ?? []).filter((m) => m.status === 'queued');
    if (!queued.length) return;
    flushing.current = true;
    for (const m of queued) await deliver(m);
    flushing.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [deliver]);

  const send = useCallback(async (text: string) => {
    const body = text.trim();
    if (!otherId || !body) return;
    if (body.length > DM_MAX) throw new Error(`Keep it to ${DM_MAX.toLocaleString()} characters.`);
    const m: DM = { id: `local-${newClientId()}`, clientId: newClientId(), fromId: meId, toId: otherId, body, createdAt: new Date().toISOString(), status: 'sending' };
    if (await isOffline()) { patch(qc, key, (l) => mergeMessage(l, { ...m, status: 'queued' })); return; }
    await deliver(m);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qc, meId, otherId, deliver]);

  const retry = useCallback((m: DM) => deliver(m), [deliver]);
  return { ...q, messages: q.data ?? [], send, retry, live };
}

/** Can I start a conversation with this person? (teammates, applicant ↔ founder, a recruiting founder, or a reply) */
export function useCanMessage(otherId: string | undefined, meId: string) {
  return useQuery({
    queryKey: ['can-message', otherId], enabled: !!otherId && otherId !== meId, staleTime: 5 * 60_000, retry: 0,
    queryFn: async () => { const { data } = await supabase.rpc('can_message', { other: otherId }); return !!data; },
  });
}
