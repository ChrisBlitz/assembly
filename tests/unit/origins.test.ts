import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withCors } from '../../supabase/functions/_shared/cors.ts';
import { originAllowed, originConfig } from '../../supabase/functions/_shared/origins.ts';

const prod = originConfig({ ALLOWED_ORIGINS: 'https://app.example.com, https://www.example.com/' });

// ───────── origin rules ─────────
test('exact origins: only the listed ones; a trailing slash or letter case in the setting does not matter', () => {
  assert.equal(originAllowed('https://app.example.com', prod), true);
  assert.equal(originAllowed('https://www.example.com', prod), true);
  assert.equal(originAllowed('HTTPS://App.Example.com', originConfig({ ALLOWED_ORIGINS: 'https://APP.example.com/' })), true);
  for (const o of ['https://evil.example.com', 'http://app.example.com', 'https://app.example.com.evil.io', 'https://example.com', 'https://app.example.com:8443',
    'https://app.example.com@evil.com', 'https://evil.com#https://app.example.com', 'https://app.example.com/path', 'null', '', undefined, null]) assert.equal(originAllowed(o as string, prod), false, String(o));
});

test('malformed ALLOWED_ORIGINS entries are ignored, never half-honoured', () => {
  for (const bad of ['*', 'https://*', 'https://*.example.com', 'app.example.com', 'http://app.example.com', 'https://app.example.com/path', 'https://', 'https://exa mple.com', 'ftp://app.example.com', ',,,', '  ']) {
    const cfg = originConfig({ ALLOWED_ORIGINS: bad });
    assert.deepEqual(cfg.exact, [], bad);
    assert.equal(originAllowed('https://app.example.com', cfg), false, bad);
    assert.equal(originAllowed('https://anything.example.com', cfg), false, bad);
  }
  // one good entry among bad ones still works, and only that one
  const mixed = originConfig({ ALLOWED_ORIGINS: '*, https://ok.example.com, http://nope.example.com' });
  assert.equal(originAllowed('https://ok.example.com', mixed), true);
  assert.equal(originAllowed('http://nope.example.com', mixed), false);
});

test('nothing set means nothing allowed (fails closed), including localhost', () => {
  const none = originConfig({});
  for (const o of ['https://app.example.com', 'http://localhost:8081', 'http://127.0.0.1:3000']) assert.equal(originAllowed(o, none), false, o);
});

test('localhost is on only when ALLOW_LOCALHOST is exactly "true"; every other value, including typos, leaves it off', () => {
  for (const v of ['true', 'TRUE', ' true ']) assert.equal(originAllowed('http://localhost:8081', originConfig({ ALLOW_LOCALHOST: v })), true, v);
  for (const v of ['false', 'FALSE', '0', 'no', 'off', 'yes', '1', 'ture', 'tru', '', undefined]) assert.equal(originAllowed('http://localhost:8081', originConfig({ ALLOW_LOCALHOST: v })), false, String(v));
  const dev = originConfig({ ALLOW_LOCALHOST: 'true' });
  for (const o of ['http://localhost:8081', 'http://localhost', 'http://127.0.0.1:19006']) assert.equal(originAllowed(o, dev), true, o);
  for (const o of ['https://localhost:8081', 'http://localhost.evil.com', 'http://evil.com/localhost', 'http://localhost:abc', 'http://localhost@evil.com', 'http://127.0.0.1.evil.com', 'http://0.0.0.0:3000', 'http://[::1]:3000']) assert.equal(originAllowed(o, dev), false, o);
});

test('preview patterns: https, a single hostname label, and only *.vercel.app hosts', () => {
  const cfg = originConfig({ ALLOWED_ORIGIN_PATTERNS: 'https://assembly-*-team.vercel.app' });
  for (const o of ['https://assembly-git-fix-team.vercel.app'.replace('git-fix', 'gitfix'), 'https://assembly-abc123-team.vercel.app', 'https://ASSEMBLY-ABC-TEAM.vercel.app']) assert.equal(originAllowed(o, cfg), true, o);
  for (const o of ['http://assembly-abc-team.vercel.app', 'https://assembly-a.b-team.vercel.app', 'https://assembly--team.vercel.app.evil.com', 'https://other-abc-team.vercel.app',
    'https://assembly-abc-team.vercel.app.evil.com', 'https://evil.com/assembly-abc-team.vercel.app', 'https://assembly-abc-team.vercel.app:8443', 'https://assembly-abc-team-vercel-app.evil.com', 'https://assembly-abc-team.vercel.app@evil.com']) assert.equal(originAllowed(o, cfg), false, o);
});

