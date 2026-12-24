import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { describe, notificationsKey, toNotification } from '@/lib/notifications';
import { keys, useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { toast } from '@/lib/toast';
import type { NotificationRow } from '@/types/database';

/**
 * Listens for new notifications for the signed-in user (Supabase Realtime), refreshes
 * the inbox + related data, and shows a toast. Renders nothing.
 */
export function NotificationWatcher() {
  const qc = useQueryClient();
  const me = useStore((s) => s.me);
  const users = useStore((s) => s.users);
  const projects = useStore((s) => s.projects);
  const applications = useStore((s) => s.applications);

  // Keep the latest data reachable from the long-lived subscription callback.
  const ctx = useRef({ users, projects, applications });
  ctx.current = { users, projects, applications };

  useEffect(() => {
    const channel = supabase
      .channel(`notifications:${me.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${me.id}` }, async (payload) => {
        const n = toNotification(payload.new as NotificationRow);
        // Pull fresh related rows first so the toast text can name the project/role.
        await Promise.all([
          qc.invalidateQueries({ queryKey: notificationsKey }),
          qc.invalidateQueries({ queryKey: keys.applications }),
          qc.invalidateQueries({ queryKey: keys.projects }),
        ]);
        const d = describe(n, ctx.current);
        toast.show({
          title: d.title,
          message: d.body,
          tone: n.type === 'application_declined' ? 'info' : 'success',
          actionLabel: d.href ? 'View' : undefined,
          onAction: d.href ? () => router.push(d.href as never) : undefined,
        });
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [me.id, qc]);

  return null;
}
