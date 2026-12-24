// Stages a checked build for upload to its own Vercel project.
//   preview:     node scripts/deploy/build-web.mjs --env preview && node scripts/deploy/stage-vercel.mjs
//                then:  cd .deploy/vercel-preview/site && vercel deploy --prod --yes --scope <team>
//   production:  node scripts/deploy/build-web.mjs --env production && node scripts/deploy/stage-vercel.mjs --env production
//                then (only with the owner's go-ahead):  cd .deploy/vercel-production/site && vercel deploy --prod --yes --scope <team>
// This script only prepares a folder. It never uploads anything.
// Why a script: `vercel deploy` silently skips every folder named node_modules, and Expo keeps the fonts and icon images in
// assets/node_modules/…, so they never reached the site (the browser then showed a default font). The folder is renamed to
// assets/vendor here and every reference to it is rewritten.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, loadTarget, parseArgs } from './lib.mjs';
import { injectAnalytics, injectSeo, robotsTxt, siteProblem, sitemapXml } from './seo.mjs';

const args = parseArgs(process.argv.slice(2));
const ENV = args.env ?? 'preview';   // preview stays the default so the existing command keeps working
if (!['preview', 'production'].includes(ENV)) { console.error('--env must be preview or production'); process.exit(2); }
const target = loadTarget({ ...args, env: ENV });
const SITE_URL = target.config.SITE_URL;
if (ENV === 'production') {
  const problem = siteProblem(SITE_URL);
  if (problem) { console.error(`PRODUCTION STAGING REFUSED: ${problem}`); process.exit(1); }
}

const src = path.join(ROOT, `dist-${ENV}`), site = path.join(ROOT, `.deploy/vercel-${ENV}/site`);
if (!fs.existsSync(path.join(src, 'index.html'))) { console.error(`No ${ENV} build. Run: node scripts/deploy/build-web.mjs --env ${ENV}`); process.exit(1); }
const keep = fs.existsSync(path.join(site, '.vercel/project.json')) ? fs.readFileSync(path.join(site, '.vercel/project.json')) : null;
fs.rmSync(site, { recursive: true, force: true });
fs.mkdirSync(site, { recursive: true });
fs.cpSync(src, site, { recursive: true });
if (keep) { fs.mkdirSync(path.join(site, '.vercel'), { recursive: true }); fs.writeFileSync(path.join(site, '.vercel/project.json'), keep); }
const nm = path.join(site, 'assets/node_modules');
if (fs.existsSync(nm)) fs.renameSync(nm, path.join(site, 'assets/vendor'));
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === '.vercel' ? [] : walk(path.join(d, e.name))) : [path.join(d, e.name)]));
let rewritten = 0;
for (const f of walk(site)) {
  if (!/\.(js|html|json|css)$/.test(f)) continue;
  const t = fs.readFileSync(f, 'utf8');
  if (t.includes('assets/node_modules/')) { fs.writeFileSync(f, t.replaceAll('assets/node_modules/', 'assets/vendor/')); rewritten++; }
}
// Browsers keep /_expo/static files for a year ("immutable"). The files above were rewritten AFTER Expo chose their names, so an
// earlier visit can hold an older, broken copy under the very same name. Give every script a new name (a hash of what it now
// contains) and point every reference at it, so nothing stale can be reused. Names are stable for identical content.
import crypto from 'node:crypto';
const jsDir = path.join(site, '_expo/static/js/web');
if (fs.existsSync(jsDir)) {
  const renames = new Map();
  for (const f of fs.readdirSync(jsDir)) {
    if (!f.endsWith('.js')) continue;
    const h = crypto.createHash('sha256').update(fs.readFileSync(path.join(jsDir, f))).digest('hex').slice(0, 12);
    const next = f.replace(/-[a-f0-9]{32}\.js$/, `-${h}.js`);
    if (next !== f) { fs.renameSync(path.join(jsDir, f), path.join(jsDir, next)); renames.set(f, next); }
  }
  // chunk names appear inside other scripts, so rewrite references until nothing changes (a chunk's hash covers its own references)
  for (const f of walk(site)) {
    if (!/\.(js|html|json)$/.test(f)) continue;
    let t = fs.readFileSync(f, 'utf8'), changed = false;
    for (const [a, b] of renames) if (t.includes(a)) { t = t.replaceAll(a, b); changed = true; }
    if (changed) fs.writeFileSync(f, t);
  }
  console.log(`ok   renamed ${renames.size} script(s) so no browser can reuse an old cached copy.`);
}
const v = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8')); delete v.buildCommand; delete v.outputDirectory; v.framework = null;
// The preview is redeployed often and files here are rewritten after Expo names them, so a name no longer proves the content:
// browsers must re-check instead of keeping code for a year (production keeps the long cache in vercel.json).
if (ENV === 'preview') for (const h of v.headers ?? []) for (const x of h.headers) if (x.key === 'Cache-Control') x.value = 'public, max-age=0, must-revalidate';
// Preview must never be found through search; production is indexable (its signed-in pages are excluded in robots.txt).
if (ENV === 'preview') (v.headers ??= []).push({ source: '/(.*)', headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }] });
// Search and link-preview metadata, robots.txt and sitemap.xml for THIS environment's address.
const indexable = ENV === 'production';
const indexPath = path.join(site, 'index.html');
const analytics = target.config.ANALYTICS ?? '';
if (analytics && analytics !== 'vercel') { console.error(`ANALYTICS must be empty or "vercel" (got "${analytics}")`); process.exit(1); }
fs.writeFileSync(indexPath, injectAnalytics(injectSeo(fs.readFileSync(indexPath, 'utf8'), { siteUrl: SITE_URL, indexable }), analytics));
console.log(analytics ? `ok   page counter: ${analytics} (cookieless; also switch it on in the Vercel project)` : 'ok   page counter: off (no visitor analytics will be recorded)');
fs.writeFileSync(path.join(site, 'robots.txt'), robotsTxt({ siteUrl: SITE_URL, indexable }));
if (indexable) fs.writeFileSync(path.join(site, 'sitemap.xml'), sitemapXml(SITE_URL)); else fs.rmSync(path.join(site, 'sitemap.xml'), { force: true });
if (indexable && !fs.existsSync(path.join(site, 'og-image.png'))) { console.error('STAGING FAILED: og-image.png is missing, so link previews would have no picture.'); process.exit(1); }
fs.writeFileSync(path.join(site, 'vercel.json'), JSON.stringify(v, null, 1));
// Nothing may still be hidden from the uploader, and nothing may point at production.
const all = walk(site);
const left = all.filter((f) => f.split(path.sep).includes('node_modules'));
const otherEnv = ENV === 'preview' ? 'production' : 'preview';
const other = (() => { try { const m = /^SUPABASE_PROJECT_REF=(\S+)/m.exec(fs.readFileSync(path.join(ROOT, `deploy/${otherEnv}.env`), 'utf8')); return m?.[1]; } catch { return null; } })();
const bad = other ? all.filter((f) => /\.(js|html|json)$/.test(f) && fs.readFileSync(f, 'utf8').includes(other)) : [];
if (left.length || bad.length) { console.error(`STAGING FAILED: ${left.length} file(s) still under node_modules; ${bad.length} file(s) mention the ${otherEnv} project.`); process.exit(1); }
console.log(`ok   staged ${all.length} files in .deploy/vercel-${ENV}/site (${rewritten} file(s) rewritten from assets/node_modules to assets/vendor; fonts: ${all.filter((f) => f.endsWith('.ttf')).length}); no ${otherEnv} reference.`);
