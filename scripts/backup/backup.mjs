// Takes an independent backup of one Supabase project on the Free plan, into a private local folder. READ-ONLY on the database.
//   DATABASE_URL='postgresql://…session pooler…' node scripts/backup/backup.mjs --env production
//   … add  --files  to also download the uploaded files (needs SUPABASE_SERVICE_ROLE_KEY for private buckets; set for this run only)
//
// What it saves (in backups/<env>-<time>/, owner-only, git-ignored):
//   schema.sql          the database structure as it is today (for comparison and drift checks; NOT what restore uses)
//   public.dump         all rows of the app's tables
//   auth.dump           sign-in accounts and linked identities (users, identities), including password hashes
//   storage-index.tsv   which files exist in Storage (bucket, path, size)
//   files/              the files themselves (with --files) and files.json with a checksum for each
//   cron.tsv            scheduled jobs (names and schedules) for reference
//   status.tsv          which migrations the database reports as applied
//   manifest.json       counts, tool versions, checksums: what verify.mjs and the restore check compare against
//   NOT-INCLUDED.txt    what no export can capture (secrets, dashboard settings...)
import fs from 'node:fs';
import path from 'node:path';
import { COUNT_TABLES, ROOT, banner, databaseUrl, loadTarget, newBackupDir, parseArgs, pgEnv, psqlArgs, rows, run, sha256, tool } from './lib.mjs';

const args = parseArgs(process.argv.slice(2));
const t = loadTarget(args);
banner(t);
const url = databaseUrl(t);
const pgDump = tool('pg_dump'), psql = tool('psql');
const dir = newBackupDir(t.env);
console.log(`Writing to ${path.relative(ROOT, dir)} (private folder: do not commit it, do not share it: it contains your users' data)\n`);

const dump = (file, extra) => { run(pgDump, psqlArgs(url, ['--no-owner', '--no-privileges', '-f', path.join(dir, file), ...extra]), { env: pgEnv(url) }); console.log(`ok   ${file}  ${(fs.statSync(path.join(dir, file)).size / 1024).toFixed(0)} KB`); };
dump('schema.sql', ['--schema-only', '--schema=public']);
dump('public.dump', ['--format=custom', '--data-only', '--schema=public']);
dump('auth.dump', ['--format=custom', '--data-only', '--table=auth.users', '--table=auth.identities']);

// Storage: what is stored, and (optionally) the files.
const index = rows(psql, url, "select bucket_id, name, coalesce((metadata->>'size')::bigint, 0) from storage.objects where name is not null order by 1, 2");
fs.writeFileSync(path.join(dir, 'storage-index.tsv'), index.map((r) => r.join('\t')).join('\n') + '\n');
console.log(`ok   storage-index.tsv  ${index.length} files listed`);
let filesInfo = { downloaded: 0, skipped: 0, items: [] };
if (args.files) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const buckets = new Map(rows(psql, url, 'select id, public from storage.buckets').map(([id, pub]) => [id, pub === 't']));
  for (const [bucket, name] of index) {
    const isPublic = buckets.get(bucket);
    if (!isPublic && !key) { filesInfo.skipped++; continue; }
    const base = t.config.SUPABASE_URL + '/storage/v1/object/' + (isPublic ? 'public/' : 'authenticated/') + bucket + '/' + name.split('/').map(encodeURIComponent).join('/');
    const res = await fetch(base, { headers: isPublic || !key ? {} : { Authorization: `Bearer ${key}`, apikey: key } });
    if (!res.ok) { console.error(`FAIL downloading ${bucket}/${name}: HTTP ${res.status}`); process.exit(1); }
    const out = path.join(dir, 'files', bucket, name);
    fs.mkdirSync(path.dirname(out), { recursive: true, mode: 0o700 });
    fs.writeFileSync(out, Buffer.from(await res.arrayBuffer()));
    filesInfo.items.push({ bucket, name, bytes: fs.statSync(out).size, sha256: sha256(out) }); filesInfo.downloaded++;
  }
  fs.writeFileSync(path.join(dir, 'files.json'), JSON.stringify(filesInfo.items, null, 2));
  console.log(`ok   files/  ${filesInfo.downloaded} downloaded${filesInfo.skipped ? `, ${filesInfo.skipped} PRIVATE files skipped (set SUPABASE_SERVICE_ROLE_KEY for this run to include them)` : ''}`);
} else if (index.length) console.log('note files were NOT downloaded (add --files). Without them a restored project has the file list but not the pictures.');

// Reference information.
const cron = (() => { try { return rows(psql, url, 'select jobname, schedule, active from cron.job order by 1'); } catch { return []; } })();
fs.writeFileSync(path.join(dir, 'cron.tsv'), cron.map((r) => r.join('\t')).join('\n') + '\n');
const status = (() => { try { return rows(psql, url, fs.readFileSync(path.join(ROOT, 'supabase/check_migrations.sql'), 'utf8').replace(/;\s*$/, '')); } catch (e) { return [['(status query failed)', String(e.message).slice(0, 80)]]; } })();
fs.writeFileSync(path.join(dir, 'status.tsv'), status.map((r) => r.join('\t')).join('\n') + '\n');

const counts = {};
for (const tbl of COUNT_TABLES) { try { counts[tbl] = Number(rows(psql, url, `select count(*) from ${tbl}`)[0][0]); } catch { counts[tbl] = null; } }
const version = (c) => run(c, ['--version']).trim();
const manifest = {
  format: 1, environment: t.env, projectRef: t.ref, createdAt: new Date().toISOString(),
  tools: { pg_dump: version(pgDump), psql: version(psql) },
  counts, storageObjects: index.length, filesDownloaded: filesInfo.downloaded, filesSkipped: filesInfo.skipped,
  extensions: rows(psql, url, "select extname, extversion from pg_extension where extname not in ('plpgsql') order by 1").map(([n, v]) => `${n} ${v}`),
  checksums: Object.fromEntries(['schema.sql', 'public.dump', 'auth.dump', 'storage-index.tsv'].map((f) => [f, sha256(path.join(dir, f))])),
};
fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2));
fs.writeFileSync(path.join(dir, 'NOT-INCLUDED.txt'), fs.readFileSync(path.join(ROOT, 'scripts/backup/not-included.txt'), 'utf8'));
for (const f of fs.readdirSync(dir)) { const p = path.join(dir, f); if (fs.statSync(p).isFile()) fs.chmodSync(p, 0o600); }
console.log(`\nok   manifest.json: ${Object.entries(counts).filter(([, n]) => n !== null).map(([k, n]) => `${k.split('.')[1]} ${n}`).join(', ')}`);
console.log(`\nBackup finished: ${path.relative(ROOT, dir)}\nNext: node scripts/backup/verify.mjs ${path.relative(ROOT, dir)}   (and, to PROVE it restores: docs/RECOVERY.md section 4)`);
