import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeMessage, mergePost, type DM } from '@/lib/messageMerge';

const dm = (o: Partial<DM>): DM => ({ id: 'x', fromId: 'me', toId: 'you', body: 'hi', createdAt: '2026-12-01T10:00:00Z', status: 'sent', ...o });

test('the optimistic copy becomes the stored message (same client id), never a second bubble', () => {
  let t = mergeMessage([], dm({ id: 'local-1', clientId: 'c1', status: 'sending' }));
  t = mergeMessage(t, dm({ id: 'srv-1', clientId: 'c1', status: 'sent' }));
  assert.equal(t.length, 1); assert.equal(t[0].id, 'srv-1'); assert.equal(t[0].status, 'sent');
});
test('a Realtime event that races the insert response is merged, not duplicated', () => {
  let t = mergeMessage([], dm({ id: 'local-1', clientId: 'c1', status: 'sending' }));
  t = mergeMessage(t, dm({ id: 'srv-1', clientId: 'c1' }));   // realtime first
  t = mergeMessage(t, dm({ id: 'srv-1', clientId: 'c1' }));   // then the insert response
  assert.equal(t.length, 1);
});
test('a failed send keeps its place and turns back to sending on retry', () => {
  let t = mergeMessage([dm({ id: 'a', createdAt: '2026-12-01T09:00:00Z' })], dm({ id: 'local-2', clientId: 'c2', status: 'failed', createdAt: '2026-12-01T10:00:00Z' }));
  t = mergeMessage(t, { ...t[1], status: 'sending' });
  assert.deepEqual(t.map((m) => [m.id, m.status]), [['a', 'sent'], ['local-2', 'sending']]);
});
test('threads stay in time order whatever order messages arrive in', () => {
  const t = [dm({ id: '3', createdAt: '2026-12-01T12:00:00Z' }), dm({ id: '1', createdAt: '2026-12-01T10:00:00Z' }), dm({ id: '2', createdAt: '2026-12-01T11:00:00Z' })].reduce(mergeMessage, [] as DM[]);
  assert.deepEqual(t.map((m) => m.id), ['1', '2', '3']);
});
test('team feed: newest first, and the stored copy clears "sending"', () => {
  type P = { id: string; clientId?: string; createdAt: string; status?: 'sending' | 'failed'; body: string };
  let f: P[] = [{ id: 'old', createdAt: '2026-12-01T09:00:00Z', body: 'a' }];
  f = mergePost(f, { id: 'local', clientId: 'c', createdAt: '2026-12-01T10:00:00Z', status: 'sending', body: 'b' });
  f = mergePost(f, { id: 'srv', clientId: 'c', createdAt: '2026-12-01T10:00:01Z', body: 'b' });
  assert.deepEqual(f.map((p) => [p.id, p.status]), [['srv', undefined], ['old', undefined]]);
});
