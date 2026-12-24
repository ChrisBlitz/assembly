import { makeThrottle, toReport } from '@/lib/errorReportCore';
import { supabase } from '@/lib/supabase';

const allow = makeThrottle();
const RELEASE = (process.env.EXPO_PUBLIC_RELEASE ?? 'web').slice(0, 40);

/**
 * Sends an uncaught error to the app's own error log (migration 048) so you can see what breaks for beta users.
 * Only for signed-in people, only the error text, a trimmed stack, the page path (no query string) and the browser name.
 * Never throws and never blocks the page; if the table doesn't exist yet it quietly does nothing.
 */
export function reportError(err: unknown): void {
  try {
    const r = toReport(err);
    if (!r || !allow(r.message)) return;
    void supabase.auth.getSession().then(({ data }) => {
      if (!data.session) return;
      return supabase.from('client_errors').insert({ message: r.message, stack: r.stack, route: window.location.pathname.slice(0, 200), agent: navigator.userAgent.slice(0, 200), release: RELEASE });
    }).then(() => undefined, () => undefined);
  } catch { /* reporting must never cause an error */ }
}

let installed = false;
export function installErrorReporting(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  window.addEventListener('error', (e) => reportError(e.error ?? e.message));
  window.addEventListener('unhandledrejection', (e) => reportError(e.reason));
}
