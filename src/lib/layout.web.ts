import { useFocusEffect, usePathname } from 'expo-router';
import { useCallback } from 'react';
import { useWindowDimensions, type TextStyle, type ViewStyle } from 'react-native';
import { usePageZoom } from '@/lib/pageZoom';
import type { PageKind, Shell } from './layout';

/**
 * Browser layout. Breakpoints:
 *  - < 768px (phones, small windows): the mobile layout with the bottom tab bar, unchanged.
 *  - 768–1023px (tablets): a slim icon rail on the left.
 *  - ≥ 1024px (laptops, desktops): the full sidebar.
 * Pages are centred at a width that suits them instead of stretching across the screen.
 */
export const RAIL = 68;      // the icon rail (always, from 768px)
export const SUBNAV = 232;   // the contextual sidebar beside it (desktop, in sections that have one)

/** Which section of the app a path belongs to: it decides the contextual sidebar. */
export function sectionOf(pathname: string): 'discover' | 'project' | null {
  if (pathname === '/discover' || pathname === '/library' || pathname === '/shipped') return 'discover';
  if (/^\/(project|workspace|edit-project|showcase)\//.test(pathname) || pathname === '/requests' || pathname.startsWith('/applicant/')) return 'project';
  return null;
}
// Content widths (padding is added on top).
const MAX: Record<PageKind, number> = { wide: 1320, detail: 1160, reading: 840, form: 560 };

export function useShell(): Shell {
  const { width: windowWidth } = useWindowDimensions();
  const width = windowWidth / usePageZoom(); // what is really on screen once the page zoom is applied
  const desktop = width >= 1024;
  const wide = width >= 768;
  const pathname = usePathname();
  const sidebar = wide ? RAIL + (desktop && sectionOf(pathname) ? SUBNAV : 0) : 0;
  const content = width - sidebar;
  return { desktop, wide, sidebar, content, roomy: wide && content >= 960 };
}

/** Gutter beside every page (the same on every screen, so left edges line up). */
export const gutter = (desktop: boolean) => (desktop ? 36 : 24);

/** How many cards fit in a row when each needs at least `minCard` px (the width is the page's, not the window's). */
export function useGridCols(minCard = 340, gap = 12, max = 3): number {
  const { wide, desktop, content } = useShell();
  if (!wide) return 1;
  const w = Math.min(content - gutter(desktop) * 2, MAX.wide);
  return Math.max(1, Math.min(max, Math.floor((w + gap) / (minCard + gap))));
}

export function usePage(kind: PageKind, top = true): ViewStyle | undefined {
  const { wide, desktop } = useShell();
  if (!wide) return undefined;
  const pad = gutter(desktop);
  return { width: '100%', maxWidth: MAX[kind] + pad * 2, alignSelf: 'center', paddingHorizontal: pad, ...(top ? { paddingTop: desktop ? 28 : pad } : null) };
}

export function useBarInset(kind: PageKind): ViewStyle | undefined {
  const { wide, desktop, content } = useShell();
  if (!wide) return undefined;
  const pad = gutter(desktop);
  return { paddingHorizontal: Math.max(pad, (content - MAX[kind]) / 2) };
}

export function usePageTitle(title: string | null | undefined | false): void {
  useFocusEffect(useCallback(() => {
    if (title === false) return; // a part of a page that leaves the title to the page
    if (typeof document !== 'undefined') document.title = title ? `${title} · Assembly` : 'Assembly';
  }, [title]));
}

export type { PageKind, Shell };

export const SERIF: TextStyle | undefined = { fontFamily: 'Newsreader_500Medium', fontWeight: 'normal', letterSpacing: -0.2 };
