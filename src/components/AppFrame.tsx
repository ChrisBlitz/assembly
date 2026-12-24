import type { ReactNode } from 'react';

/**
 * The frame around the signed-in app. On phones the screens fill the window and the tab bar lives in the tabs layout,
 * so this renders its children as they are. The browser version (AppFrame.web.tsx) adds the desktop sidebar.
 */
export function AppFrame({ children }: { enabled: boolean; children: ReactNode }) {
  return <>{children}</>;
}
