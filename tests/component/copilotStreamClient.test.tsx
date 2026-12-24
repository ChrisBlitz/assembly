import { Platform } from 'react-native';
import { streamCopilot } from '@/lib/copilotDraft';

// Reading a streamed Copilot answer in the browser: partial text as it grows, then the final result; every failure is a plain sentence.
const enc = new TextEncoder();
const sse = (events: [string, unknown][]) => new Response(new ReadableStream({ start(c) { for (const [e, d] of events) c.enqueue(enc.encode(`event: ${e}\ndata: ${JSON.stringify(d)}\n\n`)); c.close(); } }), { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
const piece = (t: string) => ['delta', { t }] as [string, unknown];
const g: any = globalThis;
beforeEach(() => {
  process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://x.supabase.co'; process.env.EXPO_PUBLIC_SUPABASE_KEY = 'sb_publishable_test';
  (Platform as any).OS = 'web';
  const supabase = require('@/lib/supabase').supabase; supabase.auth = { ...(supabase.auth ?? {}), getSession: async () => ({ data: { session: { access_token: 'tok' } } }) };
});
afterEach(() => { (Platform as any).OS = 'ios'; });

test('partial text grows as pieces arrive, then the final result is returned', async () => {
  g.fetch = jest.fn(async () => sse([piece('{"reply":"Nice. '), piece('Who has this'), piece(' problem?","draft":{}}'), ['result', { status: 200, body: { reply: 'Nice. Who has this problem?', draft: {} } }]]));
  const seen: string[] = [];
  const r = await streamCopilot<any>({ mode: 'chat' }, 'reply', (t) => seen.push(t));
  expect(seen).toEqual(['Nice. ', 'Nice. Who has this', 'Nice. Who has this problem?']);
  expect(r).toEqual({ ok: true, data: { reply: 'Nice. Who has this problem?', draft: {} } });
  const [url, init] = g.fetch.mock.calls[0];
  expect(url).toBe('https://x.supabase.co/functions/v1/copilot'); expect(init.headers.Authorization).toBe('Bearer tok'); expect(JSON.parse(init.body)).toEqual({ mode: 'chat', stream: true });
});
test('a failure reported inside the stream is a plain sentence; Anthropic or server wording is replaced', async () => {
  g.fetch = jest.fn(async () => sse([['result', { status: 422, body: { error: 'The Copilot couldn’t help with this. Try saying it differently.' } }]]));
  expect(await streamCopilot({ mode: 'chat' }, 'reply', () => {})).toEqual({ ok: false, error: 'The Copilot couldn’t help with this. Try saying it differently.' });
  g.fetch = jest.fn(async () => sse([['result', { status: 502, body: { error: 'Something went wrong on our side. Try again in a moment.' } }]]));
  expect(await streamCopilot({ mode: 'chat' }, 'reply', () => {})).toEqual({ ok: false, error: 'The Copilot isn’t available right now. Your work is kept; try again in a moment.' });
});
test('an ordinary JSON answer (an error before any text, or no streaming support) still works', async () => {
  g.fetch = jest.fn(async () => new Response(JSON.stringify({ error: 'You have used the Copilot 60 times today.' }), { status: 429, headers: { 'Content-Type': 'application/json' } }));
  expect(await streamCopilot({ mode: 'chat' }, 'reply', () => {})).toEqual({ ok: false, error: 'You have used the Copilot 60 times today.' });
  g.fetch = jest.fn(async () => new Response(JSON.stringify({ reply: 'hi' }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
  expect(await streamCopilot<any>({ mode: 'chat' }, 'reply', () => {})).toEqual({ ok: true, data: { reply: 'hi' } });
});
test('a dropped connection or a stream that ends without a result is a plain sentence, never a crash', async () => {
  g.fetch = jest.fn(async () => { throw new Error('network down'); });
  expect((await streamCopilot({ mode: 'chat' }, 'reply', () => {})).ok).toBe(false);
  g.fetch = jest.fn(async () => sse([piece('{"reply":"half')]));
  expect(await streamCopilot({ mode: 'chat' }, 'reply', () => {})).toEqual({ ok: false, error: 'The Copilot isn’t available right now. Your work is kept; try again in a moment.' });
});
test('on a phone it quietly uses the normal call', async () => {
  (Platform as any).OS = 'ios';
  const supabase = require('@/lib/supabase').supabase; supabase.functions = { invoke: jest.fn(async () => ({ data: { reply: 'plain' }, error: null })) };
  g.fetch = jest.fn();
  expect(await streamCopilot<any>({ mode: 'chat' }, 'reply', () => {})).toEqual({ ok: true, data: { reply: 'plain' } }); expect(g.fetch).not.toHaveBeenCalled();
});
