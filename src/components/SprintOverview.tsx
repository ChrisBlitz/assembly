import type { Project, User } from '@/types';

/** The browser's Home project card (SprintOverview.web.tsx). Phones keep the card in the Home screen, so this renders nothing there. */
export function SprintOverview(_props: { project: Project; me: User }) {
  return null;
}
