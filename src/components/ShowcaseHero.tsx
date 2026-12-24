import type { ReactNode } from 'react';
import type { Project, User } from '@/types';
import type { ShowcaseMember } from '@/lib/showcase';

/** The browser's "after shipping" card and credits list (ShowcaseHero.web.tsx). Phones keep the existing header, so this renders nothing there. */
export function ShowcaseHero(_props: { project: Project; members: ShowcaseMember[]; users: User[]; onShare: () => void; onOpenProject: () => void; footer?: ReactNode }): ReactNode {
  return null;
}
