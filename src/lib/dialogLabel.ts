import { useEffect, useRef } from 'react';

/**
 * Browser only: React Native Web wraps every <Modal> in a role="dialog" element of its own but gives it no name, so a screen
 * reader announces an anonymous "dialog". Put the returned ref on any element inside the modal and the wrapper gets `title`
 * as its accessible name. On phones the ref has no `closest`, so this does nothing.
 */
export function useDialogLabel(title: string, open: boolean) {
  const ref = useRef<unknown>(null);
  useEffect(() => {
    if (!open) return;
    // The modal's content mounts in a portal a moment after this runs, so try again for a short while until it is there.
    const apply = () => {
      const raw = ref.current as { closest?: (s: string) => Element | null; _component?: { closest?: (s: string) => Element | null } } | null;
      const el = raw?.closest ? raw : raw?._component;
      const dialog = el?.closest?.('[role="dialog"]');
      if (dialog) { dialog.setAttribute('aria-label', title); return true; }
      return false;
    };
    if (apply()) return;
    let tries = 0;
    const timer = setInterval(() => { if (apply() || ++tries >= 20) clearInterval(timer); }, 50);
    return () => clearInterval(timer);
  }, [open, title]);
  return ref;
}
