import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ASSIST_KINDS, ASSIST_KIND_HELP, ASSIST_SCHEMA, cleanAssist, normalizeAssist } from '../../supabase/functions/_shared/copilotTasks.ts';

const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
test('sprint reviews are one of the kinds, with their own instructions', () => { assert.ok(ASSIST_KINDS.includes('sprint_review' as never)); assert.match(ASSIST_KIND_HELP['sprint_review' as never], /do not spin it/); });
test('every kind has instructions, and the schema closes its objects', () => {
  for (const k of ASSIST_KINDS) assert.ok(ASSIST_KIND_HELP[k].length > 40, k);
  const walk = (s: any): boolean => s.type === 'object' ? s.additionalProperties === false && [...s.required].sort().join() === Object.keys(s.properties).sort().join() && Object.values(s.properties).every(walk) : s.items ? walk(s.items) : true;
  assert.ok(walk(ASSIST_SCHEMA));
});
test('recommended projects must be ones the server really offered: invented or repeated ids are dropped', () => {
  const r = normalizeAssist({ projects: [{ id: A, why: 'Python match', gaps: '' }, { id: B, why: 'invented', gaps: '' }, { id: A, why: 'dup', gaps: '' }, { id: 'not-an-id', why: 'x', gaps: '' }] }, [A]);
  assert.deepEqual(r.projects.map((p) => p.id), [A]); assert.equal(r.projects[0].why, 'Python match');
});
test('answers are capped, empty items dropped, and a draft keeps its line breaks', () => {
  const r = normalizeAssist({ answer: 'a'.repeat(3000), items: [{ title: '', detail: 'x' }, { title: 'Real', detail: 'd' }], suggested_text: 'Hi team,\n\nQuick update.', questions: ['q1', 'q2', 'q3'], tasks: [{ title: '', done_when: 'x' }, { title: 'Do it', done_when: 'y' }] });
  assert.equal(r.answer.length, 1200); assert.equal(r.items.length, 1); assert.equal(r.suggested_text, 'Hi team,\n\nQuick update.'); assert.equal(r.questions.length, 2); assert.equal(r.tasks.length, 1);
  assert.deepEqual(normalizeAssist(null).projects, []);
});
test('input: a known kind is required; searching and message drafting need something to go on', () => {
  assert.equal(cleanAssist({ kind: 'drop_table' }).ok, false);
  assert.equal(cleanAssist({ kind: 'discover', question: 'hi' }).ok, false);
  assert.equal(cleanAssist({ kind: 'discover', question: 'beginner Python projects' }).ok, true);
  assert.equal(cleanAssist({ kind: 'message_draft', question: '' }).ok, false);
  assert.equal(cleanAssist({ kind: 'next_steps' }).ok, true);
});
