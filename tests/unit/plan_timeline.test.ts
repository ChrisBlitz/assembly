import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildTimeline } from '@/lib/planTimeline';

const m = (id: string, s: number, e: number, done = false) => ({ id, title: id, done, startWeek: s, endWeek: e, position: s });
test('bars span their weeks and the first open milestone is current', () => {
  const t = buildTimeline([m('a', 1, 2, true), m('b', 3, 5), m('c', 6, 8)], 4, 8);
  assert.equal(t.weeks, 8);
  assert.deepEqual(t.bars.map((b) => b.state), ['done', 'current', 'planned']);
  assert.equal(t.bars[1].leftPct, 25); assert.equal(t.bars[1].widthPct, 37.5);
  assert.equal(t.nowPct, 43.75);
});
test('an unfinished milestone whose weeks are past runs late', () => {
  const t = buildTimeline([m('a', 1, 2), m('b', 3, 4)], 5, 4);
  assert.deepEqual(t.bars.map((b) => b.state), ['late', 'late']);
});
test('before the sprint starts nothing is current and there is no marker', () => {
  const t = buildTimeline([m('a', 1, 2)], null);
  assert.equal(t.bars[0].state, 'planned'); assert.equal(t.nowPct, null);
});
test('milestones without weeks are left out and an empty plan is fine', () => {
  assert.equal(buildTimeline([{ id: 'x', title: 'x', done: false }], 1).bars.length, 0);
});
