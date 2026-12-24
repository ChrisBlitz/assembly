/**
 * The project blueprint: the structured plan every project is posted with.
 * Limits here mirror the database (migration 024), so people hear about a problem before they publish, not after.
 */
export const LIMITS = { title: 60, pitch: 140, problemWords: 300, scope: 600, roles: 4 } as const;
export const SPRINT_MAX_DAYS = 30;
export const SPRINT_MIN_DAYS = 7;

export function wordCount(text: string): number {
  const t = text.trim();
  return t ? t.split(/\s+/).length : 0;
}

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** The end date (YYYY-MM-DD) for a sprint of `days` days starting today, never more than 30. */
export function sprintEnd(days: number, from: Date = new Date()): string {
  const n = Math.min(SPRINT_MAX_DAYS, Math.max(SPRINT_MIN_DAYS, Math.round(days)));
  const d = new Date(from); d.setDate(d.getDate() + n);
  return iso(d);
}

/** Whole days from today (local) until a YYYY-MM-DD date. Negative once it has passed. */
export function daysUntil(date: string, from: Date = new Date()): number {
  const [y, m, d] = date.split('-').map(Number);
  const end = Date.UTC(y, m - 1, d), start = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate());
  return Math.round((end - start) / 86_400_000);
}

export function endLabel(date: string): string {
  return new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/** "6 days left", "Ends today", "Ended 2 days ago". */
export function sprintStatus(date: string, from: Date = new Date()): string {
  const n = daysUntil(date, from);
  return n > 1 ? `${n} days left` : n === 1 ? '1 day left' : n === 0 ? 'Ends today' : `Ended ${-n} day${n === -1 ? '' : 's'} ago`;
}

export interface BlueprintFields { title: string; pitch: string; problem: string; mvpIn: string; mvpOut: string }

/** What is missing or too long, in plain words. Empty object means it can be published. */
export function blueprintErrors(f: BlueprintFields): Record<string, string> {
  const e: Record<string, string> = {};
  if (f.title.trim().length < 2) e.title = 'Give your project a name.';
  else if (f.title.trim().length > LIMITS.title) e.title = `Keep the title to ${LIMITS.title} characters.`;
  if (f.pitch.trim().length < 10) e.pitch = 'Say what it is in one line (at least 10 characters).';
  else if (f.pitch.trim().length > LIMITS.pitch) e.pitch = `Keep the pitch to ${LIMITS.pitch} characters.`;
  const w = wordCount(f.problem);
  if (f.problem.trim().length < 20) e.problem = 'Describe the problem and how you’ll solve it (a couple of sentences).';
  else if (w > LIMITS.problemWords) e.problem = `That’s ${w} words. The limit is ${LIMITS.problemWords}.`;
  if (f.mvpIn.trim().length < 3) e.mvpIn = 'List what is in V1.';
  else if (f.mvpIn.length > LIMITS.scope) e.mvpIn = `Keep this to ${LIMITS.scope} characters.`;
  if (f.mvpOut.trim().length < 3) e.mvpOut = 'List what is out of scope, so people know where V1 stops.';
  else if (f.mvpOut.length > LIMITS.scope) e.mvpOut = `Keep this to ${LIMITS.scope} characters.`;
  return e;
}

/** "figma.com/file/x" → "https://figma.com/file/x". Returns null when it can't be a link. The database only accepts https. */
export function httpsLink(raw: string): string | null {
  const t = raw.trim();
  if (!t) return null;
  const full = /^https:\/\//i.test(t) ? t : `https://${t.replace(/^http:\/\//i, '')}`;
  return /^https:\/\/[^\s/$.?#][^\s/]*\.[^\s/]{2,}(\/\S*)?$/i.test(full) && full.length <= 300 ? full : null;
}

/** Move a YYYY-MM-DD date by whole days, kept between `min` and `max` (both YYYY-MM-DD, inclusive). */
export function shiftDay(date: string, delta: number, min: string, max: string): string {
  const d = new Date(`${date}T12:00:00`); d.setDate(d.getDate() + delta);
  const out = iso(d);
  return out < min ? min : out > max ? max : out;
}

/** The last day a sprint posted on `createdAt` may end: 30 days later. */
export function sprintCap(createdAt: string): string {
  const d = new Date(createdAt); d.setDate(d.getDate() + SPRINT_MAX_DAYS);
  return iso(d);
}

/** Today as YYYY-MM-DD in the device's own time zone. */
export const localToday = (now: Date = new Date()) => iso(now);
