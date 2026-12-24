import type { Surface } from '@/lib/discoveryLog';
import type { Project } from '@/types';

/** The browser's Discover card (SeatCard.web.tsx). Phones use the existing card in ProjectListCard, so this renders nothing there. */
export function SeatCard(_props: { project: Project; score?: number; reasons?: string[]; surface?: Surface; rank?: number; fill?: boolean }) {
  return null;
}
