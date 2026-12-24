import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { supabase } from '@/lib/supabase';

/**
 * Who's online right now, through Supabase Realtime Presence: one shared channel, each signed-in person tracked while
 * the app is in the foreground and untracked when it goes to the background (the server also drops anyone whose
 * connection dies). Nothing is stored; it's live state only.
 */
const Ctx = createContext<Set<string>>(new Set());

export function PresenceProvider({ userId, children }: { userId: string | null; children: ReactNode }) {
  const [online, setOnline] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (!userId) return;
    const channel = supabase.channel('presence:online', { config: { presence: { key: userId } } });
    const sync = () => setOnline(new Set(Object.keys(channel.presenceState())));
    channel.on('presence', { event: 'sync' }, sync).on('presence', { event: 'join' }, sync).on('presence', { event: 'leave' }, sync);
    const track = () => channel.track({ at: new Date().toISOString() }).catch(() => {});
    channel.subscribe((st) => { if (st === 'SUBSCRIBED' && AppState.currentState === 'active') void track(); });
    const app = AppState.addEventListener('change', (s) => { if (s === 'active') void track(); else void channel.untrack().catch(() => {}); });
    return () => { app.remove(); void channel.untrack().catch(() => {}); supabase.removeChannel(channel); };
  }, [userId]);
  return <Ctx.Provider value={online}>{children}</Ctx.Provider>;
}

export const useOnline = () => useContext(Ctx);
export const useIsOnline = (userId?: string) => { const s = useContext(Ctx); return !!userId && s.has(userId); };
