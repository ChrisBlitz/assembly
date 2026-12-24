import { test } from 'node:test';
import assert from 'node:assert/strict';

// Stage 4: a sign-in button is shown only for a provider the project has actually switched on.
process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
process.env.EXPO_PUBLIC_SUPABASE_KEY = 'sb_publishable_test';

async function fresh() { return (await import(`../../src/lib/authProviders.ts?${Math.random()}`)) as typeof import('../../src/lib/authProviders'); }
const reply = (body: unknown, ok = true) => (async () => ({ ok, json: async () => body })) as unknown as typeof fetch;

test('Google is offered only when the project says it is enabled', async () => {
  const real = globalThis.fetch;
  try {
    globalThis.fetch = reply({ external: { google: true, github: false } });
    assert.deepEqual(await (await fresh()).loadOAuthProviders(), { google: true, github: false });
    globalThis.fetch = reply({ external: { google: false } });
    assert.deepEqual(await (await fresh()).loadOAuthProviders(), { google: false, github: false });
  } finally { globalThis.fetch = real; }
});

test('any failure hides the button instead of showing one that cannot work', async () => {
  const real = globalThis.fetch;
  try {
    globalThis.fetch = reply({}, false);
    assert.deepEqual(await (await fresh()).loadOAuthProviders(), { google: false, github: false });
    globalThis.fetch = (async () => { throw new Error('offline'); }) as unknown as typeof fetch;
    assert.deepEqual(await (await fresh()).loadOAuthProviders(), { google: false, github: false });
  } finally { globalThis.fetch = real; }
});

test('the request carries only the public key', async () => {
  const real = globalThis.fetch; let seen: { url: string; headers: Record<string, string> } | null = null;
  try {
    globalThis.fetch = (async (u: string, init: { headers: Record<string, string> }) => { seen = { url: u, headers: init.headers }; return { ok: true, json: async () => ({ external: {} }) }; }) as unknown as typeof fetch;
    await (await fresh()).loadOAuthProviders();
    assert.equal(seen!.url, 'https://example.supabase.co/auth/v1/settings');
    assert.deepEqual(Object.keys(seen!.headers), ['apikey']);
  } finally { globalThis.fetch = real; }
});

test('GitHub verification is on only when the project says the GitHub provider is enabled', async () => {
  const real = globalThis.fetch;
  try {
    globalThis.fetch = reply({ external: { google: false, github: true } });
    assert.deepEqual(await (await fresh()).loadOAuthProviders(), { google: false, github: true });
    globalThis.fetch = reply({ external: { email: true } });
    assert.equal((await (await fresh()).loadOAuthProviders()).github, false);
  } finally { globalThis.fetch = real; }
});

// The two GitHub functions are probed independently of the sign-in provider (and of each other).
const ask = (fetchImpl: typeof fetch, cap: 'connect' | 'verify' | 'sync') => (async () => {
  const real = globalThis.fetch; globalThis.fetch = fetchImpl;
  try { return await (await fresh()).loadGithubCapability(cap); } finally { globalThis.fetch = real; }
})();
const routes = (map: Record<string, number | 'throw'>, settings: unknown = { external: { github: false } }) => (async (u: string, init?: { method?: string }) => {
  if (u.endsWith('/auth/v1/settings')) return { ok: true, json: async () => settings };
  const name = u.split('/functions/v1/')[1]; const r = map[name];
  if (r === 'throw' || r === undefined) throw new TypeError('blocked');
  assert.equal(init?.method, 'OPTIONS');
  return { ok: r === 200, status: r };
}) as unknown as typeof fetch;

test('verify and sync are on only when their own function answers the website with a plain 200', async () => {
  const f = routes({ 'github-verify': 200, 'github-activity': 404 });
  assert.equal(await ask(f, 'verify'), true);
  assert.equal(await ask(f, 'sync'), false);
});
test('a function that is not deployed (404), refuses this site (403), or cannot be reached is not available', async () => {
  for (const status of [404, 403, 401, 500, 204] as const) assert.equal(await ask(routes({ 'github-verify': status }), 'verify'), false, String(status));
  assert.equal(await ask(routes({ 'github-verify': 'throw' }), 'verify'), false);
});
test('the sign-in provider says nothing about the functions, and the functions say nothing about the provider', async () => {
  const providerOnly = routes({}, { external: { github: true } });
  assert.equal(await ask(providerOnly, 'connect'), true); assert.equal(await ask(providerOnly, 'verify'), false); assert.equal(await ask(providerOnly, 'sync'), false);
  const functionsOnly = routes({ 'github-verify': 200, 'github-activity': 200 }, { external: { github: false } });
  assert.equal(await ask(functionsOnly, 'connect'), false); assert.equal(await ask(functionsOnly, 'verify'), true); assert.equal(await ask(functionsOnly, 'sync'), true);
});
test('the probe sends no credentials and runs nothing: an OPTIONS request to the function address only', async () => {
  let seen: { url: string; init: Record<string, unknown> } | null = null;
  await ask((async (u: string, init: Record<string, unknown>) => { seen = { url: u, init }; return { ok: true, status: 200 }; }) as unknown as typeof fetch, 'verify');
  assert.equal(seen!.url, 'https://example.supabase.co/functions/v1/github-verify');
  assert.deepEqual(Object.keys(seen!.init), ['method']); assert.equal(seen!.init.method, 'OPTIONS');
});
