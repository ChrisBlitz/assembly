/**
 * Browser only: on large windows the whole interface is drawn 25% bigger, the same as pressing Cmd/Ctrl-+ once, because the
 * design reads better that way on desktop monitors. Windows narrower than MIN_WIDTH keep the normal size. Layout code divides
 * the window width by `pageZoom()` so its breakpoints match what is really on screen. A screen that is already laid out for
 * the full window (the setup flow) switches it off while it is open with `setPageZoom(false)`.
 */
const FACTOR = 1.25;
const MIN_WIDTH = 1400;
let enabled = true;

export const pageZoom = (): number => (enabled && typeof window !== 'undefined' && window.innerWidth >= MIN_WIDTH ? FACTOR : 1);

const apply = () => { if (typeof document !== 'undefined') document.documentElement.style.zoom = pageZoom() === 1 ? '' : String(FACTOR); };

export function applyPageZoom(): void {
  if (typeof document === 'undefined') return;
  apply();
  window.addEventListener('resize', apply);
}

export function setPageZoom(on: boolean): void { enabled = on; apply(); }
