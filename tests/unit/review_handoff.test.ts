import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkHandoff, normalizeLink } from '../../src/lib/reviewHandoff.ts';

const NOTE = 'Built the quiz screen: it shows one question at a time, with a progress bar and the score at the end.';

test('links are tidied and anything that is not a web address is refused', () => {
  assert.equal(normalizeLink('github.com/a/b/pull/3'), 'https://github.com/a/b/pull/3');
  assert.equal(normalizeLink(' https://www.figma.com/file/abc '), 'https://www.figma.com/file/abc');
  for (const bad of ['', 'hello', 'not a link', 'javascript:alert(1)', 'ftp://x.com/file', 'https://user:pw@x.com', 'localhost']) assert.equal(normalizeLink(bad), null, bad);
});
test('a detailed note and a link make a comment for the reviewer', () => {
  const r = checkHandoff({ note: NOTE, link: 'github.com/a/b/pull/3', noLink: false });
  assert.equal(r.ok, true);
  if (r.ok) { assert.match(r.comment, /What I did: Built the quiz screen/); assert.match(r.comment, /Link: https:\/\/github.com\/a\/b\/pull\/3/); assert.ok(r.comment.length <= 1000); }
});
test('a short note is refused', () => { const r = checkHandoff({ note: 'done', link: 'github.com/a/b', noLink: false }); assert.equal(r.ok, false); assert.ok(!r.ok && r.errors.note); });
test('a missing or bad link is refused unless the task has no link', () => {
  assert.ok(!checkHandoff({ note: NOTE, link: '', noLink: false }).ok);
  assert.ok(!checkHandoff({ note: NOTE, link: 'nope', noLink: false }).ok);
  const r = checkHandoff({ note: NOTE, link: '', noLink: true });
  assert.equal(r.ok, true); if (r.ok) assert.match(r.comment, /Link: none/);
});
test('the longest allowed note still fits a 1,000-character comment', () => {
  const r = checkHandoff({ note: 'x'.repeat(600), link: `github.com/${'a'.repeat(200)}`, noLink: false });
  assert.equal(r.ok, true); if (r.ok) assert.ok(r.comment.length <= 1000, String(r.comment.length));
});
