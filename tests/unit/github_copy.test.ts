import { test } from 'node:test';
import assert from 'node:assert/strict';
import { githubReadRows } from '../../src/lib/githubCopy.ts';

// The setup step may say it reads pull request and commit counts only when team activity sync is really available.
const second = (verify: boolean, sync: boolean) => githubReadRows({ verify, sync })[1][0];

test('with sync available the accurate description of merged pull request and commit counts stays', () => {
  for (const verify of [true, false]) assert.equal(second(verify, true), 'Merged pull request and commit counts (public repos)');
});
test('with sync unavailable no row claims to read pull request or commit counts', () => {
  for (const verify of [true, false]) for (const [read] of githubReadRows({ verify, sync: false })) assert.doesNotMatch(read, /commit counts|Merged pull request/i);
});
test('with only checking available the row says what is really read: the link you submit', () => {
  assert.match(second(true, false), /link in a check-in/);
});
test('with neither available the row says nothing else is read yet', () => {
  assert.match(second(false, false), /Nothing else yet/);
});
test('the other rows, and every "never" promise, are the same in every combination', () => {
  const base = githubReadRows({ verify: true, sync: true });
  for (const verify of [true, false]) for (const sync of [true, false]) {
    const rows = githubReadRows({ verify, sync });
    assert.equal(rows.length, 3); assert.deepEqual(rows.map((r) => r[1]), base.map((r) => r[1])); assert.deepEqual([rows[0][0], rows[2][0]], [base[0][0], base[2][0]]);
  }
});
