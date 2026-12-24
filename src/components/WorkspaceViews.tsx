import type { ReactNode } from 'react';

export type WorkspaceViewName = 'board' | 'roadmap' | 'team' | 'notes' | 'contributions';

/** The browser's Board / Roadmap / Team / Contributions pages (WorkspaceViews.web.tsx). Phones keep the single workspace page, so this renders nothing there. */
export function WorkspaceViews(_props: Record<string, unknown> & { view: WorkspaceViewName; children?: ReactNode }) {
  return null;
}
