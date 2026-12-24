import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkTag } from '../../src/lib/tagCheck.ts';

const POOL = ['React', 'TypeScript', 'C++', 'AI / ML'];
const bad = (k: 'skill' | 'interest', v: string) => { const r = checkTag(k, v, POOL); assert.equal(r.ok, false, `${v} should be rejected`); };
const good = (k: 'skill' | 'interest', v: string, out = v) => { const r = checkTag(k, v, POOL); assert.deepEqual(r, { ok: true, value: out }, `${v} should be accepted`); };

test('keeps the list spelling of a known option, ignoring case and spaces', () => { good('skill', ' react ', 'React'); good('interest', 'ai / ml', 'AI / ML'); });
test('accepts real things that are not on the list', () => { ['Rust', 'Svelte', 'Figma prototyping', 'C#', 'Go', 'Public health', 'Climate tech', 'Women in tech', 'Node.js'].forEach((v) => good(v === 'Public health' || v === 'Climate tech' || v === 'Women in tech' ? 'interest' : 'skill', v)); });
test('rejects keyboard mashing and word-less strings', () => { ['asdfgh', 'qwerty', 'zzzzzz', 'bcdfghjk', 'aaaaaa'].forEach((v) => bad('skill', v)); });
test('rejects sentences and statements about the person', () => { bad('skill', 'i am very good at everything'); bad('skill', 'my favourite thing to do'); bad('interest', 'the stuff I like to do on weekends'); });
test('rejects links, emails, symbols, numbers and too long or too short text', () => { ['https://x.com', 'me@x.com', 'react.com', '12345', '!!!', 'a', 'x'.repeat(31), '<script>'].forEach((v) => bad('skill', v)); });
test('rejects rude words, including simple letter swaps', () => { bad('interest', 'porn'); bad('skill', 'sh1t'); bad('interest', 'f u c k'.replace(/ /g, '')); });
test('rejects a group of people as a topic', () => { bad('interest', 'black people'); bad('interest', 'young men'); bad('skill', 'smart girls'); });
test('empty input gives a message, not a value', () => { const r = checkTag('skill', '   ', POOL); assert.equal(r.ok, false); });

import { resolveTag, tagSuggestions } from '../../src/lib/tagCheck.ts';
test('only things on the approved list can be added, however they are written', () => {
  const ok = (k: 'skill' | 'interest', v: string, out: string, pool: string[] = []) => assert.deepEqual(resolveTag(k, v, pool), { ok: true, value: out }, v);
  ok('skill', 'react', 'React'); ok('skill', 'ReactJS', 'React'); ok('skill', 'node', 'Node.js'); ok('skill', 'golang', 'Go'); ok('skill', 'Figma', 'Figma'); ok('skill', 'ux', 'UX Design'); ok('skill', 'k8s', 'Kubernetes');
  ok('interest', 'climate tech', 'Climate'); ok('interest', 'edtech', 'Education'); ok('skill', 'Something Saved', 'Something Saved', ['Something Saved']);
});
test('a real word that is not a skill or interest is refused, and can be suggested', () => {
  for (const v of ['banana', 'table', 'sandwich', 'Zorbulon']) { const r = resolveTag('skill', v); assert.equal(r.ok, false, v); assert.equal(!r.ok && r.suggestable, true, v); }
  const i = resolveTag('interest', 'banana'); assert.equal(i.ok, false);
});
test('junk is refused and not offered for suggestion', () => {
  for (const v of ['asdfgh', 'porn', 'black people', 'https://x.com']) { const r = resolveTag('skill', v); assert.equal(r.ok, false, v); assert.ok(!(!r.ok && r.suggestable), v); }
});
test('suggestions come from the list and skip what is already chosen', () => {
  assert.equal(tagSuggestions('skill', 'reac')[0], 'React');
  assert.ok(!tagSuggestions('skill', 'reac', [], ['React']).includes('React'));
  assert.deepEqual(tagSuggestions('skill', 'banana'), []);
});
