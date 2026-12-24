import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeThrottle, scrub, toReport } from '../../src/lib/errorReportCore.ts';

test('credentials, tokens and email addresses are blanked before anything is sent', () => {
  const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoiYW5vbiJ9.c2lnbmF0dXJl';
  const out = scrub(`GET https://x.supabase.co/auth/v1/user?access_token=abc123&refresh_token=def456 failed for ana@example.com with Bearer ${jwt}.sig and ${jwt}`);
  for (const secret of ['abc123', 'def456', 'ana@example.com', jwt]) assert.ok(!out.includes(secret), secret);
  assert.match(out, /access_token=…/);
});

test('a thrown value becomes a trimmed report; noise and empty errors are dropped', () => {
  const e = new Error('x'.repeat(900)); e.stack = 'y'.repeat(5000);
  const r = toReport(e)!;
  assert.equal(r.message.length, 500); assert.equal(r.stack!.length, 2000);
  assert.equal(toReport('plain string')!.message, 'plain string');
  assert.deepEqual(toReport({ a: 1 })!.message, '{"a":1}');
  for (const noise of ['ResizeObserver loop completed with undelivered notifications.', 'Script error.', 'The user aborted a request.']) assert.equal(toReport(new Error(noise)), null, noise);
  assert.equal(toReport(null)!.message, 'null');
  assert.equal(toReport(new Error(''))!.message, 'Error'); // no message, but the stack is still worth having
});

test('at most 10 reports a page load, and the same message at most once a minute', () => {
  const allow = makeThrottle(10, 60_000);
  assert.equal(allow('a', 0), true);
  assert.equal(allow('a', 30_000), false);
  assert.equal(allow('a', 61_000), true);
  const flood = makeThrottle(10, 60_000); let sent = 0;
  for (let i = 0; i < 50; i++) if (flood(`m${i}`, i)) sent++;
  assert.equal(sent, 10);
});
