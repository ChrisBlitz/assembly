import type { ReactNode } from 'react';
import type { AppNotification } from '@/types';

export type NotificationsWebProps = {
  items: AppNotification[]; unread: number; filter: 'all' | 'unread' | 'team' | 'applications' | 'projects'; setFilter: (f: 'all' | 'unread' | 'team' | 'applications' | 'projects') => void;
  onMarkAll: () => void; onOpen: (n: AppNotification, href?: string) => void; describeFor: (n: AppNotification) => { title: string; body?: string; href?: string };
  kindOf: (n: AppNotification) => string; loading: boolean; error?: ReactNode;
};

/** The browser's Notifications page (NotificationsWeb.web.tsx). Phones keep the existing screen, so this renders nothing there. */
export function NotificationsWeb(_props: NotificationsWebProps): ReactNode {
  return null;
}
