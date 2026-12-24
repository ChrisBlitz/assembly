import type { ReactNode } from 'react';

/** The browser's Discover header (DiscoverHeader.web.tsx). Phones keep the existing header in the Discover screen, so this renders nothing there. */
export function DiscoverHeader(_props: { scope: 'seats' | 'all'; query: string; onQuery: (q: string) => void; searchRef: unknown; onFocus: () => void; onBlur: () => void; filterCount: number; onOpenFilters: () => void }): ReactNode {
  return null;
}
