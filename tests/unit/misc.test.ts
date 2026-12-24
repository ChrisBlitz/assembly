import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRecoveryLink } from '@/lib/recoveryLink';
import { friendlyMessage, toError } from '@/lib/errors';
import { githubUsername, skillEvidenced } from '@/lib/github';
import { initials, shortAgo, timeAgo } from '@/lib/format';
import { ago } from './fixtures.ts';

import { store as mem } from '../stubs/asyncstorage.mjs';
const gh = await import('@/lib/githubRepo');

test('password reset links: tokens, expired links and junk', () => {
  assert.deepEqual(parseRecoveryLink('assembly://reset-password#access_token=AAA&refresh_token=BBB&type=recovery'), { kind: 'tokens', accessToken: 'AAA', refreshToken: 'BBB' });
  assert.deepEqual(parseRecoveryLink('exp://192.168.1.5:8081/--/reset-password#access_token=A.B-C&refresh_token=r'), { kind: 'tokens', accessToken: 'A.B-C', refreshToken: 'r' });
  assert.equal(parseRecoveryLink('assembly://reset-password#error=access_denied&error_description=Email+link+is+invalid+or+has+expired').kind, 'error');
  assert.equal(parseRecoveryLink('assembly://reset-password').kind, 'none'); assert.equal(parseRecoveryLink(null).kind, 'none'); assert.equal(parseRecoveryLink('').kind, 'none');
  assert.equal(parseRecoveryLink('assembly://reset-password#access_token=only').kind, 'none', 'a half-link is not a login');
});
test('friendly errors: network, session, permission, schema — and unknown text passes through', () => {
  assert.match(friendlyMessage(new Error('Network request failed')), /reach the server/i);
  assert.match(friendlyMessage('JWT expired'), /session expired/i);
  assert.match(friendlyMessage('new row violates row-level security policy'), /permission/i);
  assert.match(friendlyMessage('permission denied for table x'), /permission/i);
  assert.match(friendlyMessage("Could not find the 'country' column of 'profiles' in the schema cache"), /migrations/i);
  assert.equal(friendlyMessage('Wrong email or password'), 'Wrong email or password');
  assert.match(friendlyMessage(undefined), /Something went wrong/); assert.match(friendlyMessage(null), /Something went wrong/);
  assert.ok(toError({ message: 'Failed to fetch' }) instanceof Error);
});
test('github usernames: profile links and handles are accepted, junk is rejected', () => {
  for (const v of ['ada', '@ada', 'github.com/ada', 'https://github.com/ada', 'https://www.github.com/ada/repo?tab=x']) assert.equal(githubUsername(v), 'ada', v);
  for (const v of ['', ' ', undefined, null, '-bad', 'has space', 'a'.repeat(40), 'https://example.com/ada']) assert.equal(githubUsername(v as any), null, String(v));
  assert.equal(skillEvidenced('Python', ['python']), true); assert.equal(skillEvidenced('React', ['javascript']), true);
  assert.equal(skillEvidenced('Rust', ['python']), false); assert.equal(skillEvidenced('Go', undefined), false);
});
test('repo links parse to owner/repo', () => {
  assert.equal(gh.parseRepo('https://github.com/ada/engine'), 'ada/engine'); assert.equal(gh.parseRepo('www.github.com/ada/engine.git'), 'ada/engine'); assert.equal(gh.parseRepo('ada/engine'), 'ada/engine');
  for (const v of ['https://github.com/ada', 'not a url', '', undefined, null]) assert.equal(gh.parseRepo(v as any), null);
});

