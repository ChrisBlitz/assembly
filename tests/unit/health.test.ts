import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lastProgress, projectHealth } from '../../src/lib/health.ts';

const DAY = 86_400_000;
const NOW = Date.parse('2026-11-14T12:00:00Z');
const at = (d: number) => new Date(NOW - d * DAY).toISOString();
const p = (o: any = {}) => ({ shippedAt: undefined, lifecycle: 'active', createdAt: at(60), lastProgressAt: at(2), milestones: [], updates: [], sprintStartedAt: undefined, sprintEndsOn: undefined, ...o });

test('a project with recent real progress is Active, and says when', () => {
  const h = projectHealth(p(), NOW); assert.equal(h.status, 'active'); assert.equal(h.reason, 'Progress 2 days ago');
});
test('shipping wins: a shipped project is Completed whatever else is true', () => {
  assert.equal(projectHealth(p({ shippedAt: at(1), lastProgressAt: at(90) }), NOW).status, 'completed');
});
test('an overdue milestone puts a moving project At risk, with the count', () => {
  const h = projectHealth(p({ milestones: [{ id: 'm', title: 'A', done: false, target: '', targetOn: '2026-11-01' }, { id: 'n', title: 'B', done: true, target: '', targetOn: '2026-10-01' }] }), NOW);
  assert.equal(h.status, 'at_risk'); assert.equal(h.reason, '1 milestone overdue');
});
test('two weeks without progress is At risk; a month is Inactive; a paused (dormant) project is Inactive', () => {
  assert.equal(projectHealth(p({ lastProgressAt: at(16) }), NOW).status, 'at_risk');
  assert.equal(projectHealth(p({ lastProgressAt: at(31) }), NOW).status, 'inactive');
  assert.equal(projectHealth(p({ lifecycle: 'dormant' }), NOW).status, 'inactive');
});
test('a sprint left running three days past its end is At risk', () => {
  assert.equal(projectHealth(p({ sprintStartedAt: at(20), sprintEndsOn: '2026-11-10' }), NOW).reason, 'Sprint ended 3 days ago');
  assert.equal(projectHealth(p({ sprintStartedAt: at(20), sprintEndsOn: '2026-11-13' }), NOW).status, 'active');
});
test('a brand-new project is not punished for having no progress yet', () => {
  const h = projectHealth(p({ createdAt: at(3), lastProgressAt: null }), NOW); assert.equal(h.status, 'active'); assert.equal(h.reason, 'Just started');
  assert.equal(projectHealth(p({ createdAt: at(10), lastProgressAt: null }), NOW).status, 'active');
});
test('an update counts as progress even when the progress timestamp is missing (older databases)', () => {
  assert.equal(lastProgress(p({ lastProgressAt: undefined, updates: [{ createdAt: at(1) }] })), at(1));
  assert.equal(projectHealth(p({ lastProgressAt: undefined, createdAt: at(90), updates: [{ createdAt: at(1) }] }), NOW).status, 'active');
});
