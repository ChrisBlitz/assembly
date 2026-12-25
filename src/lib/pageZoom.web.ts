import { useSyncExternalStore } from 'react';
/**
 * Browser only: on windows at least MIN_WIDTH wide the whole interface is drawn 25% bigger, the same as pressing Cmd/Ctrl-+ once, because the
 * design reads better that way on desktop monitors. Windows narrower than MIN_WIDTH keep the normal size. Layout code divides
 * the window width by `pageZoom()` so its breakpoints match what is really on screen. A screen that is already laid out for
 * the full window (the setup flow) switches it off while it is open with `setPageZoom(false)`.
 */
const FACTOR = 1;   // every page is drawn at the same size, the design's real size (1.25 would draw all of them 25% bigger)
const MIN_WIDTH = 1200;
let enabled = true;
let boost = 1;   // an extra multiplier a single page may ask for (the Roadmap draws itself 25% bigger still)

export const pageZoom = (): number => (enabled && typeof window !== 'undefined' && window.innerWidth >= MIN_WIDTH ? FACTOR * boost : 1);

const listeners = new Set<() => void>();
const apply = () => {
  if (typeof document !== 'undefined') document.documentElement.style.zoom = pageZoom() === 1 ? '' : String(pageZoom());
  listeners.forEach((l) => l());   // layouts that depend on the zoom redraw, so they never use an out-of-date value
};
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
/** The current zoom, as a hook: a screen using it redraws whenever the zoom changes (a page turning it off or on). */
export const usePageZoom = (): number => useSyncExternalStore(subscribe, pageZoom, () => 1);

export function applyPageZoom(): void {
  if (typeof document === 'undefined') return;
  apply();
  window.addEventListener('resize', apply);
}

export function setPageZoom(on: boolean): void { enabled = on; apply(); }

export function setPageZoomBoost(n: number): void { boost = n; apply(); }
