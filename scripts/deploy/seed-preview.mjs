// PREVIEW ONLY: adds sample data so the app has something to look at.
//   node scripts/deploy/seed-preview.mjs --env preview --demo            # the 8 demo people and 10 sample projects (migration 003), once
//   node scripts/deploy/seed-preview.mjs --env preview --founder <name or handle> [--apply]   # a started-sprint project for one account
// Dry run unless --apply. Refuses production outright. The database password is asked for (hidden), never taken from a file.
import path from 'node:path';
import { ROOT, banner, loadTarget, parseArgs } from './lib.mjs';
import { dbUrl, query, runFile } from './db.mjs';

const argv = process.argv.slice(2);
const args = parseArgs(argv);
const flag = (n) => { const i = argv.indexOf(n); return i >= 0 ? (argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : true) : false; };
const t = loadTarget(args, { mutating: true });
banner(t);
if (t.isProduction) { console.error('Refusing: sample data is for the PREVIEW project only.'); process.exit(2); }
const demo = flag('--demo'), founder = flag('--founder');
if (!demo && typeof founder !== 'string') { console.error('Say what to add: --demo and/or --founder <name or handle>'); process.exit(2); }
const url = dbUrl(t);
const count = (sql) => Number(query(url, sql, { readOnly: true })[0]?.[0] ?? 0);
const users = count('select count(*) from public.profiles');
const projects = count('select count(*) from public.projects');
console.log(`preview now has ${users} account(s) and ${projects} project(s).`);
if (demo) {
  if (count("select count(*) from auth.users where email like '%@demo.engineered.app'") > 0) { console.error('The demo data is already there. Nothing to do for --demo.'); process.exit(1); }
  console.log(t.canMutate ? 'adding the 8 demo people and 10 sample projects …' : 'Dry run: would add the 8 demo people (they cannot sign in) and 10 sample projects.');
  if (t.canMutate) { const r = runFile(url, path.join(ROOT, 'supabase/migrations/003_seed.sql'), ['--single-transaction']); if (r.status !== 0) { console.error((r.stderr || '').trim().slice(0, 400)); process.exit(1); } console.log('ok   demo data added'); }
}
if (typeof founder === 'string') {
  console.log(t.canMutate ? `creating a founder project with a started sprint for "${founder}" …` : `Dry run: would create "Campus Study Buddy" with a started sprint for "${founder}".`);
  if (t.canMutate) { const r = runFile(url, path.join(ROOT, 'scripts/deploy/preview-sample.sql'), ['-v', `handle=${founder}`]); if (r.status !== 0) { console.error((r.stderr || '').trim().slice(0, 400)); process.exit(1); } console.log('ok   sample project created'); }
}
