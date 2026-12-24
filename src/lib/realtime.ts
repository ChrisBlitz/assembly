import NetInfo from '@react-native-community/netinfo';
import { useEffect, useId, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { supabase } from '@/lib/supabase';

/**
 * One Supabase Realtime channel per screen, with the hard parts handled:
 *  - Row Level Security decides which changes arrive (you only receive rows you could read).
 *  - When the channel errors, times out or closes it is rebuilt with backoff (1s, 2s, 4s … 30s).
 *  - After any gap (reconnect, back online, app back from the background) `onResync` runs, so the screen refetches what
 *    it missed — realtime only delivers changes that happen while connected.
 * `status` lets a screen fall back to light polling only while live updates are down.
 */
export type LiveStatus = 'connecting' | 'live' | 'down';
export type LiveSpec = { table: string; filter?: string; event?: 'INSERT' | 'UPDATE' | 'DELETE' | '*' };
export type LiveChange = { table: string; eventType: 'INSERT' | 'UPDATE' | 'DELETE'; new: Record<string, any>; old: Record<string, any> };

export function useLiveChanges(name: string | null, specs: LiveSpec[], onChange: (c: LiveChange) => void, onResync: () => void): LiveStatus {
  const [status, setStatus] = useState<LiveStatus>('connecting');
  const [attempt, setAttempt] = useState(0);
  // Two screens can watch the same thing at once (the Inbox tab and Notifications). Supabase hands back the SAME channel for a
  // repeated name, and a subscribed channel refuses new listeners, so every hook instance gets its own channel name.
  const instance = useId();
  const handlers = useRef({ onChange, onResync });
  useEffect(() => { handlers.current = { onChange, onResync }; });
  const specKey = JSON.stringify(specs);
  const hadGap = useRef(false);

  useEffect(() => {
    if (!name) return;
    let retry: ReturnType<typeof setTimeout> | null = null;
    let closed = false;
    const channel = supabase.channel(`${name}:${instance}:${attempt}`);
    for (const s of JSON.parse(specKey) as LiveSpec[]) {
      channel.on('postgres_changes' as never, { event: s.event ?? '*', schema: 'public', table: s.table, ...(s.filter ? { filter: s.filter } : {}) } as never,
        (p: { eventType: LiveChange['eventType']; new: Record<string, any>; old: Record<string, any> }) => handlers.current.onChange({ table: s.table, eventType: p.eventType, new: p.new ?? {}, old: p.old ?? {} }));
    }
    channel.subscribe((st) => {
      if (closed) return;
      if (st === 'SUBSCRIBED') {
        setStatus('live');
        if (hadGap.current || attempt > 0) { hadGap.current = false; handlers.current.onResync(); }
      } else if (st === 'CHANNEL_ERROR' || st === 'TIMED_OUT' || st === 'CLOSED') {
        setStatus('down');
        hadGap.current = true;
        if (!retry) retry = setTimeout(() => setAttempt((n) => n + 1), Math.min(30_000, 1000 * 2 ** Math.min(attempt, 5)));
      }
    });
    return () => { closed = true; if (retry) clearTimeout(retry); supabase.removeChannel(channel); };
  }, [name, specKey, attempt]);

  // Coming back to the app, or back online: catch up on whatever happened meanwhile.
  useEffect(() => {
    if (!name) return;
    const app = AppState.addEventListener('change', (s) => { if (s === 'active') handlers.current.onResync(); else hadGap.current = true; });
    let wasOffline = false;
    const net = NetInfo.addEventListener((n) => {
      const offline = n.isConnected === false || n.isInternetReachable === false;
      if (offline) { wasOffline = true; hadGap.current = true; }
      else if (wasOffline) { wasOffline = false; handlers.current.onResync(); setAttempt((a) => a + 1); }
    });
    return () => { app.remove(); net(); };
  }, [name]);

  return name ? status : 'down';
}

/** A short random id (RFC 4122 v4 shape) for idempotent sends: a retry with the same id is stored once. */
export function newClientId(): string {
  const r = () => Math.floor(Math.random() * 0x10000).toString(16).padStart(4, '0');
  return `${r()}${r()}-${r()}-4${r().slice(1)}-${(8 + Math.floor(Math.random() * 4)).toString(16)}${r().slice(1)}-${r()}${r()}${r()}`;
}
