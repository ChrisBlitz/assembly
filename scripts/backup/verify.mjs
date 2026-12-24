// Checks that a backup folder is complete and readable. It does not touch any database.
//   node scripts/backup/verify.mjs backups/<folder>
// This proves the files are intact and well-formed. It does NOT prove the backup restores: that is restore.mjs (docs/RECOVERY.md §4).
import fs from 'node:fs';
import path from 'node:path';
import { COUNT_TABLES, readManifest, run, sha256, tool } from './lib.mjs';

const dir = path.resolve(process.argv[2] ?? '');
if (!process.argv[2] || !fs.existsSync(path.join(dir, 'manifest.json'))) { console.error('Usage: node scripts/backup/verify.mjs backups/<folder>   (the folder must contain manifest.json)'); process.exit(2); }
const m = readManifest(dir);
const pgRestore = tool('pg_restore');
let bad = 0;
const report = (ok, name, detail = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `  (${detail})` : ''}`); if (!ok) bad++; };

for (const f of ['schema.sql', 'public.dump', 'auth.dump', 'storage-index.tsv', 'manifest.json', 'NOT-INCLUDED.txt']) report(fs.existsSync(path.join(dir, f)) && fs.statSync(path.join(dir, f)).size > 0, `${f} exists and is not empty`);
for (const [f, sum] of Object.entries(m.checksums)) report(fs.existsSync(path.join(dir, f)) && sha256(path.join(dir, f)) === sum, `${f} matches its recorded checksum (not changed since the backup)`);

const toc = (f) => run(pgRestore, ['--list', path.join(dir, f)]);
let publicToc = '', authToc = '';
try { publicToc = toc('public.dump'); authToc = toc('auth.dump'); report(true, 'both dump files are valid PostgreSQL archives'); } catch (e) { report(false, 'both dump files are valid PostgreSQL archives', e.message); }
for (const tbl of COUNT_TABLES) {
  const n = m.counts[tbl]; if (n === null || n === undefined) continue;
  const [schema, name] = tbl.split('.'); const haystack = schema === 'auth' ? authToc : publicToc;
  const has = new RegExp(`TABLE DATA ${schema} ${name} `).test(haystack);
  report(has || n === 0, `${tbl}: the archive holds its data (${n} rows recorded)`);
}
report((m.counts['auth.users'] ?? 0) > 0, 'the backup contains sign-in accounts', `${m.counts['auth.users']} users`);
const storage = fs.readFileSync(path.join(dir, 'storage-index.tsv'), 'utf8').split('\n').filter(Boolean);
report(storage.length === m.storageObjects, 'the storage list matches the manifest', `${storage.length} files listed`);
if (m.filesDownloaded || fs.existsSync(path.join(dir, 'files.json'))) {
  const items = JSON.parse(fs.readFileSync(path.join(dir, 'files.json'), 'utf8'));
  const broken = items.filter((i) => { const p = path.join(dir, 'files', i.bucket, i.name); return !fs.existsSync(p) || sha256(p) !== i.sha256; });
  report(broken.length === 0, `${items.length} downloaded files all match their checksums`, broken.slice(0, 2).map((b) => b.name).join(', '));
}
if (m.filesSkipped) console.log(`warn ${m.filesSkipped} private files were not downloaded; restoring will not bring them back`);
const ageDays = (Date.now() - Date.parse(m.createdAt)) / 86400e3;
console.log(`note this backup is ${ageDays < 1 ? 'less than a day' : ageDays.toFixed(0) + ' days'} old, taken from project ${m.projectRef} (${m.environment}) with ${m.tools.pg_dump}`);
console.log(bad ? `\n${bad} problem(s). Do not rely on this backup; take another.` : '\nThe backup files are complete and readable. Next: prove they restore (docs/RECOVERY.md §4).');
process.exit(bad ? 1 : 0);
