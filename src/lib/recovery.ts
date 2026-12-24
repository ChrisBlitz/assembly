/**
 * "This person arrived from a password-reset link and has not chosen a new password yet."
 *
 * Why it exists: the reset link signs the person in (that is how Supabase lets them change the password). The root layout
 * swaps its whole screen tree for a splash while a signed-in person's data loads, and chooses screens by "signed in or not".
 * That unmounted the Choose-a-new-password screen a moment after it appeared, and the router rebuilt its state at Home.
 * While this flag is set, the layout treats the person as signed out (so the reset screen stays mounted and nothing loads
 * for them), until they save a new password, the link proves invalid, or they sign in or out another way.
 *
 * The flag is also kept for the browser tab (sessionStorage), so reloading the page does not lose the screen.
 */
import { useSyncExternalStore } from 'react';

const KEY = 'assembly.recovery';
const read = (): boolean => { try { return typeof sessionStorage !== 'undefined' && sessionStorage.getItem(KEY) === '1'; } catch { return false; } };

let on = read();
const listeners = new Set<() => void>();
const set = (v: boolean) => {
  if (on === v) return;
  on = v;
  try { if (typeof sessionStorage !== 'undefined') { if (v) sessionStorage.setItem(KEY, '1'); else sessionStorage.removeItem(KEY); } } catch { /* storage blocked: in-memory only */ }
  listeners.forEach((l) => l());
};

export const recovery = {
  begin: () => set(true),
  end: () => set(false),
  active: () => on,
};

export function useRecovering(): boolean {
  return useSyncExternalStore((cb) => { listeners.add(cb); return () => { listeners.delete(cb); }; }, () => on, () => false);
}
