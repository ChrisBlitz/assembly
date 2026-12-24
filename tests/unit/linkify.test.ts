import assert from 'node:assert/strict';
import { test } from 'node:test';
import { linkify } from '../../src/lib/linkify.ts';

test('plain text stays one piece', () => assert.deepEqual(linkify('no links here'), [{ text: 'no links here' }]));
test('a web address becomes a link piece, the text around it is kept', () => {
  assert.deepEqual(linkify('Link: https://github.com/a/b/pull/3 thanks'), [{ text: 'Link: ' }, { text: 'https://github.com/a/b/pull/3', url: 'https://github.com/a/b/pull/3' }, { text: ' thanks' }]);
});
test('punctuation at the end of a sentence is not part of the link', () => {
  const p = linkify('See https://figma.com/file/x.'); assert.equal(p[1].url, 'https://figma.com/file/x'); assert.equal(p[2].text, '.');
  assert.equal(linkify('(https://example.com/a)')[1].url, 'https://example.com/a');
});
test('only http and https are linked; other schemes and bare words are not', () => {
  for (const t of ['javascript:alert(1)', 'ftp://x.com/a', 'data:text/html,hi', 'https://', 'https://localhost']) assert.ok(linkify(t).every((x) => !x.url), t);
});
test('several links in one message', () => { assert.equal(linkify('a https://x.com/1 b https://y.org/2').filter((p) => p.url).length, 2); });
test('the review comment the page writes has a clickable link', () => {
  const p = linkify('Sent for review.\nWhat I did: Built it.\nLink: https://github.com/a/b/pull/3'); assert.equal(p.filter((x) => x.url).length, 1);
});
