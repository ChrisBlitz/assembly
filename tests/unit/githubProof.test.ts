import { test } from 'node:test';
import assert from 'node:assert/strict';
import { artifactFromGithub, canonical, decideVerdict, parseGithubProof, parseRepo } from '../../supabase/functions/_shared/githubProof.ts';

const PR = 'https://github.com/Team/StudyMate/pull/7';
const ok = (over: Partial<Parameters<typeof decideVerdict>[0]> = {}) => decideVerdict({
  proofUrl: PR, projectRepoUrl: 'https://github.com/team/studymate', linkedGithubId: 1001, joinedAt: '2026-11-01T00:00:00Z',
  artifact: { found: true, authorId: 1001, authorLogin: 'bob', createdAt: '2026-11-05T00:00:00Z', merged: true }, ...over,
});

test('parses pull requests and commits, case-insensitively, ignoring trailing paths', () => {
  assert.deepEqual(parseGithubProof('https://GitHub.com/Team/StudyMate/pull/7/files#diff'), { owner: 'team', repo: 'studymate', kind: 'pull', ref: '7' });
  assert.equal(parseGithubProof('https://github.com/a/b/commit/ABC123')?.ref, 'abc123');
  assert.equal(canonical(parseGithubProof(PR)!), 'team/studymate/pull/7');
  for (const bad of ['https://github.com/a/b', 'https://github.com/a/b/issues/3', 'https://gitlab.com/a/b/pull/1', '', null]) assert.equal(parseGithubProof(bad), null);
  assert.deepEqual(parseRepo('github.com/Team/StudyMate.git'), { owner: 'team', repo: 'studymate' });
});

test('verified: right repo, your proven account, after you joined', () => {
  assert.deepEqual(ok(), { status: 'verified', login: 'bob', merged: true });
  assert.equal(ok({ projectRepoUrl: null }).status, 'verified'); // a project with no repo accepts any repo
  assert.equal(ok({ artifact: { found: true, authorId: 1001, authorLogin: 'bob', createdAt: '2026-10-31T12:00:00Z', merged: false } }).status, 'verified'); // within a day of joining
});

test('each way of gaming it is caught', () => {
  assert.equal(ok({ proofUrl: 'https://figma.com/file/x' }).status, 'not_github');
  assert.equal(ok({ linkedGithubId: null }).status, 'unlinked');
  assert.equal(ok({ proofUrl: 'https://github.com/someone/else/pull/7' }).status, 'wrong_repo');
  assert.equal(ok({ artifact: { found: true, authorId: 42, authorLogin: 'torvalds', createdAt: '2026-11-05T00:00:00Z', merged: true } }).status, 'author_mismatch');
  assert.equal(ok({ artifact: { found: true, authorId: null, authorLogin: null, createdAt: '2026-11-05T00:00:00Z', merged: null } }).status, 'author_mismatch');
  assert.equal(ok({ artifact: { found: true, authorId: 1001, authorLogin: 'bob', createdAt: '2026-09-01T00:00:00Z', merged: true } }).status, 'before_join');
  assert.equal(ok({ artifact: { found: false, reason: 'not_found' } }).status, 'not_found');
  assert.equal(ok({ artifact: undefined }).status, 'error');
});

test('reads GitHub REST responses', () => {
  assert.deepEqual(artifactFromGithub('pull', 200, { user: { id: 1, login: 'a' }, created_at: '2026-01-01', merged_at: '2026-01-02' }), { found: true, authorId: 1, authorLogin: 'a', createdAt: '2026-01-01', merged: true });
  assert.deepEqual(artifactFromGithub('commit', 200, { author: null, commit: { author: { date: '2026-01-01' } } }), { found: true, authorId: null, authorLogin: null, createdAt: '2026-01-01', merged: null });
  assert.deepEqual(artifactFromGithub('pull', 404, {}), { found: false, reason: 'not_found' });
  assert.deepEqual(artifactFromGithub('pull', 403, {}), { found: false, reason: 'error' });
});

test('Stage 3: crafted owner or repo names can never change the GitHub API path or query the server calls', () => {
  for (const bad of [
    'https://github.com/../x/pull/1', 'https://github.com/./x/pull/1', 'https://github.com/a/../pull/1',
    'https://github.com/a%2fb/c/pull/1', 'https://github.com/a/b&per_page=100/pull/1', 'https://github.com/a/b?x=1/pull/1',
    'https://github.com/a b/c/pull/1', 'https://github.com.evil.com/a/b/pull/1',
  ]) assert.equal(parseGithubProof(bad), null, bad);
  for (const bad of ['https://github.com/../x', 'github.com/a/..', 'https://github.com/a%2Fb/c', 'https://github.com/a+type:pr/c']) assert.equal(parseRepo(bad), null, bad);
  // Real-world links keep working.
  assert.deepEqual(parseRepo('https://github.com/my-org/my_repo.js/tree/main'), { owner: 'my-org', repo: 'my_repo.js' });
  assert.equal(parseGithubProof('https://github.com/a/b/pull/12/commits')?.ref, '12');
});
