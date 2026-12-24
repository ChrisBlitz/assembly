import { test } from 'node:test';
import assert from 'node:assert/strict';
// @ts-ignore plain .mjs deploy script
import { domainProblem, judgeDomain } from '../../scripts/deploy/domainCheck.mjs';

const ok = { ok: true, status: 200 };
const good = { a: ['76.76.21.21'], www: { cname: ['x.vercel-dns-017.com'], a: [] }, txt: ['v=spf1 include:amazonses.com ~all'], spfHost: [], dkim: ['p=MIGf'], dmarc: ['v=DMARC1; p=none; rua=mailto:a@b.co'], mx: [{ exchange: 'mx.example.net' }], https: { apex: ok, www: { ok: true, status: 308, location: 'https://assembly.dev/' } } };
const status = (r: any, area: string) => r.rows.filter((x: any) => x.area === area).map((x: any) => x.status);

test('only a bare, real domain is accepted', () => {
  assert.equal(domainProblem('assembly.dev'), null);
  for (const bad of ['https://assembly.dev', 'assembly.dev/app', 'assembly', 'example.com', '-x.dev', '', undefined]) assert.ok(domainProblem(bad as any), String(bad));
});

test('a fully set up domain has nothing to fix', () => {
  const r = judgeDomain('assembly.dev', good);
  assert.equal(r.failed, 0); assert.equal(r.warned, 0);
});

test('a brand-new domain: the website is a FAIL, the rest are "not yet"', () => {
  const r = judgeDomain('assembly.dev', { a: [], www: { cname: [], a: [] }, txt: [], spfHost: [], dkim: [], dmarc: [], mx: [], https: { apex: { ok: false, error: 'ENOTFOUND' }, www: { ok: false, error: 'ENOTFOUND' } } });
  assert.ok(r.failed >= 2); assert.deepEqual(status(r, 'email'), ['warn', 'warn', 'warn']); assert.deepEqual(status(r, 'inbox'), ['warn']);
});

test('two SPF records at the root is a failure (providers reject it)', () => {
  const r = judgeDomain('assembly.dev', { ...good, txt: ['v=spf1 include:a.com ~all', 'v=spf1 include:b.com ~all'] });
  assert.ok(r.rows.some((x: any) => x.status === 'FAIL' && /SPF/.test(x.text)));
});

test('serving the app on both the apex and www is flagged, so sign-in links stay on one address', () => {
  const r = judgeDomain('assembly.dev', { ...good, https: { apex: ok, www: ok } });
  assert.ok(r.rows.some((x: any) => x.status === 'warn' && /Choose one/.test(x.text)));
});

test('a redirect loop between apex and www is flagged', () => {
  const r = judgeDomain('assembly.dev', { ...good, https: { apex: { ok: true, status: 308, location: 'https://www.assembly.dev/' }, www: { ok: true, status: 308, location: 'https://assembly.dev/' } } });
  assert.ok(r.rows.some((x: any) => /loop/.test(x.text)));
});
