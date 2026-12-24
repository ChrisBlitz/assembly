// Reading a streamed Copilot answer. Pure helpers (no imports), so they are unit-tested under Node; `streamCopilot` in
// copilotDraft.ts does the network part.

/**
 * While Claude writes its JSON answer, the page shows the text of one field as it grows. Given the JSON written so far, returns the
 * (decoded) value of the top-level string field `field`, or '' if it has not started. Stops at the closing quote, and never returns a
 * half-written escape such as a lone backslash.
 */
export function partialJsonString(json: string, field: string): string {
  const m = new RegExp(`"${field}"\\s*:\\s*"`).exec(json);
  if (!m) return '';
  let out = '';
  for (let i = m.index + m[0].length; i < json.length; i++) {
    const c = json[i];
    if (c === '"') return out;
    if (c !== '\\') { out += c; continue; }
    const n = json[i + 1];
    if (n === undefined) return out;                                       // an escape cut in half: wait for the rest
    if (n === 'u') { const hex = json.slice(i + 2, i + 6); if (hex.length < 4) return out; out += String.fromCharCode(parseInt(hex, 16) || 63); i += 5; continue; }
    out += n === 'n' ? '\n' : n === 't' ? '\t' : n === 'r' ? '' : n; i += 1;
  }
  return out;
}

export interface SseEvent { event: string; data: string }
/** Splits a growing text buffer into complete server-sent events and what is left over. */
export function parseSse(buffer: string): { events: SseEvent[]; rest: string } {
  const events: SseEvent[] = [];
  let rest = buffer; let i: number;
  while ((i = rest.indexOf('\n\n')) >= 0) {
    const raw = rest.slice(0, i); rest = rest.slice(i + 2);
    const event = /^event: ?(.*)$/m.exec(raw)?.[1] ?? 'message';
    const data = raw.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).replace(/^ /, '')).join('\n');
    events.push({ event, data });
  }
  return { events, rest };
}
