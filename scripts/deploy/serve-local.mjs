// Serves a built web app locally with Vercel's headers, caching and single-page-app fallback from vercel.json, so you can rehearse
// the smoke test (or look at the site) before any deployment.
//   node scripts/deploy/serve-local.mjs dist-preview 8080
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { ROOT } from './lib.mjs';

const dir = path.resolve(process.argv[2] ?? 'dist');
const port = Number(process.argv[3] ?? 8080);
const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
const TYPES = { '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.html': 'text/html; charset=utf-8', '.json': 'application/json', '.ttf': 'font/ttf', '.png': 'image/png', '.ico': 'image/x-icon', '.svg': 'image/svg+xml' };
const headersFor = (url) => {
  const out = {};
  for (const h of cfg.headers) {
    const re = new RegExp('^' + h.source.replace(/\(\.\*\)/g, '.*').replace(/\//g, '\\/') + '$');
    if (re.test(url)) for (const x of h.headers) out[x.key] = x.value;
  }
  return out;
};
http.createServer((req, res) => {
  const url = decodeURIComponent((req.url ?? '/').split('?')[0]);
  let file = path.join(dir, url);
  if (!file.startsWith(dir) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(dir, 'index.html');
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream', ...headersFor(url) });
  fs.createReadStream(file).pipe(res);
}).listen(port, '127.0.0.1', () => console.log(`serving ${dir} at http://127.0.0.1:${port} with the headers from vercel.json`));
