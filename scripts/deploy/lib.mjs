// Shared safety rules for every deployment script. The point of this file: a command must never touch production when you meant
// preview, and nothing that changes anything runs without an explicit flag.
//
//  * Every script needs `--env preview` or `--env production`. There is no default.
//  * Settings come from deploy/<env>.env (git-ignored; copy deploy/<env>.env.example). They hold NO secrets, only the public URL and key.
//  * Anything that changes something is a dry run unless you add `--apply`.
//  * Anything that changes something on production also needs `--confirm-production <the production project ref>`.
//  * A database URL (DATABASE_URL, a secret you pass at run time) must name THIS environment's project, and must not name the other one.
//  * Preview and production settings may not share a project ref, a Supabase URL, or a site URL.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const ENVS = ['preview', 'production'];

export function parseArgs(argv) {
  const out = { _: [] };
  const flags = { '--env': 'env', '--confirm-production': 'confirmProduction', '--url': 'url', '--only': 'only', '--from': 'from', '--file': 'file' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (flags[a]) out[flags[a]] = argv[++i];
    else if (a === '--apply') out.apply = true;
    else if (a === '--cleanup') out.cleanup = true;
    else if (a === '--full') out.full = true;
    else if (a === '--files') out.files = true;
    else if (a === '--with-files') out.withFiles = true;
    else if (a === '--compare') out.compare = true;
    else if (a === '--fresh') out.fresh = true;
    else if (a === '--with-seed') out.withSeed = true;
    else if (a === '--json') out.json = true;
    else out._.push(a);
  }
  return out;
}

export function parseEnvFile(text) {
  const out = {};
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m && !line.trim().startsWith('#')) out[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return out;
}

const REF = /^[a-z0-9]{20}$/;
// Rehearsals only: ASSEMBLY_DEPLOY_ALLOW_LOOPBACK=1 lets a preview point at http://127.0.0.1 (see scripts/deploy/serve-local.mjs).
const loopbackOk = (u) => process.env.ASSEMBLY_DEPLOY_ALLOW_LOOPBACK === '1' && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(u ?? '');
const origin = (u) => { try { const x = new URL(u); return x.origin; } catch { return null; } };
const isJwtRole = (k) => { try { return JSON.parse(Buffer.from(k.split('.')[1], 'base64url').toString()).role; } catch { return null; } };

/** Returns a list of problems (empty = fine). `other` is the other environment's settings, when they exist. */
export function validateConfig(env, c, other) {
  const e = [];
  if (c.SUPABASE_POOLER_HOST && poolerHostProblem(c.SUPABASE_POOLER_HOST)) e.push('SUPABASE_POOLER_HOST: ' + poolerHostProblem(c.SUPABASE_POOLER_HOST));
  const need = ['SUPABASE_PROJECT_REF', 'SUPABASE_URL', 'SUPABASE_PUBLISHABLE_KEY', 'SITE_URL', 'ALLOWED_ORIGINS'];
  for (const k of need) if (!c[k]) e.push(`${k} is missing`);
  if (e.length) return e;
  if (!REF.test(c.SUPABASE_PROJECT_REF)) e.push('SUPABASE_PROJECT_REF must be the 20-character project reference (Dashboard → Project Settings → General)');
  const su = origin(c.SUPABASE_URL);
  if (!su || !(su.startsWith('https://') || loopbackOk(su))) e.push('SUPABASE_URL must be an https URL');
  else if (!c.SUPABASE_CUSTOM_DOMAIN && !loopbackOk(su) && new URL(su).hostname !== `${c.SUPABASE_PROJECT_REF}.supabase.co`) e.push(`SUPABASE_URL must be https://${c.SUPABASE_PROJECT_REF}.supabase.co (or set SUPABASE_CUSTOM_DOMAIN=true if you use a custom domain)`);
  const key = c.SUPABASE_PUBLISHABLE_KEY;
  if (/sb_secret_|service_role/i.test(key) || isJwtRole(key) === 'service_role') e.push('SUPABASE_PUBLISHABLE_KEY is a SECRET key. Use the publishable (anon) key only. Never put a secret key in these files or in the web build');
  else if (!key.startsWith('sb_publishable_') && isJwtRole(key) !== 'anon') e.push('SUPABASE_PUBLISHABLE_KEY must be the publishable key (sb_publishable_…) or the legacy anon key');
  const site = origin(c.SITE_URL);
  if (!site || !(site.startsWith('https://') || loopbackOk(site))) e.push('SITE_URL must be the https address of the web app');
  const origins = c.ALLOWED_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean);
  for (const o of origins) if (!/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(o) && !loopbackOk(o)) e.push(`ALLOWED_ORIGINS entry "${o}" must be a plain https origin (no path, no wildcard)`);
  if (site && !origins.map((o) => o.toLowerCase()).includes(site.toLowerCase())) e.push('ALLOWED_ORIGINS must include SITE_URL\'s origin, or the web app cannot call the functions');
  if (env === 'production') {
    if (c.ALLOW_LOCALHOST === 'true') e.push('ALLOW_LOCALHOST must not be true on production');
    if (c.ALLOWED_ORIGIN_PATTERNS) e.push('ALLOWED_ORIGIN_PATTERNS must be empty on production (anyone can create a Vercel project that matches a pattern)');
    if (origins.some((o) => /localhost|127\.0\.0\.1/.test(o))) e.push('ALLOWED_ORIGINS must not contain localhost on production');
    if (/\.vercel\.app$/i.test(site ?? '') && c.ALLOW_VERCEL_APP_SITE !== 'true') e.push('SITE_URL on production is a vercel.app address. That is acceptable for a first beta, but say so on purpose: set ALLOW_VERCEL_APP_SITE=true. For launch, use your own domain');
  }
  if (other) {
    if (other.SUPABASE_PROJECT_REF && other.SUPABASE_PROJECT_REF === c.SUPABASE_PROJECT_REF) e.push('preview and production use the SAME Supabase project ref. Use a separate project for previews');
    if (other.SUPABASE_URL && other.SUPABASE_URL === c.SUPABASE_URL) e.push('preview and production use the same SUPABASE_URL');
    if (other.SITE_URL && other.SITE_URL === c.SITE_URL) e.push('preview and production use the same SITE_URL');
  }
  return e;
}

