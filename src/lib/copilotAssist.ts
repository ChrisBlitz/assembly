import { Platform } from 'react-native';
import { callCopilot, streamCopilot } from '@/lib/copilotDraft';
import type { AssistKind } from '@/lib/copilotPages';
export type { AssistAction, AssistKind, PageContext } from '@/lib/copilotPages';
export { pageContext } from '@/lib/copilotPages';

/** Page-aware Copilot help ("assist" job). The server loads the page's real data as the signed-in person; everything comes back as a suggestion. */
export interface AssistResult { answer: string; items: { title: string; detail: string }[]; suggested_text: string; questions: string[]; projects: { id: string; why: string; gaps: string }[]; tasks: { title: string; done_when: string }[] }

const UNAVAILABLE = 'The Copilot isn’t available right now. Try again in a moment.';
export async function askAssist(body: { kind: AssistKind; question?: string; projectId?: string; taskId?: string }, onText?: (partialAnswer: string) => void, signal?: AbortSignal): Promise<{ ok: true; result: AssistResult; remaining?: number } | { ok: false; error: string }> {
  const full = { mode: 'assist', ...body };
  const r = onText ? await streamCopilot<{ result: AssistResult; remaining?: number }>(full, 'answer', onText, signal) : await callCopilot<{ result: AssistResult; remaining?: number }>(full);
  if (!r.ok) return r;
  if (!r.data.result || typeof r.data.result.answer !== 'string') return { ok: false, error: UNAVAILABLE };
  return { ok: true, result: r.data.result, remaining: r.data.remaining };
}

export async function copyText(text: string): Promise<boolean> {
  try {
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) { await navigator.clipboard.writeText(text); return true; }
  } catch { /* fall through */ }
  return false;
}
