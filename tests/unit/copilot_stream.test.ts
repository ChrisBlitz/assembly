import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseSse, partialJsonString } from '../../src/lib/copilotStream.ts';

const FULL = JSON.stringify({ reply: 'Nice. Who has "this" problem?\nTell me more.', suggestions: ['Students'], draft: { name: 'x', reply: 'inner' } });
test('the reply grows as the JSON is written, never showing half an escape or the closing quote', () => {
  let seen = '';
  for (let n = 0; n <= FULL.length; n++) { const t = partialJsonString(FULL.slice(0, n), 'reply'); assert.ok(t.startsWith(seen) || seen.startsWith(t), `shrank at ${n}`); assert.ok(!t.includes('\\'), `half escape at ${n}`); assert.ok(!t.includes('"') || FULL.slice(0, n).includes('\\"') , 'quote'); seen = t.length > seen.length ? t : seen; }
  assert.equal(partialJsonString(FULL, 'reply'), 'Nice. Who has "this" problem?\nTell me more.');
});
test('nothing before the field starts; the first matching field wins; unicode escapes decode', () => {
  assert.equal(partialJsonString('{"rep', 'reply'), ''); assert.equal(partialJsonString('{"suggestions":["a"],"reply":"hi', 'reply'), 'hi');
  assert.equal(partialJsonString('{"answer":"caf\\u00e9"}', 'answer'), 'café'); assert.equal(partialJsonString('{"answer":"caf\\u00', 'answer'), 'caf');
  assert.equal(partialJsonString('{"reply": "a","draft":{"reply":"inner"}}', 'reply'), 'a');
});
test('server-sent events are split on blank lines and a half event waits for the rest', () => {
  const a = parseSse('event: delta\ndata: {"t":"Hel"}\n\nevent: delta\ndata: {"t":"lo"}\n\nevent: result\ndata: {"sta');
  assert.deepEqual(a.events, [{ event: 'delta', data: '{"t":"Hel"}' }, { event: 'delta', data: '{"t":"lo"}' }]); assert.equal(a.rest, 'event: result\ndata: {"sta');
  const b = parseSse(a.rest + 'tus":200}\n\n'); assert.deepEqual(b.events, [{ event: 'result', data: '{"status":200}' }]); assert.equal(b.rest, '');
});