/** Why a mutating command may not proceed, or null. */
export function mutationBlock(env, config, args) {
  if (!args.apply) return 'dry run (add --apply to change anything)';
  if (env === 'production' && args.confirmProduction !== config.SUPABASE_PROJECT_REF) return `production needs --confirm-production ${config.SUPABASE_PROJECT_REF}`;
  return null;
}

/**
 * How every script hands a database address to psql / pg_dump: as the explicit --dbname option, never as a loose first argument, so an
 * address can never be mistaken for an option value (or the reverse). The address is the only place a password lives; it is never printed.
 */
export function psqlArgs(url, rest = []) {
  // The password is NOT put on the command line (other programs on this computer can read command lines); it travels in PGPASSWORD (see pgEnv).
  try { const u = new URL(url); u.password = ''; return [`--dbname=${u.toString()}`, ...rest]; } catch { return [`--dbname=${url}`, ...rest]; }
}
/** The environment for a child process that talks to this database: carries the password, and optionally forces a read-only session. */
export function pgEnv(url, { readOnly = false, extra = {} } = {}) {
  const env = { ...process.env, ...extra };
  try { const u = new URL(url); if (u.password) env.PGPASSWORD = decodeURIComponent(u.password); } catch { /* not a URL: nothing to carry */ }
  // Read-only is NOT sent as a connection option: the Supabase pooler ignores those. db.mjs query() sets it inside the session instead.
  void readOnly;
  return env;
}

/** The session-pooler address for a project, built from public values plus the password (which is URL-encoded so any character is safe). */
export const buildDatabaseUrl = ({ ref, host, password }) => `postgresql://postgres.${ref}:${encodeURIComponent(password)}@${host}:5432/postgres`;

