import { test } from 'node:test';
import assert from 'node:assert/strict';
// @ts-ignore plain .mjs build script
import { analyticsTag, injectAnalytics, headTags, injectSeo, noscriptHtml, robotsTxt, siteProblem, sitemapXml, PUBLIC_PATHS } from '../../scripts/deploy/seo.mjs';

const HTML = '<!doctype html><html lang="en"><head><title>Assembly</title><meta name="description" content="old"></head><body><noscript> You need to enable JavaScript to run this app. </noscript><div id="root"></div></body></html>';

test('the real domain is required: placeholders, http, localhost and paths are refused', () => {
  assert.equal(siteProblem('https://assembly.dev'), null);
  for (const bad of ['https://app.example.com', 'https://www.example.org', 'http://assembly.dev', 'https://localhost:8081', 'https://your-domain.com', 'https://assembly.dev/app', 'not a url']) assert.ok(siteProblem(bad), bad);
});

test('link previews: title, description, canonical, Open Graph and X card point at the site', () => {
  const out = injectSeo(HTML, { siteUrl: 'https://assembly.dev', indexable: true });
  assert.match(out, /<title>Assembly: build real projects with real teams<\/title>/);
  assert.equal((out.match(/<meta name="description"/g) ?? []).length, 1);
  for (const needle of ['rel="canonical" href="https://assembly.dev/"', 'property="og:image" content="https://assembly.dev/og-image.png"', 'name="twitter:card" content="summary_large_image"', 'property="og:url" content="https://assembly.dev/"', 'content="index, follow"']) assert.ok(out.includes(needle), needle);
});

test('preview is kept out of search, and running the injection twice changes nothing', () => {
  const once = injectSeo(HTML, { siteUrl: 'https://preview.assembly.dev', indexable: false });
  assert.ok(once.includes('noindex, nofollow'));
  assert.equal(injectSeo(once, { siteUrl: 'https://preview.assembly.dev', indexable: false }), once);
});

test('people without JavaScript, and crawlers, are told what Assembly is', () => {
  const t = noscriptHtml();
  for (const w of ['Discover projects', 'Showcase your contributions', 'Privacy Policy']) assert.ok(t.includes(w), w);
  assert.ok(!injectSeo(HTML, { siteUrl: 'https://assembly.dev', indexable: true }).includes('You need to enable JavaScript'));
});

test('the sitemap lists only pages a signed-out visitor can open; robots keeps the app out and names the sitemap', () => {
  const xml = sitemapXml('https://assembly.dev');
  for (const p of PUBLIC_PATHS) assert.ok(xml.includes(`https://assembly.dev${p}`));
  assert.ok(!xml.includes('/workspace'));
  const r = robotsTxt({ siteUrl: 'https://assembly.dev', indexable: true });
  assert.ok(r.includes('Sitemap: https://assembly.dev/sitemap.xml') && r.includes('Disallow: /workspace/'));
  assert.equal(robotsTxt({ siteUrl: 'https://x.dev', indexable: false }), 'User-agent: *\nDisallow: /\n');
});

test('visitor analytics is off unless asked for, and cookieless, same-origin and added once when on', () => {
  assert.equal(analyticsTag(''), ''); assert.equal(analyticsTag(undefined), ''); assert.equal(analyticsTag('google'), '');
  assert.equal(injectAnalytics(HTML, ''), HTML);
  const on = injectAnalytics(HTML, 'vercel');
  assert.ok(on.includes('src="/_vercel/insights/script.js"'));
  assert.ok(!/https?:\/\//.test(analyticsTag('vercel')), 'the script must come from the site itself (the Content-Security-Policy allows only the site)');
  assert.equal(injectAnalytics(on, 'vercel'), on);
});
