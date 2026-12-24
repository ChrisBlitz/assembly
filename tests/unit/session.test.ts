import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { secureSessionStorage as s } from '@/lib/secureSession';
import { store as secure, control } from '../stubs/securestore.mjs';
import { store as legacy } from '../stubs/asyncstorage.mjs';

const KEY = 'sb-project-auth-token';
const session = (n: number) => JSON.stringify({ access_token: 'a'.repeat(n), refresh_token: 'r'.repeat(40), user: { id: 'u1', email: 'a@b.co' } });
beforeEach(() => { secure.clear(); legacy.clear(); control.fail = false; });

test('a session round-trips at and around the chunk boundary, and for large values', async () => {
  for (const n of [0, 1, 1799, 1800, 1801, 3599, 3600, 3601, 20000]) {
    const v = session(n); await s.setItem(KEY, v);
    assert.equal(await s.getItem(KEY), v, `size ${v.length}`);
  }
});
test('every stored chunk stays under the keychain\'s 2 KB comfort limit', async () => {
  await s.setItem(KEY, session(9000));
  for (const [k, v] of secure) if (!k.endsWith('.n')) assert.ok(v.length <= 1800, `${k} is ${v.length}`);
});
test('shrinking a session leaves no orphaned chunks behind', async () => {
  await s.setItem(KEY, session(9000)); const big = secure.size;
  await s.setItem(KEY, session(100));
  assert.ok(secure.size < big); assert.equal(secure.size, 2, 'one chunk + the count');
  assert.equal(await s.getItem(KEY), session(100));
});
test('removing the session clears every chunk (sign-out leaves nothing in the keychain)', async () => {
  await s.setItem(KEY, session(9000)); await s.removeItem(KEY);
  assert.equal(secure.size, 0); assert.equal(await s.getItem(KEY), null);
});
test('an existing session from the old AsyncStorage version is moved into the keychain, not lost', async () => {
  legacy.set(KEY, session(500));
  assert.equal(await s.getItem(KEY), session(500), 'user stays signed in after the update');
  assert.equal(legacy.has(KEY), false, 'the plain-text copy is removed'); assert.ok(secure.has(`${KEY}.n`));
  assert.equal(await s.getItem(KEY), session(500), 'and reads from the keychain next time');
});
test('a half-written session (power loss mid-save) reads as signed out instead of corrupt data', async () => {
  await s.setItem(KEY, session(9000)); secure.delete(`${KEY}.2`);
  assert.equal(await s.getItem(KEY), null);
  secure.clear(); secure.set(`${KEY}.0`, 'partial-only');   // chunk written but the count never was
  assert.equal(await s.getItem(KEY), null);
});
test('if the keychain is unavailable the app falls back to AsyncStorage instead of locking the user out', async () => {
  control.fail = true;
  await s.setItem(KEY, session(300));
  assert.equal(legacy.get(KEY), session(300)); assert.equal(await s.getItem(KEY), session(300));
  await s.removeItem(KEY); assert.equal(legacy.has(KEY), false);
});
test('a missing session is null', async () => assert.equal(await s.getItem('nothing-here'), null));
test('two different keys do not interfere', async () => {
  await s.setItem('a', 'AAAA'.repeat(1000)); await s.setItem('b', 'BB'); await s.removeItem('a');
  assert.equal(await s.getItem('b'), 'BB'); assert.equal(await s.getItem('a'), null);
});
