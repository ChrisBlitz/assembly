import assert from 'node:assert/strict';
import { test } from 'node:test';
import { layoutSprints, suggestSprints, boardTasks, completionBlock, decideMove, nextPlannedSprint, plannedTasks, releasedTasks, sprintProgress, sprintState } from '@/lib/sprintBoard';

const t = (o: any = {}) => ({ id: 'x', projectId: 'p', title: 'T', description: '', status: 'todo', createdAt: '', priority: 'normal', blocked: false, blockedReason: '', ...o });
const proj = (o: any = {}) => ({ sprintNumber: 2, sprintStartedAt: '2026-12-01', sprintCompletedAt: undefined, ...o });
const me = { id: 'bob', isOwner: false }; const boss = { id: 'alice', isOwner: true };

test('the board shows only the current sprint; released history excludes the future; nothing before the first release', () => {
  const tasks = [t({ id: 'a', sprintNo: 1 }), t({ id: 'b', sprintNo: 2 }), t({ id: 'c', sprintNo: 3 })];
  assert.deepEqual(boardTasks(tasks, proj()).map((x) => x.id), ['b']);
  assert.deepEqual(releasedTasks(tasks, proj()).map((x) => x.id), ['a', 'b']);
  assert.deepEqual(plannedTasks(tasks, 3, proj()).map((x) => x.id), ['c']);
  assert.deepEqual(boardTasks(tasks, proj({ sprintStartedAt: undefined })), []);
});
test('older data with no sprint tag counts as the current sprint', () => {
  assert.equal(boardTasks([t({ id: 'old' })], proj()).length, 1);
});
test('sprint states and the sprint being planned', () => {
  assert.equal(sprintState(proj()), 'active'); assert.equal(sprintState(proj({ sprintCompletedAt: 'x' })), 'completed'); assert.equal(sprintState(proj({ sprintStartedAt: undefined })), 'not_started');
  assert.equal(nextPlannedSprint(proj()), 3); assert.equal(nextPlannedSprint(proj({ sprintStartedAt: undefined })), 1);
});
test('progress never counts a task in review as completed', () => {
  const g = sprintProgress([t({ status: 'done', assigneeId: 'a' }), t({ status: 'done', assigneeId: 'a' }), t({ status: 'review', assigneeId: 'a' }), t({ status: 'doing' }), t({ status: 'todo' }), t({ status: 'todo', assigneeId: 'b' })]);
  assert.deepEqual([g.total, g.done, g.review, g.doing, g.todo, g.pct, g.unassigned], [6, 2, 1, 1, 2, 33, 2]);
  assert.equal(sprintProgress([]).pct, 0);
});
test('a sprint cannot complete with unapproved tasks, and the reason says how many', () => {
  assert.match(completionBlock([t({ status: 'done' }), t({ status: 'review' }), t({ status: 'todo' })])!, /2 of 3 tasks are not approved yet: 1 to do, 0 in progress, 1 in review/);
  assert.match(completionBlock([])!, /at least one task/);
  assert.equal(completionBlock([t({ status: 'done' }), t({ status: 'done' })]), null);
});
test('a member can start and submit their own task, nothing else', () => {
  assert.deepEqual(decideMove(t({ assigneeId: 'bob' }), 'doing', me, 'active'), { ok: true, action: 'start' });
  assert.deepEqual(decideMove(t({ status: 'doing', assigneeId: 'bob' }), 'review', me, 'active'), { ok: true, action: 'submit' });
  for (const [from, to] of [['todo', 'review'], ['todo', 'done'], ['doing', 'done'], ['doing', 'todo'], ['review', 'done'], ['review', 'doing'], ['done', 'doing']] as const)
    assert.equal(decideMove(t({ status: from, assigneeId: 'bob' }), to, me, 'active').ok, false, `${from}->${to}`);
});
test('a member cannot move someone else’s or an unassigned task', () => {
  assert.match((decideMove(t({ assigneeId: 'carol' }), 'doing', me, 'active') as any).reason, /someone else/);
  assert.match((decideMove(t(), 'doing', me, 'active') as any).reason, /no owner yet/);
});
test('only the founder approves or sends back; the founder cannot start someone else’s task', () => {
  assert.deepEqual(decideMove(t({ status: 'review', assigneeId: 'bob' }), 'done', boss, 'active'), { ok: true, action: 'approve' });
  assert.deepEqual(decideMove(t({ status: 'review', assigneeId: 'bob' }), 'doing', boss, 'active'), { ok: true, action: 'changes' });
  assert.equal(decideMove(t({ assigneeId: 'bob' }), 'doing', boss, 'active').ok, false);
  assert.equal(decideMove(t({ status: 'doing', assigneeId: 'bob' }), 'done', boss, 'active').ok, false);
  assert.deepEqual(decideMove(t({ assigneeId: 'alice' }), 'doing', boss, 'active'), { ok: true, action: 'start' });   // the founder’s own task
});
test('nothing moves unless the sprint is active; dropping where it already is is silent', () => {
  assert.match((decideMove(t({ assigneeId: 'bob' }), 'doing', me, 'completed') as any).reason, /completed/);
  assert.match((decideMove(t({ assigneeId: 'bob' }), 'doing', me, 'not_started') as any).reason, /not been released/);
  assert.deepEqual(decideMove(t({ assigneeId: 'bob' }), 'todo', me, 'active'), { ok: false, reason: '' });
});

