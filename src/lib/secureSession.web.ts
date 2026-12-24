/**
 * Browser storage for the Supabase session. There is no keychain in a browser, so this is localStorage, which is
 * Supabase's own default for the web: it's per-origin, survives reloads and is shared across tabs, so signing in or out in
 * one tab applies to the others. Only the user's own access/refresh tokens are stored (never a service key); access
 * tokens are short-lived and refreshed automatically, and signing out removes them.
 */
const ls = () => (typeof window !== 'undefined' ? window.localStorage : null);

export const secureSessionStorage = {
  async getItem(key: string): Promise<string | null> {
    try { return ls()?.getItem(key) ?? null; } catch { return null; }
  },
  async setItem(key: string, value: string): Promise<void> {
    try { ls()?.setItem(key, value); } catch { /* private mode / storage full: the session lasts for this tab only */ }
  },
  async removeItem(key: string): Promise<void> {
    try { ls()?.removeItem(key); } catch { /* ignore */ }
  },
};
