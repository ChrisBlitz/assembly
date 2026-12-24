/** Pure rules for the web app's error reports (see migration 048): what is kept, what is dropped, and how often. No I/O. */

export type ErrorReport = { message: string; stack: string | null };

const NOISE = /ResizeObserver loop|Script error\.?$|Non-Error promise rejection|AbortError|The user aborted a request|Load failed|Failed to fetch dynamically imported module.*(?:extension|chrome-extension)/i;
// Anything that looks like a credential in a URL or message is blanked before it leaves the browser.
const SECRET = /((?:access_token|refresh_token|id_token|token|code|apikey|key|password|secret)=)[^&\s"']+/gi;
const BEARER = /(bearer\s+)[a-z0-9._~+/=-]{8,}/gi;
const JWT = /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}/g;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

export const scrub = (s: string) => s.replace(SECRET, '$1…').replace(BEARER, '$1…').replace(JWT, '…').replace(EMAIL, '…@…');

/** The report to send for a thrown value, or null when it is not worth reporting. */
export function toReport(err: unknown): ErrorReport | null {
  const e = err instanceof Error ? err : new Error(typeof err === 'string' ? err : (() => { try { return JSON.stringify(err) ?? String(err); } catch { return String(err); } })());
  const raw = (e.message || e.name || '').trim();
  if (!raw || NOISE.test(raw)) return null;
  return { message: scrub(raw).slice(0, 500), stack: e.stack ? scrub(e.stack).slice(0, 2000) : null };
}

/** At most `max` reports per page load, and the same message at most once a minute. */
export function makeThrottle(max = 10, windowMs = 60_000) {
  const seen = new Map<string, number>(); let sent = 0;
  return (message: string, now = Date.now()) => {
    if (sent >= max) return false;
    const last = seen.get(message);
    if (last !== undefined && now - last < windowMs) return false;
    seen.set(message, now); sent++; return true;
  };
}
