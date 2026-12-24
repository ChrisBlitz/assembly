import type { ReactNode } from 'react';

export type EmptyRescue = { key: string; label: string; n: number };
export type DiscoverEmptyProps = { searching: boolean; query: string; rescues: EmptyRescue[]; suggestions: string[]; onClear: () => void; onRescue: (key: string) => void; onSuggest: (t: string) => void };

/** The browser's "nothing matches" state for Discover (DiscoverEmpty.web.tsx). Phones keep the existing empty state, so this renders nothing there. */
export function DiscoverEmpty(_props: DiscoverEmptyProps): ReactNode {
  return null;
}
