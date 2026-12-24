// Creates deploy/<env>.env by asking for the PUBLIC values only (project ID, publishable key, site address). No passwords, no secret keys.
//   node scripts/deploy/init-env.mjs --env preview
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { ROOT, ENVS, parseArgs, parseEnvFile, validateConfig } from './lib.mjs';

const args = parseArgs(process.argv.slice(2));
if (!ENVS.includes(args.env)) { console.error('Use: node scripts/deploy/init-env.mjs --env preview   (or production)'); process.exit(2); }
const dir = process.env.ASSEMBLY_DEPLOY_DIR ?? path.join(ROOT, 'deploy');
const file = path.join(dir, `${args.env}.env`);
if (fs.existsSync(file)) { console.error(`${path.relative(ROOT, file)} already exists. Delete it first if you want to start again.`); process.exit(2); }
const other = fs.existsSync(path.join(dir, `${args.env === 'preview' ? 'production' : 'preview'}.env`)) ? parseEnvFile(fs.readFileSync(path.join(dir, `${args.env === 'preview' ? 'production' : 'preview'}.env`), 'utf8')) : undefined;

const rl = readline.createInterface({ input: process.stdin });
const lines = rl[Symbol.asyncIterator]();
const question = async (q) => { process.stdout.write(q); const { value, done } = await lines.next(); if (done) { console.error('\nNo answer received.'); process.exit(2); } if (!process.stdin.isTTY) process.stdout.write(value + '\n'); return value; };
console.log(`\nSetting up the ${args.env.toUpperCase()} environment. Only public values are needed: nothing here is a password.\n`);
const ask = async (q, ok, hint) => { for (;;) { const v = (await question(q)).trim(); const bad = ok(v); if (!bad) return v; console.log(`  ✗ ${bad}${hint ? `\n    ${hint}` : ''}`); } };
const ref = await ask('1. Project ID (20 letters/numbers, e.g. from Project Settings → General → "Reference ID"): ', (v) => (/^[a-z0-9]{20}$/.test(v) ? '' : 'That should be exactly 20 lowercase letters and numbers.'));
const key = await ask('2. Publishable key (Project Settings → API Keys → "Publishable key", starts with sb_publishable_): ', (v) => (v.startsWith('sb_publishable_') ? '' : 'It must start with sb_publishable_. Never paste a "secret" key.'), 'If you only see an "anon" key, paste that instead and type it exactly.');
const site = (await question(`3. Website address for this environment [press Enter to use a placeholder, you can change it later]: `)).trim() || (args.env === 'preview' ? 'https://assembly-preview.example.vercel.app' : 'https://app.example.com');
rl.close();

const c = { SUPABASE_PROJECT_REF: ref, SUPABASE_URL: `https://${ref}.supabase.co`, SUPABASE_PUBLISHABLE_KEY: key, SITE_URL: site, ALLOWED_ORIGINS: site, ...(args.env === 'preview' ? { ALLOW_LOCALHOST: 'true' } : {}), ...(/\.vercel\.app$/.test(new URL(site).hostname) && args.env === 'production' ? { ALLOW_VERCEL_APP_SITE: 'true' } : {}) };
const problems = validateConfig(args.env, c, other);
if (problems.length) { console.error('\nThat set of values has problems:\n - ' + problems.join('\n - ')); process.exit(1); }
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(file, `# ${args.env} settings (public values only). Created ${new Date().toISOString().slice(0, 10)} by init-env.mjs.\n` + Object.entries(c).map(([k, v]) => `${k}=${v}`).join('\n') + '\n', { mode: 0o600 });
console.log(`\n✓ Wrote ${path.relative(ROOT, file)} (private, not saved to Git).\nNext: node scripts/deploy/check-env.mjs --env ${args.env}`);
