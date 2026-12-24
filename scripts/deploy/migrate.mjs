// Plans and (with --apply) applies migrations 038–049, one file at a time, in order, verifying after each.
//   node scripts/deploy/migrate.mjs --env preview|production                     # prints the plan only
//   DATABASE_URL='…' node scripts/deploy/migrate.mjs --env preview --apply        # applies (needs a clean preflight from the last 2 hours)
//   … --env production --apply --confirm-production <project ref>                 # production: also needs your explicit confirmation
//   … --full                                                                       # a BRAND-NEW preview project: all migrations 001–049 (not 003, the demo seed, unless --with-seed)
//   … --from 046                                                                   # resume: that file and every later one
//   … --only 046                                                                   # just that one file
// Never resets, drops or deletes anything: the migrations are additive and safe to re-run (tested), 039 is run on its own because it
// adds an enum value. If a file fails the script stops; fix the cause and run it again (resume with --from <that number>).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, banner, loadTarget, parseArgs } from './lib.mjs';
import { dbUrl, query, runFile } from './db.mjs';

const args = parseArgs(process.argv.slice(2));
const t = loadTarget(args, { mutating: true });
banner(t);
const dir = path.join(ROOT, 'supabase/migrations');
if (args.full && t.isProduction) { console.error('--full builds an empty project from scratch. It is only for a new PREVIEW project, never production.'); process.exit(2); }
let files = fs.readdirSync(dir).filter((f) => (args.full ? /^\d{3}_.*\.sql$/.test(f) && (args.withSeed || !f.startsWith('003')) : /^0(3[89]|4\d)/.test(f))).sort();
if (args.only) files = files.filter((f) => f.startsWith(args.only));
if (args.from) files = files.filter((f) => f.slice(0, 3) >= args.from);
const NOTES = { '049': 'scoring version, internal/test account kinds, and a private experiment group; additive, historical rows keep empty values', '039': 'adds an enum value: must run ALONE and finish before 040 (this script runs every file separately)', '040': 'needs pg_cron to schedule; otherwise it prints what to run later', '042': 'needs the vector extension (created by the file)', '043': 'needs pg_trgm and unaccent (created by the file) and indexes every existing project', '047': 'abuse limits on messages, updates and applications', '048': 'a small error log the web app writes to (admins read it)' };
console.log('Plan (in this order, each file on its own):');
for (const f of files) console.log(`  ${f.slice(0, 3)}  ${f.padEnd(34)} sha256 ${crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, f))).digest('hex').slice(0, 12)}  ${NOTES[f.slice(0, 3)] ?? ''}`);
if (!t.canMutate) { console.log('\nDry run only. Nothing was changed.'); process.exit(0); }

const pre = path.join(process.env.ASSEMBLY_DEPLOY_STATE_DIR ?? path.join(ROOT, '.deploy'), '', `preflight-${t.env}.json`);
if (args.full && !JSON.parse(fs.existsSync(pre) ? fs.readFileSync(pre, 'utf8') : '{}').fresh) { console.error('\n--full needs a fresh-project preflight first:  preflight.mjs --env preview --fresh'); process.exit(2); }
if (!fs.existsSync(pre)) { console.error('\nRun preflight.mjs first (it saves a record this step requires).'); process.exit(2); }
const rec = JSON.parse(fs.readFileSync(pre, 'utf8'));
if (rec.ref !== t.ref || !rec.clean || Date.now() - Date.parse(rec.at) > 2 * 3600e3) { console.error('\nThe saved preflight is for another project, not clean, or older than 2 hours. Run preflight.mjs again.'); process.exit(2); }
const url = dbUrl(t);
const done = () => query(url, fs.readFileSync(path.join(ROOT, 'supabase/check_migrations.sql'), 'utf8').replace(/;\s*$/, ''));
for (const f of files) {
  console.log(`\napplying ${f} …`);
  const r = runFile(url, path.join(dir, f));
  if (r.status !== 0) { console.error(`STOPPED at ${f}:\n${(r.stderr || r.stdout).trim()}\nNothing after it was run. The files are safe to re-run: fix the cause, then  --from ${f.slice(0, 3)}`); process.exit(1); }
  const status = done().find((row) => row[0] === f);
  console.log(status ? `   ${status[1]}` : '   applied (this file has no status row)');
  if (status && !/✅|applied|done/i.test(status[1])) { console.error(`   ${f} ran but the status query does not show it as applied. Stopping.`); process.exit(1); }
}
console.log('\nAll requested migrations applied. Run scripts/deploy/health.mjs next.');
