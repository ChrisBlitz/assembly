// Checks deploy/<env>.env and, if there is one, the local .env, without changing anything.
//   node scripts/deploy/check-env.mjs --env preview|production
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, banner, loadTarget, parseArgs, parseEnvFile } from './lib.mjs';
import { originConfig } from '../../supabase/functions/_shared/origins.ts';

const t = loadTarget(parseArgs(process.argv.slice(2)));
banner(t);
console.log(`ok   deploy/${t.env}.env is complete and consistent`);
const oc = originConfig({ ALLOWED_ORIGINS: t.config.ALLOWED_ORIGINS, ALLOWED_ORIGIN_PATTERNS: t.config.ALLOWED_ORIGIN_PATTERNS, ALLOW_LOCALHOST: t.config.ALLOW_LOCALHOST });
const wanted = t.config.ALLOWED_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean);
console.log(oc.exact.length === wanted.length ? `ok   the function origin list is valid (${oc.exact.join(', ')})` : `FAIL some ALLOWED_ORIGINS entries are invalid and would be ignored: ${wanted.filter((w) => !oc.exact.includes(w.toLowerCase())).join(', ')}`);
if (oc.exact.length !== wanted.length) process.exitCode = 1;
const envFile = path.join(ROOT, '.env');
if (fs.existsSync(envFile)) {
  const local = parseEnvFile(fs.readFileSync(envFile, 'utf8'));
  const here = local.EXPO_PUBLIC_SUPABASE_URL;
  const points = here === t.config.SUPABASE_URL ? t.env : here === t.other?.SUPABASE_URL ? (t.env === 'production' ? 'preview' : 'production') : 'neither environment';
  console.log(`note the local .env points at: ${points}. Use scripts/deploy/build-web.mjs, which ignores .env and builds with ${t.env}'s settings, so a stray .env can never decide where a build points.`);
}
console.log('\nSet these in Vercel (Project → Settings → Environment Variables), for the matching environment only:');
console.log(`  EXPO_PUBLIC_SUPABASE_URL = ${t.config.SUPABASE_URL}`);
console.log(`  EXPO_PUBLIC_SUPABASE_KEY = (the publishable key from deploy/${t.env}.env)`);
console.log(`  Vercel environment: ${t.isProduction ? 'Production only' : 'Preview only (not Production)'}`);
console.log('\nSet these as Supabase function secrets for this project (names only shown here):');
console.log(`  ALLOWED_ORIGINS = ${t.config.ALLOWED_ORIGINS}${t.isProduction ? '' : '\n  ALLOW_LOCALHOST = ' + (t.config.ALLOW_LOCALHOST ?? '(unset)')}\n  GITHUB_TOKEN = (secret: you enter it yourself)\n  EMBED_SWEEP_SECRET = (secret: 24+ random characters; you generate and store it)`);