test('tasks are sorted into stages by the order of their phase; started tasks and tasks with no phase stay', () => {
  const ms = [{ id: 'm1' }, { id: 'm2' }, { id: 'm3' }, { id: 'm4' }];
  const tasks = [t({ id: 'a', milestoneId: 'm1', sprintNo: 1 }), t({ id: 'b', milestoneId: 'm2', sprintNo: 1 }), t({ id: 'c', milestoneId: 'm3', sprintNo: 1 }), t({ id: 'd', milestoneId: 'm3', sprintNo: 1, status: 'doing' }), t({ id: 'e', milestoneId: 'm4', sprintNo: 1 }), t({ id: 'f', sprintNo: 1 })];
  assert.deepEqual(suggestSprints(tasks, ms, 2, 1), [{ id: 'b', sprintNo: 2 }, { id: 'c', sprintNo: 3 }, { id: 'e', sprintNo: 4 }]);
  const many = Array.from({ length: 9 }, (_, i) => ({ id: `m${i}` }));
  assert.deepEqual(suggestSprints([t({ id: 'z', milestoneId: 'm8', sprintNo: 1 })], many, 1, 1), [{ id: 'z', sprintNo: 6 }]);   // never more than five ahead
});

test('layoutSprints: each phase is one stage, named after it, capped at six stages ahead', () => {
  const ms = [
    { title: 'Foundation', details: 'Auth and data model are in place.' },
    { title: 'Groups', details: 'People can create and join groups.' },
    { title: 'Sessions', details: 'Sessions with RSVP.' },
  ];
  const l = layoutSprints(ms);
  assert.deepEqual(l.map((s) => s.no), [1, 2, 3]);
  assert.equal(l[0].name, 'Foundation'); assert.equal(l[0].objective, 'Auth and data model are in place.'); assert.equal(l[2].name, 'Sessions');
  assert.equal(layoutSprints(ms, 2, 3).map((s) => s.no).join(), '3,4,5');
  const ten = Array.from({ length: 10 }, (_, i) => ({ title: `P${i}`, details: 'd' }));
  assert.equal(Math.max(...layoutSprints(ten).map((s) => s.no)), 6);
  assert.ok(layoutSprints([{ title: 'x', details: 'y'.repeat(900) }])[0].objective.length <= 300);
  assert.deepEqual(layoutSprints([]), []);
});
