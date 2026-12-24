import { pageZoom } from '@/lib/pageZoom';
import { router, type Href } from 'expo-router';

/**
 * Card → full-screen open, the way iOS opens an App Store card.
 *
 * Tapping a project card measures where it sits on screen; a surface grows from exactly
 * that rect to fill the screen (CardExpandOverlay, mounted once at the root), and only
 * once it covers everything is the project page pushed — with no native slide
 * (`?from=card` turns the route's animation off in the root layout). Going back runs it
 * in reverse: the surface covers the page, the page is popped, and the surface shrinks
 * back into the card it came from.
 */

/** Anything that can report where it is on screen (a View's ref). */
export type Measurable = { measureInWindow: (cb: (x: number, y: number, width: number, height: number) => void) => void };

export type CardRect = { x: number; y: number; width: number; height: number };
export type ExpandRequest = { key: number; mode: 'open' | 'close'; projectId: string; rect: CardRect; radius: number; done: () => void };

let current: ExpandRequest | null = null;
let busy = false;
let reduced = false;
const listeners = new Set<(r: ExpandRequest | null) => void>();
/** Where each project's card was when it was opened, so closing can shrink back into it. */
const origins = new Map<string, { rect: CardRect; radius: number }>();

const emit = (r: ExpandRequest | null) => { current = r; listeners.forEach((l) => l(r)); };
export const subscribeExpand = (l: (r: ExpandRequest | null) => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const currentExpand = () => current;
export const finishExpand = () => { busy = false; emit(null); };
/** Set by the overlay from the OS setting: with Reduce Motion on, cards open with the normal transition. */
export const setExpandReduced = (on: boolean) => { reduced = on; };

/**
 * The page tells the overlay when it has laid out, so the preview is only lifted off once the
 * real page is drawn underneath (never a blank frame, however long the page takes).
 */
const pageReady = new Set<string>();
const readyWaiters = new Map<string, () => void>();
export const markProjectPageReady = (projectId: string) => { pageReady.add(projectId); readyWaiters.get(projectId)?.(); readyWaiters.delete(projectId); };
export const whenProjectPageReady = (projectId: string, fn: () => void) => { if (pageReady.has(projectId)) fn(); else readyWaiters.set(projectId, fn); };

const withFrom = (href: string) => `${href}${href.includes('?') ? '&' : '?'}from=card`;

/** Open a project page out of the card the person tapped. Falls back to a plain push when it can't measure. */
export function openProjectFromCard(card: Measurable | null, projectId: string, href: string = `/project/${projectId}`, radius = 16) {
  if (busy) return;
  if (!card || reduced) { router.push(href as Href); return; }
  busy = true;
  // If the card can't report where it is (unmounted, or a platform that never answers), just open the page.
  let answered = false;
  const fallback = setTimeout(() => { if (!answered) { answered = true; busy = false; router.push(href as Href); } }, 150);
  card.measureInWindow((x, y, width, height) => {
    if (answered) return;
    answered = true;
    clearTimeout(fallback);
    if (!width || !height) { busy = false; router.push(href as Href); return; }
    const z = pageZoom(); // the browser reports positions after the page zoom; the overlay is laid out before it
    const rect = { x: x / z, y: y / z, width: width / z, height: height / z };
    origins.set(projectId, { rect, radius });
    pageReady.delete(projectId);
    emit({ key: Date.now(), mode: 'open', projectId, rect, radius, done: () => router.push(withFrom(href) as Href) });
  });
}

/**
 * Called by the project page as it is about to close. Returns false when there is no card to go
 * back into (opened from a notification, or already closing), and the normal close should run.
 */
export function closeProjectToCard(projectId: string, pop: () => void): boolean {
  const origin = origins.get(projectId);
  if (!origin || busy || reduced) return false;
  busy = true;
  origins.delete(projectId);
  emit({ key: Date.now(), mode: 'close', projectId, rect: origin.rect, radius: origin.radius, done: pop });
  return true;
}
