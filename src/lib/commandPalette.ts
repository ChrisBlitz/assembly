/** Open/close requests for the browser's ⌘K command palette (components/web/CommandPalette.web.tsx). */
const listeners = new Set<(open: boolean) => void>();
export const onPalette = (fn: (open: boolean) => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
export const openPalette = () => listeners.forEach((l) => l(true));
export const closePalette = () => listeners.forEach((l) => l(false));