// Mock GitHub: ok / empty repo / 404 / rate limited.
let calls = 0; let mode: 'ok' | 'empty' | 'limit' | '404' | 'down' = 'ok';
const hdr = (h: Record<string, string> = {}) => ({ get: (k: string) => h[k.toLowerCase()] ?? null });
(globalThis as any).fetch = async (url: string) => {
  calls++;
  if (mode === 'down') throw new TypeError('Network request failed');
  if (mode === '404') return { ok: false, status: 404, headers: hdr(), json: async () => ({}) };
  if (mode === 'limit') return { ok: false, status: 403, headers: hdr({ 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(Math.floor(Date.now() / 1000) + 600) }), json: async () => ({}) };
  if (url.includes('/commits') && mode === 'empty') return { ok: false, status: 409, headers: hdr(), json: async () => ({}) };
  const body = url.includes('/commits') ? [{ sha: 'a1', html_url: 'u', commit: { message: 'Fix drift\n\nbody', author: { name: 'Sam', date: new Date().toISOString() } }, author: { login: 'sam' } }]
    : url.includes('/pulls') ? [{ number: 3, title: 'Add BLE', merged_at: new Date().toISOString(), user: { login: 'kim' }, html_url: 'p' }, { number: 2, title: 'closed only', merged_at: null, user: { login: 'x' }, html_url: 'q' }]
    : { full_name: 'ada/engine', description: 'd', language: 'Rust', stargazers_count: 7, open_issues_count: 2, pushed_at: new Date().toISOString(), html_url: 'h', archived: false };
  return { ok: true, status: 200, headers: hdr(), json: async () => body };
};
test('GitHub repo: maps data, first line of commits only, merged PRs only, 3 requests', async () => {
  mem.clear(); calls = 0; const a = await gh.fetchRepoActivity('ada/engine');
  assert.equal(a.language, 'Rust'); assert.equal(a.commits[0].message, 'Fix drift'); assert.equal(a.merged.length, 1); assert.equal(a.merged[0].title, 'Add BLE'); assert.equal(calls, 3);
});
test('GitHub repo: second call within 30 minutes uses the cache (no requests)', async () => { calls = 0; const a = await gh.fetchRepoActivity('ada/engine'); assert.equal(calls, 0); assert.ok(!a.stale); });
test('GitHub repo: offline falls back to the last saved copy, labelled stale', async () => {
  const k = 'engineered.gh.repo.ada/engine'; const c = JSON.parse(mem.get(k)!); c.fetchedAt = Date.now() - 2 * 3600e3; mem.set(k, JSON.stringify(c));
  mode = 'down'; const a = await gh.fetchRepoActivity('ada/engine'); assert.equal(a.stale, true);
  await assert.rejects(gh.fetchRepoActivity('never/seen'), /Network/);
});
test('GitHub repo: private/missing repo → typed error; an empty repo (commits answer 409) still loads', async () => {
  mode = '404'; await assert.rejects(gh.fetchRepoActivity('ghost/missing'), (e: any) => e instanceof gh.RepoNotFoundError);
  mode = 'empty'; const a = await gh.fetchRepoActivity('empty/repo'); assert.equal(a.commits.length, 0); assert.equal(a.fullName, 'ada/engine');
  mode = 'ok';
});
// Keep this LAST among the GitHub tests: it leaves the module in its (intended) 10-minute cooldown.
test('GitHub repo: rate limit → typed error for uncached repos and a stale copy for cached ones; then stops asking', async () => {
  mode = 'limit'; const k = 'engineered.gh.repo.ada/engine'; const c = JSON.parse(mem.get(k)!); c.fetchedAt = Date.now() - 2 * 3600e3; mem.set(k, JSON.stringify(c));
  assert.equal((await gh.fetchRepoActivity('ada/engine')).stale, true);
  await assert.rejects(gh.fetchRepoActivity('new/repo'), (e: any) => e instanceof gh.GithubLimitError);
  const before = calls; await assert.rejects(gh.fetchRepoActivity('another/repo'), (e: any) => e instanceof gh.GithubLimitError);
  assert.equal(calls, before, 'no network call while cooling down');
});
test('time formatting helpers', () => {
  assert.match(timeAgo(ago(0)), /m ago|h ago/); assert.match(timeAgo(ago(2)), /d ago/); assert.ok(shortAgo(ago(40)).length > 0);
  assert.equal(initials('Sam Lee'), 'SL'); assert.equal(initials('prince'), 'P'); assert.doesNotThrow(() => initials(''));
});
