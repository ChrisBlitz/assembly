import type { TextStyle, ViewStyle } from 'react-native';

/**
 * Screen layout helpers shared by every screen. This is the NATIVE version: phones always get the mobile layout, so
 * these are constants / no-ops and native rendering is exactly what it was. The browser version (layout.web.ts) adds
 * the desktop sidebar, centred page widths and page titles.
 */
export type PageKind = 'wide' | 'detail' | 'reading' | 'form';
export type Shell = {
  /** Desktop browser (≥1024px): full sidebar. */
  desktop: boolean;
  /** Tablet or desktop browser (≥768px): sidebar or icon rail instead of the bottom tab bar. */
  wide: boolean;
  /** Width the sidebar takes (0 on phones). */
  sidebar: number;
  /** Width left for the page. */
  content: number;
  /** Room for two columns (≥960px of page): desktop-class layouts beyond the window width alone. */
  roomy: boolean;
};

export function useShell(): Shell {
  return NATIVE;
}
const NATIVE: Shell = { desktop: false, wide: false, sidebar: 0, content: 0, roomy: false };

/** Cards per row in a grid. Phones: always one. */
export function useGridCols(_minCard = 340, _gap = 12, _max = 3): number {
  return 1;
}

/**
 * Extra style that centres a page (or its header) at a sensible width on large screens. Nothing on phones.
 * `top: false` for a scroll body that sits under its own header (the header already has the top padding).
 */
export function usePage(_kind: PageKind, _top = true): ViewStyle | undefined {
  return undefined;
}

/** Horizontal padding for a full-width bar (e.g. a fixed bottom action bar) so its contents line up with the page. */
export function useBarInset(_kind: PageKind): ViewStyle | undefined {
  return undefined;
}

/** Sets the browser tab title while the screen is focused (`false`: leave it to the page). Nothing on phones. */
export function usePageTitle(_title: string | null | undefined | false): void {}

/** The web design's serif (page titles, project names, pitches). Phones keep Geist everywhere: undefined. */
export const SERIF: TextStyle | undefined = undefined;

// Browser-only shell measurements (see layout.web.ts); never used on phones.
export const RAIL = 0;
export const SUBNAV = 0;
export function sectionOf(_pathname: string): 'discover' | 'project' | null {
  return null;
}
