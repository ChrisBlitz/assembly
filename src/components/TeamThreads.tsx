import type { ReactNode } from 'react';

/** Browser Inbox: team threads (TeamThreads.web.tsx). Phones keep their existing Inbox, so these render nothing there. */
export function TeamThreadList(_props: { meId: string; selectedId?: string; onOpen: (projectId: string) => void; query?: string }): ReactNode { return null; }
export function TeamThreadView(_props: { projectId: string }): ReactNode { return null; }
