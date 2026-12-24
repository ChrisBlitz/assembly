import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compareAuthor, parseGithubLink } from '../../src/lib/githubCheck.ts';

test('pull requests and commits on GitHub are recognised; anything else is ignored', () => {
  assert.deepEqual(parseGithubLink('https://github.com/team/app/pull/12'), { kind: 'pull', owner: 'team', repo: 'app', number: 12 });
  assert.deepEqual(parseGithubLink('https://github.com/team/app/commit/a1b2c3d4'), { kind: 'commit', owner: 'team', repo: 'app', sha: 'a1b2c3d4' });
  for (const u of ['https://figma.com/file/x', 'http://github.com/team/app/pull/1', 'https://github.com/team/app', 'https://github.com/team/app/pull/abc', 'https://evil.com/github.com/a/b/pull/1', undefined]) assert.equal(parseGithubLink(u), null, String(u));
});
test('the author is compared with the contributor\'s linked GitHub, case-insensitively; no linked account means no verdict', () => {
  assert.deepEqual(compareAuthor('Ada', 'github.com/ada'), { author: 'Ada', matches: true });
  assert.deepEqual(compareAuthor('mallory', 'https://github.com/ada'), { author: 'mallory', matches: false });
  assert.deepEqual(compareAuthor('ada', undefined), { author: 'ada', matches: null });
  assert.equal(compareAuthor(null, 'ada'), null);
});