/** What is wrong with something typed at the password prompt, in plain words, or null. Never echoes the input. */
export function passwordProblem(pw) {
  if (!pw || !pw.trim()) return 'Nothing was entered.';
  if (/postgres(?:ql)?:\/\//i.test(pw) || /@.*supabase\.com/i.test(pw)) return 'That looks like the whole connection string. The prompt wants only the database PASSWORD.';
  if (/\s/.test(pw)) return 'A password has no spaces. Paste only the password.';
  if (pw.length > 200) return 'That is far too long for a password.';
  return null;
}
/**
 * The re-ask loop for the password prompt, with the asking itself passed in (so it can be tested without a terminal).
 * `ask(question)` returns the typed text, or null when there is no terminal to ask on.
 */
export function collectPassword(ask, say = () => {}, tries = 3) {
  for (let i = 0; i < tries; i++) {
    const pw = ask(i === 0 ? 'Database password (hidden, then Enter): ' : 'Try again, the PASSWORD only (hidden, then Enter): ');
    if (pw === null) return { error: 'No terminal to ask for the password. Run this in a normal Terminal window, or set DATABASE_URL for this run instead.' };
    const bad = passwordProblem(pw);
    if (!bad) return { password: pw };
    say(`  ✗ ${bad}`);
  }
  return { error: 'Three tries. Nothing was run.' };
}
const POOLER = /^aws-\d+-[a-z0-9-]+\.pooler\.supabase\.com$/;
export const poolerHostProblem = (h) => (POOLER.test(h ?? '') ? null : 'The pooler host should look like aws-0-us-east-2.pooler.supabase.com');

/** Is this a well-formed PostgreSQL address? Returns a plain-words problem (never including the address or password), or null. */
export function databaseUrlShapeProblem(url) {
  if (typeof url !== 'string' || !url.trim()) return 'DATABASE_URL is empty';
  if ((url.match(/postgres(?:ql)?:\/\//gi) ?? []).length > 1) return 'DATABASE_URL has an address inside an address. At the password prompt you pasted the WHOLE connection string; paste only the password (the 32 letters and numbers), then press Enter';
  let u;
  try { u = new URL(url); } catch { return 'DATABASE_URL is not a valid address. It should look like postgresql://postgres.<project id>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres'; }
  if (!['postgresql:', 'postgres:'].includes(u.protocol)) return 'DATABASE_URL must start with postgresql://';
  if (!u.hostname) return 'DATABASE_URL has no server name';
  if (u.port && !/^\d{1,5}$/.test(u.port)) return 'DATABASE_URL has a port that is not a number';
  if (/^db\.[a-z0-9]+\.supabase\.co$/.test(u.hostname)) return 'DATABASE_URL is the DIRECT connection (db.<id>.supabase.co). On the Free plan that only works over IPv6 and usually fails. Use the SESSION POOLER address (aws-0-<region>.pooler.supabase.com)';
  if (/\.pooler\.supabase\.com$/.test(u.hostname)) {
    if (!/^postgres\.[a-z0-9]{20}$/.test(decodeURIComponent(u.username))) return 'On the pooler the username must be postgres.<your 20-character project id>, not just "postgres"';
    if (!u.password) return 'DATABASE_URL has no password in it';
    if (u.port && u.port !== '5432') return 'Use port 5432 (the session pooler), not 6543 (the transaction pooler)';
  }
  return null;
}

/** A database URL is only usable if it is well formed, names this environment's project, and not the other's. */
export function databaseUrlProblem(url, config, other) {
  if (!url) return 'DATABASE_URL is not set. Build it in this terminal window (see docs/DEPLOY.md): the "Session pooler" address from Dashboard → Connect, with your database password. Never save it in a file';
  const shape = databaseUrlShapeProblem(url);
  if (shape) return shape;
  if (!url.includes(config.SUPABASE_PROJECT_REF)) return `DATABASE_URL does not name this environment's project (${config.SUPABASE_PROJECT_REF})`;
  if (other?.SUPABASE_PROJECT_REF && url.includes(other.SUPABASE_PROJECT_REF)) return 'DATABASE_URL names the OTHER environment\'s project';
  return null;
}

/** The deployed address you are allowed to point a script at. */
export function urlProblem(url, env, config, other) {
  const o = origin(url);
  if (!o) return '--url must be a full https address';
  if (env === 'production' && o !== origin(config.SITE_URL)) return `on production --url must be ${origin(config.SITE_URL)}`;
  if (env === 'preview') {
    if (other?.SITE_URL && o === origin(other.SITE_URL)) return '--url is the PRODUCTION address but you chose --env preview';
    if (!/^https:\/\//.test(o) && !loopbackOk(o)) return '--url must be https';
  }
  return null;
}

function readConfig(env) {
  const file = path.join(process.env.ASSEMBLY_DEPLOY_DIR ?? path.join(ROOT, 'deploy'), `${env}.env`);
  if (!fs.existsSync(file)) return null;
  return parseEnvFile(fs.readFileSync(file, 'utf8'));
}

export function loadTarget(args, { mutating = false } = {}) {
  if (!ENVS.includes(args.env)) { console.error(`Choose the environment explicitly: --env preview  or  --env production  (there is no default).`); process.exit(2); }
  const config = readConfig(args.env);
  if (!config) { console.error(`deploy/${args.env}.env not found. Copy deploy/${args.env}.env.example to deploy/${args.env}.env and fill it in (public values only).`); process.exit(2); }
  const other = readConfig(args.env === 'production' ? 'preview' : 'production');
  const problems = validateConfig(args.env, config, other);
  if (problems.length) { console.error(`deploy/${args.env}.env has problems:\n - ${problems.join('\n - ')}`); process.exit(2); }
  if (mutating) {
    const block = mutationBlock(args.env, config, args);
    if (block) { console.log(`TARGET ${args.env.toUpperCase()} (${config.SUPABASE_PROJECT_REF}): ${block}`); }
  }
  return { env: args.env, config, other, ref: config.SUPABASE_PROJECT_REF, isProduction: args.env === 'production', canMutate: mutating ? mutationBlock(args.env, config, args) === null : false, args };
}

export const banner = (t) => console.log(`\n══════ TARGET: ${t.env.toUpperCase()}  project ${t.ref}  site ${t.config.SITE_URL}  ${t.canMutate ? '(WILL CHANGE THINGS)' : '(read-only / dry run)'} ══════\n`);
