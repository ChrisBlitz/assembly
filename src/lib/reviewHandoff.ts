/**
 * What someone writes when they send a task for review: what they did, and a link to the work (a GitHub pull request or commit,
 * a Figma file, a document...). It is posted as a comment on the task, so the reviewer sees it in the same place as the task.
 */
export const HANDOFF_NOTE_MIN = 40;
export const HANDOFF_NOTE_MAX = 600;

/** "github.com/x/y/pull/3" becomes "https://github.com/x/y/pull/3". Returns null if it is not a web address. */
export function normalizeLink(input: string): string | null {
  let v = input.trim();
  if (!v || /\s/.test(v)) return null;
  if (!/^https?:\/\//i.test(v)) v = `https://${v}`;
  try {
    const u = new URL(v);
    if (!/^https?:$/.test(u.protocol) || !u.hostname.includes('.') || u.hostname.endsWith('.') || u.username || u.password) return null;
    return u.toString().slice(0, 300);
  } catch { return null; }
}

export interface HandoffInput { note: string; link: string; noLink: boolean }
export type HandoffResult = { ok: true; comment: string } | { ok: false; errors: { note?: string; link?: string } };

export function checkHandoff({ note, link, noLink }: HandoffInput): HandoffResult {
  const errors: { note?: string; link?: string } = {};
  const n = note.trim().replace(/[ \t]+/g, ' ');
  if (n.length < HANDOFF_NOTE_MIN) errors.note = `Say what you did in a bit more detail (at least ${HANDOFF_NOTE_MIN} characters). The reviewer reads only this.`;
  else if (n.length > HANDOFF_NOTE_MAX) errors.note = `Keep it under ${HANDOFF_NOTE_MAX} characters.`;
  let url: string | null = null;
  if (!noLink) {
    url = normalizeLink(link);
    if (!link.trim()) errors.link = 'Add a link to the work (a GitHub pull request or commit, a Figma file, a document), or tick “There is no link for this task”.';
    else if (!url) errors.link = 'That doesn’t look like a web address. Paste the full link, like https://github.com/you/project/pull/12.';
  }
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, comment: `Sent for review.\nWhat I did: ${n}\n${url ? `Link: ${url}` : 'Link: none for this task'}` };
}
