// Serves a built web app (dist/) with the exact Content-Security-Policy from vercel.json and opens pages in Chromium,
// reporting every violation. Run it after any change to the policy or to what the app loads.
//
//   GALLERY=1 npx expo export --platform web --output-dir /tmp/dist-csp     # build with the offline demo backend (no network needed)
//   node scripts/csp-check.mjs /tmp/dist-csp "/ /discover /profile /workspace/p-budget"
//
// What this proves, and what it cannot:
//   PROVEN HERE  (1) the app's own pages load and run under the exact policy from vercel.json (scripts, styles, fonts, images, no eval);
//                (2) the policy's allow/deny decisions: Supabase and GitHub hosts are allowed, other hosts are blocked, for fetch,
//                    WebSocket and images (probes below; requests never leave the machine, they are answered by the test itself).
//   NOT PROVEN   Real Supabase traffic (sign-in, REST, Realtime WebSocket, Storage uploads, Edge Functions) and GitHub OAuth: the demo
//                backend replaces Supabase here. Test those on a Vercel preview with the browser console open (docs/WEB.md checklist).
//
// Needs `playwright-core` and a Chromium (set CHROME=/path/to/chromium if it isn't at Playwright's default cache path).
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(process.argv[2] ?? 'dist');
const pages = (process.argv[3] ?? '/').split(/\s+/).filter(Boolean);
const vercel = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'vercel.json'), 'utf8'));
const csp = vercel.headers.flatMap((h) => h.headers).find((h) => h.key === 'Content-Security-Policy')?.value;
if (!csp) { console.error('No Content-Security-Policy in vercel.json'); process.exit(2); }

let chromium;
try { ({ chromium } = await import('playwright-core')); } catch { console.error('Install playwright-core first: npm i --no-save playwright-core'); process.exit(2); }

const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.ttf': 'font/ttf', '.png': 'image/png', '.ico': 'image/x-icon', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent((req.url ?? '/').split('?')[0]);
  let file = path.join(root, url);
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(root, 'index.html'); // the SPA fallback, like vercel.json
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'Content-Security-Policy': csp.replace('upgrade-insecure-requests', '').replace(/;\s*;/, ';') });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch({ executablePath: process.env.CHROME ?? `${process.env.HOME}/Library/Caches/ms-playwright/chromium-1140/chrome-mac/Chromium.app/Contents/MacOS/Chromium` });
let problems = 0;

// ── Policy probes: fixed expectations about what the policy allows and blocks ──
{
  const page = await browser.newPage();
  await page.route('**/*', (route) => (route.request().url().startsWith(base) ? route.continue() : route.fulfill({ status: 200, contentType: 'image/gif', body: '' })));
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  const results = await page.evaluate(async () => {
    const out = {};
    const violations = [];
    document.addEventListener('securitypolicyviolation', (e) => violations.push(e.blockedURI));
    const tryFetch = async (url) => { const before = violations.length; try { await fetch(url, { mode: 'no-cors' }); } catch { /* network errors are fine; only CSP matters */ } await new Promise((r) => setTimeout(r, 50)); return violations.length === before; };
    const tryImg = (url) => new Promise((resolve) => { const before = violations.length; const i = new Image(); i.onload = i.onerror = () => setTimeout(() => resolve(violations.length === before), 50); i.src = url; });
    const tryWs = (url) => new Promise((resolve) => { const before = violations.length; let w; try { w = new WebSocket(url); } catch { return resolve(false); } w.onerror = w.onclose = () => setTimeout(() => resolve(violations.length === before), 50); });
    out.fetchSupabase = await tryFetch('https://probe-nonexistent.supabase.co/rest/v1/x');
    out.fetchGithubApi = await tryFetch('https://api.github.com/users/octocat');
    out.fetchBlob = await tryFetch(URL.createObjectURL(new Blob(['x'])));
    out.fetchData = await tryFetch('data:text/plain;base64,eA==');
    out.fetchEvil = await tryFetch('https://evil.example.com/steal');
    out.fetchGithubWeb = await tryFetch('https://github.com/login');
    out.wsSupabase = await tryWs('wss://probe-nonexistent.supabase.co/realtime/v1/websocket');
    out.wsEvil = await tryWs('wss://evil.example.com/socket');
    out.imgSupabase = await tryImg('https://probe-nonexistent.supabase.co/storage/v1/object/public/avatars/a.jpg');
    out.imgEvil = await tryImg('https://evil.example.com/pixel.gif');
    out.imgBlob = await tryImg(URL.createObjectURL(new Blob(['x'], { type: 'image/gif' })));
    out.imgData = await tryImg('data:image/gif;base64,R0lGODlhAQABAAAAACw=');
    return out;
  });
  const expect = { fetchSupabase: true, fetchGithubApi: true, fetchBlob: true, fetchData: true, fetchEvil: false, fetchGithubWeb: false, wsSupabase: true, wsEvil: false, imgSupabase: true, imgEvil: false, imgBlob: true, imgData: true };
  for (const [k, want] of Object.entries(expect)) {
    const ok = results[k] === want;
    console.log(`${ok ? 'ok  ' : 'FAIL'} probe ${k.padEnd(15)} ${want ? 'allowed' : 'blocked'}${ok ? '' : ` (got ${results[k] ? 'allowed' : 'blocked'})`}`);
    if (!ok) problems++;
  }
  await page.close();
}

for (const p of pages) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const seen = [];
  await page.addInitScript(() => { window.__csp = []; document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(`${e.violatedDirective} blocked ${e.blockedURI || 'inline'}`)); });
  page.on('console', (m) => { if (/content security policy/i.test(m.text())) seen.push(m.text().slice(0, 200)); });
  page.on('pageerror', (e) => seen.push(`page error: ${e.message.slice(0, 160)}`));
  await page.goto(base + p + (p.includes('?') ? '&' : '?') + 'as=priya', { waitUntil: 'networkidle' });
  await page.waitForTimeout(2500);
  const v = [...seen, ...(await page.evaluate(() => window.__csp))];
  const rendered = await page.evaluate(() => (document.getElementById('root')?.innerText ?? '').trim().length);
  console.log(`${v.length || !rendered ? 'FAIL' : 'ok  '} ${p}  (rendered ${rendered} chars${v.length ? `, ${v.length} violations` : ''})`);
  v.forEach((x) => console.log('      ' + x));
  if (v.length || !rendered) problems++;
  await page.close();
}
await browser.close(); server.close();
console.log(problems ? `\n${problems} page(s) with problems` : '\nNo CSP violations.');
process.exit(problems ? 1 : 0);
