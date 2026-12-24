// Deploys the three Edge Functions (dry run unless --apply), after checking the required secrets exist.
//   node scripts/deploy/functions.mjs --env preview|production [--apply [--confirm-production <ref>]]
// Needs the Supabase CLI logged in (`supabase login`). Secrets are never read or printed: only their NAMES are checked.
// `embed` is deployed with verify_jwt = false (see supabase/config.toml): it authenticates every caller itself
// (a signed-in user, or the sweep secret), so it does not depend on which API-key format the project uses.
import { spawnSync } from 'node:child_process';
import { ROOT, banner, loadTarget, parseArgs } from './lib.mjs';

const args = parseArgs(process.argv.slice(2));
const t = loadTarget(args, { mutating: true });
banner(t);
const sb = (a) => spawnSync('supabase', a, { cwd: ROOT, encoding: 'utf8' });
if (sb(['--version']).status !== 0) { console.error('The Supabase CLI was not found. Install it (brew install supabase/tap/supabase, or npm i -g supabase) and run `supabase login`.'); process.exit(2); }
const REQUIRED = ['ALLOWED_ORIGINS', 'EMBED_SWEEP_SECRET', ...(t.isProduction ? [] : [])];
const RECOMMENDED = ['GITHUB_TOKEN'];
const list = sb(['secrets', 'list', '--project-ref', t.ref]);
if (list.status !== 0) { console.error(`Could not list secrets for ${t.ref}: ${(list.stderr || '').trim().slice(0, 200)}\nRun \`supabase login\` and make sure you have access to this project.`); process.exit(2); }
// Newer CLIs print JSON ({"secrets":[{"name":…}]}), older ones a table. Only the NAMES are used; values are never read.
const secretNames = (out) => { try { const j = JSON.parse(out); const a = Array.isArray(j) ? j : j.secrets; if (Array.isArray(a)) return a.map((x) => String(x.name)); } catch { /* a table */ } return [...out.matchAll(/^\s*\|?\s*([A-Z0-9_]+)\s*\|/gm)].map((m) => m[1]); };
const have = new Set(secretNames(list.stdout));
let missing = false;
for (const s of REQUIRED) { console.log(`${have.has(s) ? 'ok  ' : 'MISSING'} secret ${s}`); missing ||= !have.has(s); }
for (const s of RECOMMENDED) console.log(`${have.has(s) ? 'ok  ' : 'warn'} secret ${s}${have.has(s) ? '' : '  (without it GitHub allows only 60 calls an hour)'}`);
if (t.isProduction && have.has('ALLOW_LOCALHOST')) console.log('warn secret ALLOW_LOCALHOST is set on production. Remove it: supabase secrets unset ALLOW_LOCALHOST --project-ref ' + t.ref);
if (t.isProduction && have.has('ALLOWED_ORIGIN_PATTERNS')) console.log('warn secret ALLOWED_ORIGIN_PATTERNS is set on production. Remove it.');
if (missing) { console.error('\nSet the missing secrets first (supabase secrets set NAME=value --project-ref ' + t.ref + '). Their values are yours to enter; this script never asks for them.'); process.exit(1); }
if (!t.canMutate) { console.log('\nDry run only. Would deploy: embed, github-verify, github-activity.'); process.exit(0); }
// Newer CLIs refuse to deploy without a terminal to confirm on. Here the explicit --env/--apply (and, for production, --confirm-production) IS the
// confirmation, and --project-ref names the target, so --yes is passed when this CLI has it (older ones do not know the flag).
const yes = /--yes\b/.test(sb(['functions', 'deploy', '--help']).stdout ?? '') ? ['--yes'] : [];
for (const fn of ['embed', 'github-verify', 'github-activity']) {
  console.log(`\ndeploying ${fn} …`);
  const r = spawnSync('supabase', ['functions', 'deploy', fn, '--project-ref', t.ref, ...yes], { cwd: ROOT, stdio: 'inherit' });
  if (r.status !== 0) { console.error(`Deploy of ${fn} failed. Nothing after it was deployed.`); process.exit(1); }
}
console.log('\nDeployed. Run scripts/deploy/health.mjs next.');
