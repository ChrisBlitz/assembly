/** Splits text into plain pieces and web addresses (http or https only), so a pasted link can be shown as a link. */
export type LinkPiece = { text: string; url?: string };

export function linkify(text: string): LinkPiece[] {
  const out: LinkPiece[] = [];
  let last = 0;
  for (const m of text.matchAll(/https?:\/\/[^\s<>"'`]+/gi)) {
    let url = m[0];
    const trail = url.match(/[.,;:!?)\]}]+$/)?.[0] ?? '';   // punctuation that belongs to the sentence, not the address
    if (trail) url = url.slice(0, -trail.length);
    if (!/^https?:\/\/[^/\s]+\.[^/\s]+/i.test(url)) continue;
    const start = m.index ?? 0;
    if (start > last) out.push({ text: text.slice(last, start) });
    out.push({ text: url, url });
    last = start + url.length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out.length ? out : [{ text }];
}
