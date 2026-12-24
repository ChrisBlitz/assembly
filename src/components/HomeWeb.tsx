import type { ReactNode } from 'react';
import type { Project, Role, User } from '@/types';

export type HomeSeat = { p: Project; role: Role; score: number };

/** The browser's Home page body (HomeWeb.web.tsx). Phones keep the existing Home sections, so this renders nothing there. */
export function HomeDesktop(_props: { me: User; current: Project | null; seats: HomeSeat[]; seatTotal?: number; mine: Project[] }): ReactNode {
  return null;
}
