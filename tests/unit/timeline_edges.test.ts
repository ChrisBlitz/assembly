import { test } from 'node:test';
import assert from 'node:assert/strict';
import { timelineEdges } from '@/lib/timelineEdges';

const m = (key: string, startWeek: number, endWeek: number, title = key) => ({ key, title, startWeek, endWeek });

test('milestones that share a boundary week sit side by side, never on top of each other', () => {
  const e = timelineEdges([m('a', 1, 2), m('b', 2, 5), m('c', 5, 7), m('d', 7, 8)], 8);
  for (let i = 0; i < e.length - 1; i++) assert.ok(e[i].right <= e[i + 1].left + 1e-9, `block ${i} overlaps block ${i + 1}`);
  assert.equal(e[0].left, 0); assert.equal(e[3].right, 1);
});
test('blocks that do not overlap keep their true span, and the order of the list does not matter', () => {
  const e = timelineEdges([m('b', 5, 8), m('a', 1, 4)], 8);
  assert.deepEqual(e.map((x) => x.key), ['a', 'b']); assert.equal(e[0].right, 0.5); assert.equal(e[1].left, 0.5);
});
test('out-of-range weeks are clamped and every block stays visible', () => {
  const e = timelineEdges([m('a', 0, 99), m('b', 3, 3, '  ')], 8);
  for (const x of e) { assert.ok(x.left >= 0 && x.right <= 1 && x.right > x.left); }
  assert.equal(e.find((x) => x.key === 'b')!.title, '…');
});
