import type { Contribution } from '@/types';

/**
 * A person's record of finishing what they start, from system-written contributions (never typed in).
 *  - Completed sprints: projects they were on when it shipped.
 *  - Completion rate: of the projects they have finished or walked away from, the share that shipped. Projects still running are not counted.
 */
export interface ProofOfWork { sprints: number; rate: number | null; started: number }

export function proofOfWork(userId: string, contributions: Contribution[]): ProofOfWork {
  const mine = contributions.filter((c) => c.userId === userId);
  const sprints = mine.filter((c) => c.shipped).length;
  const left = mine.filter((c) => !c.shipped && !!c.leftAt).length;
  const closed = sprints + left;
  return { sprints, rate: closed > 0 ? Math.round((sprints / closed) * 100) : null, started: mine.length };
}

/** "@name" or a figma.com link → the link to open, or null. */
export function figmaLink(raw?: string | null): string | null {
  const t = (raw ?? '').trim();
  if (!t) return null;
  if (/^https?:\/\//i.test(t)) return /^https:\/\/([a-z0-9-]+\.)?figma\.com(\/|$)/i.test(t) ? t : null;
  if (/^(www\.)?figma\.com\//i.test(t)) return `https://${t.replace(/^www\./i, '')}`;
  return `https://www.figma.com/@${t.replace(/^@/, '').replace(/[^\w.-]/g, '')}`;
}
export const figmaHandle = (raw?: string | null): string | null => {
  const t = (raw ?? '').trim();
  if (!t) return null;
  const m = t.match(/figma\.com\/@?([\w.-]+)/i);
  return m ? `@${m[1].replace(/^@/, '')}` : `@${t.replace(/^@/, '')}`;
};
