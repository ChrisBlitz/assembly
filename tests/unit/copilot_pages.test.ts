import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pageContext } from '../../src/lib/copilotPages.ts';

const ID = '3f2a9c1e-5b7d-4e8a-9c2b-1d4e6f8a0b3c';
const kinds = (p: string) => pageContext(p).actions.map((a) => a.kind);
test('each page offers the help that fits it', () => {
  assert.deepEqual(kinds('/discover'), ['discover', 'next_steps']);
  assert.deepEqual(kinds(`/project/${ID}`), ['project_fit', 'project_explain']);
  assert.deepEqual(kinds(`/workspace/${ID}`), ['workspace', 'sprint_plan', 'sprint_review', 'update_draft', 'conversation_summary']);
  assert.deepEqual(kinds('/inbox'), ['message_draft']); assert.deepEqual(kinds('/chat/abc'), ['message_draft']);
  assert.deepEqual(kinds('/edit-profile'), ['profile', 'github_work']); assert.deepEqual(kinds('/'), ['next_steps', 'discover']);
});
test('project and workspace pages carry the project id; others do not', () => {
  assert.equal(pageContext(`/project/${ID}`).projectId, ID); assert.equal(pageContext(`/workspace/${ID}`).projectId, ID); assert.equal(pageContext('/discover').projectId, undefined);
});
test('sprint planning is marked founder-only; searching and drafting ask for input first', () => {
  const w = pageContext(`/workspace/${ID}`).actions; assert.equal(w.find((a) => a.kind === 'sprint_plan')?.founderOnly, true);
  assert.ok(pageContext('/discover').actions[0].ask); assert.ok(pageContext('/inbox').actions[0].ask);
});
test('unknown pages still get a safe default and a project path without a valid id gets none', () => {
  assert.deepEqual(kinds('/settings-x'), ['next_steps']); assert.equal(pageContext('/project/not-an-id').page, 'other');
});
