import assert from 'node:assert/strict';
import { test } from 'node:test';
import { handleProblem, isHandleTakenError, normalizeHandle } from '../../src/lib/handle.ts';

test('handles are tidied: @ and spaces removed, lower case', () => { assert.equal(normalizeHandle('  @Dana_W '), 'dana_w'); });
test('good handles pass', () => { for (const h of ['dana', 'dana_w', 'chris2026', 'k_p', 'abc', 'a'.repeat(20)]) assert.equal(handleProblem(h), null, h); });
test('bad handles are refused with a reason', () => {
  for (const h of ['', 'ab', 'a'.repeat(21), 'dana w', 'dana.w', 'dana-w', 'dañа', '12345', '_dana', 'dana_', 'da__na', 'admin', 'Support', 'assembly', '@me']) assert.ok(handleProblem(h), h);
});
test('a taken handle is recognised from the database error', () => {
  assert.equal(isHandleTakenError({ code: '23505', message: 'duplicate key value violates unique constraint "profiles_handle_key"' }), true);
  assert.equal(isHandleTakenError({ code: '42501', message: 'permission denied' }), false);
  assert.equal(isHandleTakenError(null), false);
});
