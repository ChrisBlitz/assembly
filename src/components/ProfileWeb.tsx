import type { ReactNode } from 'react';

/** The browser's Profile page (ProfileWeb.web.tsx). Phones keep the existing Profile screen, so this renders nothing there. */
export function ProfileWeb(_props: { onShare: () => void; onEdit: () => void; githubSlot: ReactNode }): ReactNode {
  return null;
}
