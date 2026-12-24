/**
 * "Focus the project search" requests (the browser's ⌘K / "/" shortcut and the sidebar's search button).
 * A request made before Discover has mounted is kept until it does.
 */
let pending = false;
const listeners = new Set<() => void>();

export function requestSearchFocus() {
  if (listeners.size) listeners.forEach((l) => l());
  else pending = true;
}

export function onSearchFocus(fn: () => void): () => void {
  listeners.add(fn);
  if (pending) { pending = false; setTimeout(fn, 0); }
  return () => { listeners.delete(fn); };
}