test('patterns that are too broad, off the Vercel preview domain, or malformed are ignored entirely', () => {
  for (const bad of ['*', 'https://*', 'https://*.com', 'https://*.example.com', 'http://assembly-*.vercel.app', 'https://*.*.vercel.app', 'https://assembly-*.vercel.app/x', 'https://assembly-*.vercel.app:443',
    'https://assembly-*.evil.com', 'https://assembly-*.vercel.app.evil.com', 'https://assembly-vercel.app', 'assembly-*.vercel.app']) {
    const cfg = originConfig({ ALLOWED_ORIGIN_PATTERNS: bad });
    assert.deepEqual(cfg.patterns, [], bad);
    for (const o of ['https://anything.vercel.app', 'https://assembly-x.vercel.app', 'https://evil.com']) assert.equal(originAllowed(o, cfg), false, `${bad} vs ${o}`);
  }
});

// ───────── the wrapper (what every function runs through) ─────────
const cfg = originConfig({ ALLOWED_ORIGINS: 'https://app.example.com' });
const ok = withCors(() => new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } }), cfg);
const req = (method: string, headers: Record<string, string> = {}) => new Request('https://fn.example.supabase.co/functions/v1/x', { method, headers, body: method === 'POST' ? '{}' : undefined });

test('no Origin header (phone app, scheduled sweep): the handler runs and no CORS headers are added', async () => {
  const r = await ok(req('POST'));
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('Access-Control-Allow-Origin'), null);
  assert.equal(r.headers.get('Vary'), 'Origin');
});

test('allowed origin: its own origin is echoed (never "*") on success', async () => {
  const r = await ok(req('POST', { Origin: 'https://app.example.com' }));
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('Access-Control-Allow-Origin'), 'https://app.example.com');
  assert.equal(r.headers.get('Content-Type'), 'application/json');
  assert.deepEqual(await r.json(), { ok: true });
});

test('preflight from an allowed origin lists the methods and headers the app sends', async () => {
  const r = await ok(req('OPTIONS', { Origin: 'https://app.example.com', 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'authorization,content-type,apikey,x-client-info' }));
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('Access-Control-Allow-Origin'), 'https://app.example.com');
  assert.equal(r.headers.get('Access-Control-Allow-Methods'), 'POST, OPTIONS');
  const allow = (r.headers.get('Access-Control-Allow-Headers') ?? '').split(',').map((s) => s.trim());
  for (const h of ['authorization', 'content-type', 'apikey', 'x-client-info']) assert.ok(allow.includes(h), h);
  assert.ok(Number(r.headers.get('Access-Control-Max-Age')) > 0);
});

test('every disallowed browser origin gets a 403 with no CORS grant, for preflight and for real requests; the handler never runs', async () => {
  let ran = 0;
  const guarded = withCors(() => { ran++; return new Response('x'); }, cfg);
  for (const origin of ['https://evil.com', 'null', 'http://app.example.com', 'https://app.example.com.evil.io', '']) {
    for (const method of ['OPTIONS', 'POST', 'GET']) {
      const r = await guarded(req(method, { Origin: origin }));
      assert.equal(r.status, 403, `${method} ${origin}`);
      assert.equal(r.headers.get('Access-Control-Allow-Origin'), null, `${method} ${origin}`);
      assert.deepEqual(await r.json(), { error: 'Origin not allowed' });
    }
  }
  assert.equal(ran, 0);
});

test('error responses from the handler still carry the CORS headers for an allowed origin', async () => {
  const fails = withCors(() => new Response(JSON.stringify({ error: 'Sign in first' }), { status: 401 }), cfg);
  const r = await fails(req('POST', { Origin: 'https://app.example.com' }));
  assert.equal(r.status, 401);
  assert.equal(r.headers.get('Access-Control-Allow-Origin'), 'https://app.example.com');
  assert.deepEqual(await r.json(), { error: 'Sign in first' });
});

test('a handler that throws becomes a JSON 500 that still carries the CORS headers (no leaked message, no browser CORS failure)', async () => {
  const boom = withCors(() => { throw new Error('secret internal detail'); }, cfg);
  const r = await boom(req('POST', { Origin: 'https://app.example.com' }));
  assert.equal(r.status, 500);
  assert.equal(r.headers.get('Access-Control-Allow-Origin'), 'https://app.example.com');
  const text = await r.text();
  assert.ok(!text.includes('secret internal detail'));
  const rejected = withCors(async () => { throw new Error('async detail'); }, cfg);
  assert.equal((await rejected(req('POST'))).status, 500);
});

test('an unconfigured wrapper refuses every browser origin but still serves non-browser callers', async () => {
  const closed = withCors(() => new Response('hi'), originConfig({}));
  assert.equal((await closed(req('POST', { Origin: 'https://app.example.com' }))).status, 403);
  assert.equal((await closed(req('POST', { Origin: 'http://localhost:8081' }))).status, 403);
  assert.equal((await closed(req('POST'))).status, 200);
});
