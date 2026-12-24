import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { parseSse, partialJsonString } from '@/lib/copilotStream';
import { supabase } from '@/lib/supabase';
import type { CopilotRequest, CopilotResult, Plan } from '@/lib/copilot';
import type { ChatMsg, DraftSection, ProjectDraft } from '@/lib/copilotDraftModel';

export * from '@/lib/copilotDraftModel';

// ───────── Calls to the Edge Function (never throw; failures come back as a plain sentence) ─────────
const UNAVAILABLE = 'The Copilot isn’t available right now. Your work is kept; try again in a moment.';
export const STOPPED = 'Stopped.';
export async function callCopilot<T>(body: Record<string, unknown>): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  try {
    const { data, error } = await supabase.functions.invoke('copilot', { body });
    if (error) {
      const res = (error as { context?: Response }).context;
      let msg: string | undefined;
      try { msg = res && typeof res.json === 'function' ? ((await res.json()) as { error?: string })?.error : undefined; } catch { msg = undefined; }
      return { ok: false, error: msg && !/Something went wrong/i.test(msg) ? msg : UNAVAILABLE };
    }
    if (!data || typeof data !== 'object') return { ok: false, error: UNAVAILABLE };
    return { ok: true, data: data as T };
  } catch { return { ok: false, error: UNAVAILABLE }; }
}

/**
 * Like callCopilot, but on the web the answer is read as it is written: `onText` gets the growing text of one field of the JSON answer
 * (the reply in a conversation, the answer in page help). Anything that goes wrong before the text starts is an ordinary error; if
 * streaming is not possible (phones, an older browser) it quietly falls back to the normal call.
 */
export async function streamCopilot<T>(body: Record<string, unknown>, field: string, onText: (partial: string) => void, signal?: AbortSignal): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL; const key = process.env.EXPO_PUBLIC_SUPABASE_KEY;
  try {
    if (Platform.OS !== 'web' || !url || !key || typeof fetch !== 'function') return await callCopilot<T>(body);
    const { data: sess } = await supabase.auth.getSession();
    const token = sess.session?.access_token; if (!token) return { ok: false, error: 'Sign in first.' };
    const res = await fetch(`${url}/functions/v1/copilot`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, apikey: key }, body: JSON.stringify({ ...body, stream: true }), signal });
    // Only take the body as a stream once we know it is one: taking it locks it, and a JSON error could no longer be read.
    const isStream = (res.headers.get('content-type') ?? '').includes('text/event-stream') && typeof (res.body as ReadableStream<Uint8Array> | null)?.getReader === 'function';
    const reader = isStream ? (res.body as ReadableStream<Uint8Array>).getReader() : null;
    if (!reader) {
      const j = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
      if (!res.ok || !j || typeof j !== 'object') return { ok: false, error: (j as { error?: string } | null)?.error && !/Something went wrong/i.test((j as { error: string }).error) ? (j as { error: string }).error : UNAVAILABLE };
      return { ok: true, data: j as T };
    }
    const dec = new TextDecoder(); let buf = ''; let text = '';
    for (;;) {
      const { value, done } = await reader.read(); if (done) break;
      buf += dec.decode(value, { stream: true });
      const parsed = parseSse(buf); buf = parsed.rest;
      for (const e of parsed.events) {
        if (e.event === 'delta') { text += (JSON.parse(e.data) as { t: string }).t; onText(partialJsonString(text, field)); }
        else if (e.event === 'result') {
          const r = JSON.parse(e.data) as { status: number; body: T & { error?: string } };
          if (r.status >= 400) return { ok: false, error: r.body?.error && !/Something went wrong/i.test(r.body.error) ? r.body.error : UNAVAILABLE };
          return { ok: true, data: r.body };
        }
      }
    }
    return { ok: false, error: UNAVAILABLE };
  } catch { return { ok: false, error: signal?.aborted ? STOPPED : UNAVAILABLE }; }
}

export type TurnResult = { reply: string; suggestions: string[]; draft: ProjectDraft; ready: boolean; still_needed: string[]; remaining?: number };
export async function copilotTurn(messages: ChatMsg[], draft: ProjectDraft, onText?: (partialReply: string) => void): Promise<{ ok: true; data: TurnResult } | { ok: false; error: string }> {
  const body = { mode: 'chat', messages: messages.slice(-24), draft };
  const r = onText ? await streamCopilot<TurnResult>(body, 'reply', onText) : await callCopilot<TurnResult>(body);
  if (r.ok && (typeof r.data.reply !== 'string' || !r.data.draft || !Array.isArray(r.data.draft.milestones))) return { ok: false, error: UNAVAILABLE };
  return r;
}
export async function copilotSection(draft: ProjectDraft, section: DraftSection, instruction = ''): Promise<{ ok: true; data: { draft: ProjectDraft; remaining?: number } } | { ok: false; error: string }> {
  const r = await callCopilot<{ draft: ProjectDraft; remaining?: number }>({ mode: 'section', draft, section, instruction });
  if (r.ok && (!r.data.draft || !Array.isArray(r.data.draft.milestones))) return { ok: false, error: UNAVAILABLE };
  return r;
}

// ───────── The unfinished conversation is kept on this device, so a refresh loses nothing ─────────
export interface SavedStudio { v: 1; at: number; messages: ChatMsg[]; draft: ProjectDraft; suggestions: string[] }
const key = (userId: string) => `assembly.copilot.create.v1.${userId}`;
export async function loadStudio(userId: string): Promise<SavedStudio | null> {
  try { const raw = await AsyncStorage.getItem(key(userId)); const s = raw ? (JSON.parse(raw) as SavedStudio) : null; return s?.v === 1 && Array.isArray(s.messages) ? s : null; } catch { return null; }
}
export const saveStudio = (userId: string, s: Omit<SavedStudio, 'v' | 'at'>) => AsyncStorage.setItem(key(userId), JSON.stringify({ v: 1, at: Date.now(), ...s })).catch(() => {});
export const clearStudio = (userId: string) => AsyncStorage.removeItem(key(userId)).catch(() => {});

/** Like askCopilot, but on the web the first part of the plan (the problem and solution) shows as it is written, and `signal` can stop it. */
export async function askCopilotLive(body: CopilotRequest, onText: (partial: string) => void, signal?: AbortSignal): Promise<CopilotResult> {
  const r = await streamCopilot<{ plan?: Plan; remaining?: number }>(body as unknown as Record<string, unknown>, 'problem_and_solution', onText, signal);
  if (!r.ok) return { ok: false, error: r.error };
  if (!r.data.plan || !Array.isArray(r.data.plan.milestones)) return { ok: false, error: UNAVAILABLE };
  return { ok: true, plan: r.data.plan, remaining: r.data.remaining };
}
