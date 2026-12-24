// Builds the web app for ONE environment, ignoring any local .env, then checks the bundle.
//   node scripts/deploy/build-web.mjs --env preview|production
// Output goes to dist-preview/ or dist-production/ (never to dist/), so an artifact is always labelled with where it points.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, banner, loadTarget, parseArgs } from './lib.mjs';

const t = loadTarget(parseArgs(process.argv.slice(2)));
banner(t);
const out = path.join(ROOT, `dist-${t.env}`);
fs.rmSync(out, { recursive: true, force: true });
const env = { ...process.env, EXPO_PUBLIC_SUPABASE_URL: t.config.SUPABASE_URL, EXPO_PUBLIC_SUPABASE_KEY: t.config.SUPABASE_PUBLISHABLE_KEY, CI: '1' };
delete env.GALLERY;
// expo reads .env too, but variables already in the process environment win over it.
const r = spawnSync('npx', ['expo', 'export', '--platform', 'web', '--output-dir', out], { cwd: ROOT, env, stdio: 'inherit' });
if (r.status !== 0) { console.error('Build failed.'); process.exit(r.status ?? 1); }

// ── Inspect what was built ──
const files = []; const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : files.push(path.join(d, e.name))));
walk(out);
const js = files.filter((f) => f.endsWith('.js') || f.endsWith('.html'));
const blob = js.map((f) => fs.readFileSync(f, 'utf8')).join('\n');
const problems = [];
if (!blob.includes(t.config.SUPABASE_URL)) problems.push(`the bundle does not contain this environment's Supabase URL (${t.config.SUPABASE_URL})`);
if (!blob.includes(t.config.SUPABASE_PUBLISHABLE_KEY)) problems.push('the bundle does not contain this environment\'s publishable key');
if (t.other?.SUPABASE_URL && blob.includes(t.other.SUPABASE_URL)) problems.push('the bundle contains the OTHER environment\'s Supabase URL');
if (t.other?.SUPABASE_PROJECT_REF && blob.includes(t.other.SUPABASE_PROJECT_REF)) problems.push('the bundle mentions the OTHER environment\'s project ref');
const secrets = /(sb_secret_[A-Za-z0-9_-]{8,}|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|gho_[A-Za-z0-9]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY|SUPABASE_SERVICE_ROLE_KEY|service_role_key|EMBED_SWEEP_SECRET|client_secret)/;
const hit = secrets.exec(blob); if (hit) problems.push(`the bundle contains something that looks like a secret: ${hit[1]}`);
for (const m of blob.matchAll(/eyJ[A-Za-z0-9_-]{10,}\.([A-Za-z0-9_-]{10,})\.[A-Za-z0-9_-]{10,}/g)) { try { const role = JSON.parse(Buffer.from(m[1], 'base64url').toString()).role; if (role !== 'anon') problems.push(`the bundle contains a JWT with role "${role}"`); } catch { /* not a JWT */ } }
if (files.some((f) => /\.map$|\/\.env/.test(f))) problems.push('source maps or an .env file were emitted');
if (/u-dana|mockSupabase/.test(blob)) problems.push('demo backend data is in the bundle');
if (problems.length) { console.error('\nBUNDLE CHECK FAILED:\n - ' + problems.join('\n - ')); process.exit(1); }
console.log(`\nok   built ${path.relative(ROOT, out)}: ${files.length} files. It points at ${t.config.SUPABASE_URL}, holds only the publishable key, and has no secrets, source maps or demo data.`);
console.log('Vercel builds from source with its own environment variables (see docs/DEPLOY.md); this build only proves what that build will contain.');
