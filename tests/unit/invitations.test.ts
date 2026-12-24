import assert from 'node:assert/strict';
import { test } from 'node:test';
import { daysLeft, isExpired } from '../../src/lib/invitations.ts';

const DAY = 86_400_000; const now = Date.parse('2026-12-24T12:00:00Z');
test('an invitation is open for 7 days, then counts as expired', () => {
  assert.equal(isExpired({ status: 'pending', createdAt: new Date(now - 6 * DAY).toISOString() }, now), false);
  assert.equal(isExpired({ status: 'pending', createdAt: new Date(now - 8 * DAY).toISOString() }, now), true);
  assert.equal(isExpired({ status: 'accepted', createdAt: new Date(now - 30 * DAY).toISOString() }, now), false);
});
test('days left counts down and never goes below zero', () => {
  assert.equal(daysLeft({ createdAt: new Date(now).toISOString() }, now), 7);
  assert.equal(daysLeft({ createdAt: new Date(now - 6.5 * DAY).toISOString() }, now), 1);
  assert.equal(daysLeft({ createdAt: new Date(now - 9 * DAY).toISOString() }, now), 0);
});
