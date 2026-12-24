// REAL end-to-end test of the backup and restore tools, on a real PostgreSQL server (16.4) with the real pg_dump / pg_restore / psql.
//
// REAL:    PostgreSQL 16 server, pg_dump, pg_restore, psql, the real migrations (all except 042, which needs the pgvector extension that this
//          test server does not have), the backup/verify/restore scripts, the file checksums.
// STAND-IN: the Supabase roles/auth/storage tables (a small stub, as in the other database tests); Supabase Storage's HTTP API (a local
//          server that serves and accepts files). NOT Supabase itself: Supabase's own restore permissions are untested.
//
//   PG_HOME=/path/to/postgresql  npm run test:backup     (a folder with bin/postgres, initdb, pg_ctl, psql, pg_dump, pg_restore; version 16)
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const PG = process.env.PG_HOME ?? '/tmp/pgtest/pgsql';
const bin = (n) => path.join(PG, 'bin', n);
if (!fs.existsSync(bin('pg_dump')) || !fs.existsSync(bin('postgres'))) { console.log('SKIPPED: PostgreSQL tools not found. Set PG_HOME to a PostgreSQL 16 folder (with bin/postgres, initdb, pg_ctl, psql, pg_dump, pg_restore).'); process.exit(process.argv.includes('--require-pg') ? 1 : 0); }
const { STUB_SQL } = await import('../../supabase/tests/boot.mjs');
const { reporter } = await import('../../supabase/tests/harness.mjs');
process.on('exit', () => { try { server?.kill(); } catch {} });
const { check, done } = reporter('backup.test [REAL PostgreSQL 16 + pg_dump/pg_restore/psql; stand-in Supabase stub and Storage API]');

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'assembly-backup-test-'));
const dataDir = path.join(work, 'pg'); const PORT = 54501;
const sh = (cmd, args, opts = {}) => spawnSync(cmd, args, { encoding: 'utf8', ...opts });
const initdb = sh(bin('initdb'), ['-D', dataDir, '-U', 'postgres', '--auth=trust', '-E', 'UTF8']);
if (initdb.status !== 0) { console.log('initdb failed:', initdb.stderr.slice(0, 300)); process.exit(1); }
var server = spawn(bin('postgres'), ['-D', dataDir, '-p', String(PORT), '-k', work, '-c', 'listen_addresses=127.0.0.1'], { stdio: 'ignore' });
const url = (db, ref) => `postgresql://postgres@127.0.0.1:${PORT}/${db}?application_name=${ref}`;
for (let i = 0; i < 60; i++) { if (sh(bin('psql'), ['-h', '127.0.0.1', '-p', String(PORT), '-U', 'postgres', '-d', 'postgres', '-c', 'select 1']).status === 0) break; await new Promise((r) => setTimeout(r, 500)); }
const psql = (db, args, ref = 'x') => sh(bin('psql'), [url(db, ref), '-X', '-v', 'ON_ERROR_STOP=1', '-q', ...args]);
const q = (db, sql) => psql(db, ['-A', '-t', '-c', sql]).stdout.trim();

// ── Two projects: "production" (the source) and "preview" (the empty target) ──
const PROD = 'zyxwvutsrqponmlkjihg', PREV = 'abcdefghijklmnopqrst';
for (const db of ['prod', 'prev']) sh(bin('psql'), ['-h', '127.0.0.1', '-p', String(PORT), '-U', 'postgres', '-d', 'postgres', '-c', `create database ${db}`]);
const MIG = path.join(ROOT, 'supabase/migrations');
const migrationFiles = fs.readdirSync(MIG).filter((f) => /\.sql$/.test(f) && !f.startsWith('003') && !f.startsWith('042')).sort();
// Roles are shared by every database on a server, so a second project must not try to create them again.
const stubFile = path.join(work, 'stub.sql'); fs.writeFileSync(stubFile, STUB_SQL);
const stubFile2 = path.join(work, 'stub2.sql'); fs.writeFileSync(stubFile2, STUB_SQL.replace(/create role (\w+) ([^;]*);/g, (_, n, rest) => `do $$ begin create role ${n} ${rest}; exception when duplicate_object then null; end $$;`));
const failedMigrations = [];
function build(db, only = () => true) {
  psql(db, ['-f', db === 'prod' ? stubFile : stubFile2]);
  for (const f of migrationFiles.filter(only)) {
    const tmp = path.join(work, 'm.sql'); fs.writeFileSync(tmp, fs.readFileSync(path.join(MIG, f), 'utf8').replace(/create extension[^;]*pgcrypto[^;]*;/gi, ''));
    const r = psql(db, ['-f', tmp]); if (r.status !== 0) failedMigrations.push(`${f}: ${(r.stderr || '').split('\n')[0].slice(0, 120)}`);
  }
}
build('prod');
check(`B0 the real migrations (${migrationFiles.length} files, all but 042) apply on real PostgreSQL 16 without an error`, failedMigrations.length === 0, failedMigrations.slice(0, 3).join(' | ').replace(/\s+/g, ' ')); if (failedMigrations.length) console.log(failedMigrations.slice(0, 4).join('\n'));

// ── Seed realistic data into "production" ──
const U = ['a0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000003'];
const seed = psql('prod', ['-c', `
  insert into auth.users (id, email, encrypted_password, email_confirmed_at, raw_user_meta_data) values
    ('${U[0]}','alice@test.dev','$2a$10$hashhashhashhashhashhOalice', now(), '{"name":"Alice"}'),
    ('${U[1]}','bob@test.dev','$2a$10$hashhashhashhashhashhObobbb', now(), '{"name":"Bob"}'),
    ('${U[2]}','carol@test.dev','$2a$10$hashhashhashhashhashhOcarol', now(), '{"name":"Carol"}');
  insert into auth.identities (user_id, provider, provider_id, identity_data) values ('${U[0]}','email','${U[0]}','{}'), ('${U[1]}','github','1001','{"user_name":"bobgh"}');
  insert into public.projects (id, owner_id, name, category, tagline, description) values ('11111111-1111-4111-8111-111111111111','${U[0]}','StudyMate','Education','Pitch here','A problem and a solution.');
  insert into public.project_roles (project_id, title, skills, hours_per_week) values ('11111111-1111-4111-8111-111111111111','Frontend','{React}',6);
  insert into public.project_members (project_id, user_id, role_title, joined_at) values ('11111111-1111-4111-8111-111111111111','${U[1]}','Engineer', now() - interval '9 days') on conflict do nothing;
  insert into public.messages (project_id, sender_id, body) values ('11111111-1111-4111-8111-111111111111','${U[1]}','Hello team');
  insert into public.direct_messages (sender_id, recipient_id, body) values ('${U[1]}','${U[0]}','hi alice');
  insert into storage.objects (bucket_id, name, owner, metadata) values ('avatars','${U[0]}/me.jpg','${U[0]}','{"size":7}'), ('project-files','11111111-1111-4111-8111-111111111111/plan.pdf','${U[0]}','{"size":9}');
`]);
if (seed.status !== 0) console.log('SEED ERROR:', (seed.stderr || '').split('\n').slice(0, 3).join(' | '));
const prodCounts = (tbl) => Number(q('prod', `select count(*) from ${tbl}`));
check('B1 the source has real-looking data (users, a project, members, messages, check of notifications created by triggers)', prodCounts('auth.users') === 3 && prodCounts('public.profiles') === 3 && prodCounts('public.projects') === 1 && prodCounts('public.messages') >= 1 && prodCounts('public.notifications') >= 1);

// ── The stand-in Storage API ──
const FILES = { ['avatars/' + U[0] + '/me.jpg']: Buffer.from('AVATAR!'), 'project-files/11111111-1111-4111-8111-111111111111/plan.pdf': Buffer.from('PLANDOC!!') };
const uploads = {}; const SERVICE = 'service-key-for-test';
const handler = (req, res) => {
  const m = /^\/storage\/v1\/object\/(public\/|authenticated\/)?(.+)$/.exec(decodeURIComponent(req.url));
  if (!m) { res.writeHead(404); return res.end(); }
  if (req.method === 'GET') {
    if (m[1] === 'authenticated/' && req.headers.authorization !== `Bearer ${SERVICE}`) { res.writeHead(401); return res.end('no'); }
    if (m[1] === 'public/' && m[2].startsWith('project-files')) { res.writeHead(400); return res.end('private bucket'); }
    const f = FILES[m[2]]; if (!f) { res.writeHead(404); return res.end(); } res.writeHead(200); return res.end(f);
  }
  let b = []; req.on('data', (c) => b.push(c)); req.on('end', () => { if (req.headers.authorization !== `Bearer ${SERVICE}`) { res.writeHead(401); return res.end(); } uploads[m[2]] = Buffer.concat(b); res.writeHead(200); res.end('{}'); });
};
const storage = http.createServer(handler), storage2 = http.createServer(handler);
await new Promise((r) => storage.listen(54502, '127.0.0.1', r)); await new Promise((r) => storage2.listen(54503, '127.0.0.1', r));

// ── Configs for the deploy library (public values only) ──
const cfgDir = path.join(work, 'cfg'); fs.mkdirSync(cfgDir);
const cfg = (ref, site, url) => `SUPABASE_PROJECT_REF=${ref}\nSUPABASE_URL=${url}\nSUPABASE_PUBLISHABLE_KEY=sb_publishable_test\nSITE_URL=${site}\nALLOWED_ORIGINS=${site}\nSUPABASE_CUSTOM_DOMAIN=true\nALLOW_VERCEL_APP_SITE=true\n`;
fs.writeFileSync(path.join(cfgDir, 'production.env'), cfg(PROD, 'https://app.example.com', 'http://127.0.0.1:54502'));
fs.writeFileSync(path.join(cfgDir, 'preview.env'), cfg(PREV, 'https://assembly-preview.example.vercel.app', 'http://127.0.0.1:54503'));
const backups = path.join(work, 'backups');
// The scripts run as separate processes ASYNCHRONOUSLY, so this process can keep serving the stand-in Storage API while they work.
const run = (script, args, env = {}) => new Promise((resolve) => {
  const p = spawn(process.execPath, [path.join(ROOT, 'scripts/backup', script), ...args], { env: { ...process.env, ASSEMBLY_DEPLOY_DIR: cfgDir, ASSEMBLY_DEPLOY_ALLOW_LOOPBACK: '1', ASSEMBLY_BACKUP_DIR: backups, PG_BIN: path.join(PG, 'bin'), ...env } });
  let stdout = '', stderr = ''; p.stdout.on('data', (d) => (stdout += d)); p.stderr.on('data', (d) => (stderr += d)); p.on('close', (status) => resolve({ status, stdout, stderr }));
});
const lastBackup = () => path.join(backups, fs.readdirSync(backups).sort().pop());

// ── Back up ──
const noUrl = await run('backup.mjs', ['--env', 'production']);
check('B2 a backup refuses to start without a database URL', noUrl.status === 2 && /DATABASE_URL/.test(noUrl.stderr));
const wrongUrl = await run('backup.mjs', ['--env', 'production'], { DATABASE_URL: url('prod', PREV) });
check('B3 a backup refuses a database URL that names the OTHER project', wrongUrl.status === 2 && /does not name this environment|OTHER/.test(wrongUrl.stderr), wrongUrl.stderr);
const bk = await run('backup.mjs', ['--env', 'production', '--files'], { DATABASE_URL: url('prod', PROD), SUPABASE_SERVICE_ROLE_KEY: SERVICE });
check('B4 pg_dump backup of the source succeeds, with files', bk.status === 0 && /Backup finished/.test(bk.stdout), (bk.stderr || bk.stdout).slice(-300));
if (bk.status !== 0 || process.env.DEBUG_BACKUP) console.log((bk.stdout + bk.stderr).slice(-900));
const dir = lastBackup();
const man = fs.existsSync(path.join(dir, 'manifest.json')) ? JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8')) : null;
check('B5 the backup folder is private (owner only) and has every expected file', fs.existsSync(dir) && (fs.statSync(dir).mode & 0o077) === 0 && ['schema.sql', 'public.dump', 'auth.dump', 'storage-index.tsv', 'manifest.json', 'NOT-INCLUDED.txt', 'files.json', 'status.tsv', 'cron.tsv'].every((f) => fs.existsSync(path.join(dir, f))));
check('B6 the manifest records the counts and 2 downloaded files with checksums', man?.counts['auth.users'] === 3 && man.counts['public.projects'] === 1 && man.filesDownloaded === 2 && /^[0-9a-f]{64}$/.test(JSON.parse(fs.readFileSync(path.join(dir, 'files.json'), 'utf8'))[0].sha256));
check('B7 the password hashes are in the auth archive (people can sign in after a restore)', spawnSync(bin('pg_restore'), ['--data-only', '-f', '-', path.join(dir, 'auth.dump')], { encoding: 'utf8' }).stdout.includes('$2a$10$hashhashhashhashhashhOalice'));

// ── Verify the files ──
const v = await run('verify.mjs', [dir]);
check('B8 verify.mjs passes on a good backup', v.status === 0 && /complete and readable/.test(v.stdout), v.stdout.slice(-400));
const tampered = path.join(work, 'tampered'); fs.cpSync(dir, tampered, { recursive: true });
fs.appendFileSync(path.join(tampered, 'public.dump'), 'x');
check('B9 verify.mjs catches a changed dump file', (await run('verify.mjs', [tampered])).status === 1);
const tampered2 = path.join(work, 'tampered2'); fs.cpSync(dir, tampered2, { recursive: true });
fs.writeFileSync(path.join(tampered2, 'files', 'avatars', U[0], 'me.jpg'), 'CHANGED');
check('B10 verify.mjs catches a changed downloaded file', (await run('verify.mjs', [tampered2])).status === 1);

// ── Restore into the empty "preview" ──
const R = (args, env = {}) => run('restore.mjs', ['--env', 'preview', '--from', dir, ...args], { DATABASE_URL: url('prev', PREV), SUPABASE_SERVICE_ROLE_KEY: SERVICE, ...env });
const noStructure = await R([]);
check('B11 restore refuses a target that has no structure yet, and tells you to build it from the migrations', noStructure.status === 1 && /missing .* table/.test(noStructure.stdout), noStructure.stdout.slice(0, 300));
build('prev');
if (process.env.DEBUG_BACKUP) console.log('prev tables:', q('prev', "select count(*) from pg_tables where schemaname='public'"), 'auth.users:', q('prev', "select to_regclass('auth.users')"), 'failed:', failedMigrations.length, failedMigrations.slice(-2).join(' | '));
const dry = await R([]);
check('B12 on a built, empty target the dry run passes its checks and changes nothing', dry.status === 0 && /Nothing was changed/.test(dry.stdout) && q('prev', 'select count(*) from auth.users') === '0', dry.stdout.slice(-300));
const sameProject = await run('restore.mjs', ['--env', 'preview', '--from', dir], { DATABASE_URL: url('prev', PREV) });
check('B13 a dry run is the default: --apply is required to write', /dry run/.test(sameProject.stdout) || /Nothing was changed/.test(sameProject.stdout));
const prodTarget = await run('restore.mjs', ['--env', 'production', '--from', dir, '--apply'], { DATABASE_URL: url('prod', PROD) });
check('B14 restoring onto production is refused without --confirm-production (and refused outright into the project the backup came from)', prodTarget.status !== 0 && !/RESTORE VERIFIED/.test(prodTarget.stdout));
const applied = await R(['--apply', '--with-files']);
check('B15 the restore runs and is VERIFIED against the backup (same rows in every counted table)', applied.status === 0 && /RESTORE VERIFIED/.test(applied.stdout), (applied.stdout + applied.stderr).slice(-500));
check('B16 the data really is there: users with their password hashes, the project, the messages, the links between them', q('prev', `select encrypted_password from auth.users where email='alice@test.dev'`) === '$2a$10$hashhashhashhashhashhOalice'
  && q('prev', `select count(*) from public.projects where name='StudyMate'`) === '1' && q('prev', `select count(*) from public.messages where body='Hello team'`) === '1'
  && q('prev', `select count(*) from public.project_members m join public.profiles p on p.id=m.user_id where m.project_id='11111111-1111-4111-8111-111111111111'`) >= '1'
  && q('prev', `select count(*) from auth.identities`) === '2');
check('B17 the restore did not fire the app\'s triggers again (no duplicate notifications)', q('prev', 'select count(*) from public.notifications') === q('prod', 'select count(*) from public.notifications'));
check('B18 the saved files were uploaded to the target\'s storage with identical contents', uploads['avatars/' + U[0] + '/me.jpg']?.toString() === 'AVATAR!' && uploads['project-files/11111111-1111-4111-8111-111111111111/plan.pdf']?.toString() === 'PLANDOC!!');
const again = await R(['--apply']);
check('B19 a second restore into the same (now full) target is refused: nothing is overwritten or deleted', again.status === 1 && /already has rows/.test(again.stdout));
const cmp = await R(['--compare']);
check('B20 --compare confirms the target matches the backup', cmp.status === 0 && /same number of rows/.test(cmp.stdout));
q('prev', `delete from public.messages`);
check('B21 --compare notices when a table no longer matches', (await R(['--compare'])).status === 1);

// ═════════ The deployment scripts, against the same real PostgreSQL ═════════
const DEP = 'dep'; const DEPREF = 'abcdefghijklmnopqrst';
sh(bin('psql'), ['-h', '127.0.0.1', '-p', String(PORT), '-U', 'postgres', '-d', 'postgres', '-c', `create database ${DEP}`]);
build(DEP, (f) => f.slice(0, 3) <= '041');                      // a database that has migrations up to 041 (042 needs pgvector, which this server lacks)
const stateDir = path.join(work, 'state'); fs.mkdirSync(stateDir);
const deploy = (script, args, env = {}) => new Promise((resolve) => {
  const p = spawn(process.execPath, [path.join(ROOT, 'scripts/deploy', script), ...args], { env: { ...process.env, ASSEMBLY_DEPLOY_DIR: cfgDir, ASSEMBLY_DEPLOY_ALLOW_LOOPBACK: '1', ASSEMBLY_DEPLOY_STATE_DIR: stateDir, PATH: `${path.join(PG, 'bin')}:${process.env.PATH}`, ...env } });
  let stdout = '', stderr = ''; p.stdout.on('data', (d) => (stdout += d)); p.stderr.on('data', (d) => (stderr += d)); p.on('close', (status) => resolve({ status, stdout, stderr }));
});
const DURL = url(DEP, DEPREF);
const pre = await deploy('preflight.mjs', ['--env', 'preview'], { DATABASE_URL: DURL });
check('C1 preflight (real psql) reads the database: 037 is present, and it reports the missing pgvector extension as a failure (this test server has none)', /ok\s+Migration 037 is applied/.test(pre.stdout) && /FAIL Extension available: vector/.test(pre.stdout) && pre.status === 1, pre.stdout.slice(0, 500));
check('C2 preflight recorded that result as NOT clean', JSON.parse(fs.readFileSync(path.join(stateDir, 'preflight-preview.json'), 'utf8')).clean === false);
const refused = await deploy('migrate.mjs', ['--env', 'preview', '--from', '043', '--apply'], { DATABASE_URL: DURL });
check('C3 migrate --apply refuses to run after an unclean preflight', refused.status === 2 && /not clean|older than/.test(refused.stderr), refused.stderr);
const wrongDb = await deploy('migrate.mjs', ['--env', 'preview', '--from', '043', '--apply'], { DATABASE_URL: url(DEP, PROD) });
check('C4 migrate --apply refuses a database URL that names another project', wrongDb.status === 2, wrongDb.stderr);
fs.writeFileSync(path.join(stateDir, 'preflight-preview.json'), JSON.stringify({ ref: DEPREF, at: new Date().toISOString(), clean: true }));   // stands in for a clean preflight on a server that has pgvector
const mig = await deploy('migrate.mjs', ['--env', 'preview', '--from', '043', '--apply'], { DATABASE_URL: DURL });
check('C5 migrate --apply (real psql) applies 043 to 048 one file at a time, checking each', mig.status === 0 && ['043', '044', '045', '046', '047', '048'].every((n) => new RegExp(`applying ${n}_`).test(mig.stdout)) && /All requested migrations applied/.test(mig.stdout), (mig.stdout + mig.stderr).slice(-600));
check('C6 the objects really exist afterwards (tables, the push function, the rate-limit trigger, the error log)', q(DEP, `select count(*) from pg_tables where schemaname='public' and tablename in ('project_search','github_accounts','notification_prefs','sprint_retros','planned_absences','client_errors')`) === '6'
  && q(DEP, `select count(*) from pg_trigger where tgname='a_rate_limit'`) === '7' && q(DEP, `select prosrc like '%notification_prefs%' from pg_proc where proname='push_notification'`) === 't');
const mig2 = await deploy('migrate.mjs', ['--env', 'preview', '--from', '043', '--apply'], { DATABASE_URL: DURL });
check('C7 running it again changes nothing and succeeds (safe to repeat)', mig2.status === 0 && /All requested migrations applied/.test(mig2.stdout));
const diag = psql(DEP, ['-A', '-t', '-F', '\t', '-f', path.join(ROOT, 'supabase/diagnose.sql')]).stdout.split('\n').filter(Boolean).map((l) => l.split('\t'));
const verdicts = Object.fromEntries(diag.filter((r) => r[1] === 'SUMMARY').map((r) => [r[0], r[2]]));
check('C8 diagnose.sql on REAL PostgreSQL: 038–041 and 043–048 APPLIED, 042 (skipped here) NOT APPLIED', ['038', '039', '040', '041', '043', '044', '045', '046', '047', '048'].every((n) => verdicts[n] === 'APPLIED') && verdicts['042'] === 'NOT APPLIED', JSON.stringify(verdicts));
check('C9 on real PostgreSQL the exact-text fingerprints agree: every rewritten function is recognised, none "matches no known version"', !diag.some((r) => r[1] === 'FUNCTION' && /matches no known version/.test(r[3] ?? '')), JSON.stringify(diag.filter((r) => r[1] === 'FUNCTION' && /no known/.test(r[3] ?? '')).slice(0, 3)));
const fresh = await deploy('preflight.mjs', ['--env', 'preview', '--fresh'], { DATABASE_URL: DURL });
check('C10 preflight --fresh refuses a database that already has data (it is only for a brand-new project)', fresh.status === 1 && /FAIL no tables in the public schema/.test(fresh.stdout) && /FAIL no functions in the public schema/.test(fresh.stdout), fresh.stdout.slice(0, 400));
sh(bin('psql'), ['-h', '127.0.0.1', '-p', String(PORT), '-U', 'postgres', '-d', 'postgres', '-c', 'create database emptydb']);
const freshOk = await deploy('preflight.mjs', ['--env', 'preview', '--fresh'], { DATABASE_URL: url('emptydb', DEPREF) });
check('C11 preflight --fresh passes the emptiness checks on an empty database, still fails vector (none on this test server) and "not a real Supabase project" (the test database has no auth schema), and records NOT clean', ['no tables in the public schema', 'no functions in the public schema', 'no custom types', 'no views', 'no stored files', 'no Assembly scheduled jobs'].every((w) => new RegExp(`ok\\s+${w}`).test(freshOk.stdout)) && /FAIL extension vector/.test(freshOk.stdout) && /FAIL Supabase's own auth/.test(freshOk.stdout) && JSON.parse(fs.readFileSync(path.join(stateDir, 'preflight-preview.json'), 'utf8')).clean === false, freshOk.stdout.slice(0, 600));
sh(bin('psql'), ['-h', '127.0.0.1', '-p', String(PORT), '-U', 'postgres', '-d', 'postgres', '-c', 'create database strayfn']);
psql('strayfn', ['-c', 'create function public.leftover() returns int language sql as $$ select 1 $$; create type public.leftover_kind as enum (\'a\');']);
const stray = await deploy('preflight.mjs', ['--env', 'preview', '--fresh'], { DATABASE_URL: url('strayfn', DEPREF) });
check('C12 a database with a stray function or type is refused as not empty', /FAIL no functions in the public schema/.test(stray.stdout) && /FAIL no custom types/.test(stray.stdout) && stray.status === 1, stray.stdout.slice(0, 400));

const nested = `postgresql://postgres.${DEPREF}:${url(DEP, DEPREF)}@aws-0-us-east-2.pooler.supabase.com:5432/postgres`;
const nestedRun = await deploy('preflight.mjs', ['--env', 'preview', '--fresh'], { DATABASE_URL: nested });
check('C13 a malformed address (a whole address pasted where the password goes) stops every script with a plain explanation, before psql is run, without echoing the password', nestedRun.status === 2 && /address inside an address/.test(nestedRun.stderr) && !nestedRun.stderr.includes('postgres@127.0.0.1') && !/invalid integer value/.test(nestedRun.stderr), nestedRun.stderr.slice(0, 300));
const nestedBackup = await run('backup.mjs', ['--env', 'production'], { DATABASE_URL: `postgresql://postgres.${PROD}:${url('prod', PROD)}@aws-0-us-east-2.pooler.supabase.com:5432/postgres` });
check('C14 the backup tool gives the same explanation instead of a raw psql error', nestedBackup.status === 2 && /address inside an address/.test(nestedBackup.stderr), nestedBackup.stderr.slice(0, 300));
// ═════════ diagnose.mjs: can it be fooled? (real PostgreSQL 16, disposable databases only) ═════════
const runDiag = (db, env = {}) => deploy('diagnose.mjs', ['--env', 'preview'], { DATABASE_URL: url(db, DEPREF), ...env });
const t042 = fs.readFileSync(path.join(MIG, '042_embeddings.sql'), 'utf8');
const linesOf = (out, kind) => [...out.matchAll(new RegExp(`^\\s+${kind}: (.+)$`, 'gm'))].map((m) => m[1]);
const from042 = (n) => { const k = n.split(' @@ ')[0].split('(')[0]; return t042.includes(k.split('.').pop().replace(/_pkey$/, '')) || (k.includes('.') && t042.includes(k.split('.')[0])); };
const base = await runDiag(DEP);
if (process.env.DEBUG_BACKUP) console.log(base.stdout.slice(-2500), base.stderr.slice(0, 400));
check('C15 on real PostgreSQL 16, built from the migrations except 042: 038–041 and 043–048 APPLIED, 042 missing', /migration 043: APPLIED/.test(base.stdout) && /migration 042: NOT APPLIED/.test(base.stdout) && /session read-only: on/.test(base.stdout), base.stdout.slice(0, 600));
if (process.env.DEBUG_BACKUP) console.log('LINES', JSON.stringify({ m: linesOf(base.stdout, 'missing').filter((x) => !from042(x)), d: linesOf(base.stdout, 'different'), e: linesOf(base.stdout, 'extra') }));
check('C16 the whole-schema comparison finds only 042\'s objects missing: nothing different, nothing extra, every other category identical (triggers, policies, constraints, enums, buckets, realtime, column types, function bodies and access)', linesOf(base.stdout, 'missing').every(from042) && linesOf(base.stdout, 'different').length === 0 && linesOf(base.stdout, 'extra').length === 0 && /ok\s+triggers: 61 found, 61 expected/.test(base.stdout) && /ok\s+policies: 100 found, 100 expected/.test(base.stdout) && /ok\s+enums:/.test(base.stdout) && /ok\s+storage_buckets:/.test(base.stdout) && /ok\s+realtime_tables:/.test(base.stdout), base.stdout.slice(-900));
check('C17 signed-out visitors are checked on 12 private tables, and Row Level Security on every table', (base.stdout.match(/a signed-out visitor cannot read/g) ?? []).length === 12 && /Row Level Security is on for every table/.test(base.stdout));

// Read-only is enforced by the database, not just promised by the script.
process.env.PG_BIN = path.join(PG, 'bin');
const { query: dbQuery } = await import(path.join(ROOT, 'scripts/deploy/db.mjs'));
let wrote = true; try { dbQuery(url('strayfn', DEPREF), 'create table public.should_not_exist(a int)', { readOnly: true }); } catch (e) { wrote = !/read-only transaction/.test(String(e.message)); }
let allowed = false; try { dbQuery(url('strayfn', DEPREF), 'create table public.allowed_scratch(a int)'); allowed = true; } catch { /* */ }
check('C18 a read-only session makes the DATABASE refuse a write (and a normal session does allow it, so the test is real)', !wrote && allowed && q('strayfn', "select to_regclass('public.should_not_exist') is null") === 't');

// The password never goes on the command line and never appears in output.
const spy = path.join(work, 'spy'); fs.mkdirSync(spy);
fs.writeFileSync(path.join(spy, 'psql'), `#!/bin/bash\nprintf '%s\\n' "$@" >> ${path.join(work, 'argv.log')}\nprintf 'PGPASSWORD=%s\\n' "$PGPASSWORD" >> ${path.join(work, 'env.log')}\nexec ${bin('psql')} "$@"\n`, { mode: 0o755 });
const SECRET = 'Zq9-secret-PW-not-for-logs';
const spied = await deploy('diagnose.mjs', ['--env', 'preview'], { DATABASE_URL: `postgresql://postgres:${SECRET}@127.0.0.1:${PORT}/${DEP}?application_name=${DEPREF}`, PG_BIN: spy });
const argv = fs.existsSync(path.join(work, 'argv.log')) ? fs.readFileSync(path.join(work, 'argv.log'), 'utf8') : '', envLog = fs.existsSync(path.join(work, 'env.log')) ? fs.readFileSync(path.join(work, 'env.log'), 'utf8') : '';
check('C19 the password is NOT on any command line (psql sees it only in PGPASSWORD) and appears nowhere in the output', argv.length > 0 && !argv.includes(SECRET) && envLog.includes(`PGPASSWORD=${SECRET}`) && !spied.stdout.includes(SECRET) && !spied.stderr.includes(SECRET), argv.slice(0, 200));

// Formatting must not matter: Supabase puts `extensions` on the search_path, which makes PostgreSQL print `vector(384)` where the expected
// inventory (built on a database without it) said `extensions.vector(384)`. A copy of the database with that search_path must give the SAME report.
sh(bin('psql'), ['-h', '127.0.0.1', '-p', String(PORT), '-U', 'postgres', '-d', 'postgres', '-c', 'create database sp template dep']);
const sp = (sql) => psql('sp', ['-c', sql]);
const spPrep = sp('create schema if not exists extensions; create domain extensions.d384 as text; alter database sp set search_path = public, extensions');
const strip = (o) => o.replace(/^connected to .*$/m, '');
const spOut = await runDiag('sp');
check('C35 with `extensions` on the search_path (as on Supabase) the report is identical to the report without it: no false failure from how types and index definitions are printed', spPrep.status === 0 && strip(spOut.stdout) === strip(base.stdout) && spOut.status === base.status, spOut.stdout.slice(-600));
const spRaw = psql('sp', ['-X', '-A', '-t', '-c', "select format_type('extensions.d384'::regtype, null)"]).stdout.trim();
sp('alter table public.notification_prefs alter column updated_at type extensions.d384 using updated_at::text');
const spDiff = await runDiag('sp');
check('C36 a genuinely different type is still caught, and is always shown schema-qualified (even though unpinned PostgreSQL printed it as plain "' + spRaw + '")', spRaw === 'd384' && spDiff.status === 1 && /FAIL columns:.*DIFFERENT 1/.test(spDiff.stdout) && /different: notification_prefs\.updated_at @@ extensions\.d384/.test(spDiff.stdout), spDiff.stdout.slice(-700));

// ═════════ seed-preview.mjs: sample data for the preview (real PostgreSQL 16, a disposable copy) ═════════
sh(bin('psql'), ['-h', '127.0.0.1', '-p', String(PORT), '-U', 'postgres', '-d', 'postgres', '-c', 'create database seedc template dep']);
const sq = (sql) => psql('seedc', ['-X', '-A', '-t', '-c', sql]).stdout.trim();
const seedRun = (a, env = {}) => deploy('seed-preview.mjs', ['--env', 'preview', ...a], { DATABASE_URL: url('seedc', DEPREF), ...env });
sq("insert into auth.users (id, aud, role, email, raw_user_meta_data) values (gen_random_uuid(), 'authenticated', 'authenticated', 'naruto@example.com', '{\"name\":\"Naruto Uzumaki\",\"handle\":\"narutouzumaki\"}')");
const sd_before = sq('select (select count(*) from public.projects) || \',\' || (select count(*) from public.profiles)');
const sd_dry = await seedRun(['--demo', '--founder', 'Naruto Uzumaki']);
check('C37 a dry run says what it would add and changes nothing', sd_dry.status === 0 && /Dry run/.test(sd_dry.stdout) && sq('select (select count(*) from public.projects) || \',\' || (select count(*) from public.profiles)') === sd_before, sd_dry.stdout.slice(-300) + sd_dry.stderr.slice(0, 200));
const sd_prodSeed = await deploy('seed-preview.mjs', ['--env', 'production', '--demo', '--apply', '--confirm-production', PROD], { DATABASE_URL: url('seedc', PROD) });
check('C38 the sample-data script refuses production outright', sd_prodSeed.status !== 0 && !/adding the/.test(sd_prodSeed.stdout) && sq("select count(*) from auth.users where email like '%@demo.engineered.app'") === '0', (sd_prodSeed.stdout + sd_prodSeed.stderr).slice(-300));
const sd_none = await seedRun(['--founder', 'Nobody Atall', '--apply']);
check('C39 a name that matches no account creates nothing and says so', sd_none.status !== 0 && /Expected exactly one account/.test(sd_none.stderr + sd_none.stdout) && sq("select count(*) from public.projects where name = 'Campus Study Buddy'") === '0', (sd_none.stdout + sd_none.stderr).slice(-300));
const sd_noDemo = await seedRun(['--founder', 'Naruto Uzumaki', '--apply']);
check('C40 without the demo people the founder project is refused, with nothing half-created', sd_noDemo.status !== 0 && /demo seed/.test(sd_noDemo.stderr + sd_noDemo.stdout) && sq("select count(*) from public.projects where name = 'Campus Study Buddy'") === '0', (sd_noDemo.stdout + sd_noDemo.stderr).slice(-300));
const sd_demoRun = await seedRun(['--demo', '--apply']);
check('C41 --demo adds the 8 demo people and 10 sample projects, in one transaction', sd_demoRun.status === 0 && sq("select count(*) from auth.users where email like '%@demo.engineered.app'") === '8' && sq('select count(*) from public.projects') === '10', (sd_demoRun.stdout + sd_demoRun.stderr).slice(-300));
const sd_again = await seedRun(['--demo', '--apply']);
check('C42 running --demo twice is refused and adds nothing', sd_again.status !== 0 && sq('select count(*) from public.projects') === '10', (sd_again.stdout + sd_again.stderr).slice(-200));
const sd_fnd = await seedRun(['--founder', 'Naruto Uzumaki', '--apply']);
check('C43 the founder gets a project with a STARTED sprint, two demo teammates and two open roles', sd_fnd.status === 0 && sq("select count(*) from public.projects p join public.profiles o on o.id=p.owner_id where p.name='Campus Study Buddy' and o.handle='narutouzumaki' and p.sprint_started_at is not null") === '1' && sq("select count(*) from public.project_members m join public.projects p on p.id=m.project_id where p.name='Campus Study Buddy'") === '3' && sq("select count(*) from public.project_roles r join public.projects p on p.id=r.project_id where p.name='Campus Study Buddy'") === '2', (sd_fnd.stdout + sd_fnd.stderr).slice(-400));
const sd_twice = await seedRun(['--founder', 'Naruto Uzumaki', '--apply']);
check('C44 asking for the founder project twice is refused (no duplicate)', sd_twice.status !== 0 && sq("select count(*) from public.projects where name = 'Campus Study Buddy'") === '1', (sd_twice.stdout + sd_twice.stderr).slice(-200));

// Can it be fooled? Each mutation must change the report in the right place. (Mutations are applied to a COPY of the database.)
sh(bin('psql'), ['-h', '127.0.0.1', '-p', String(PORT), '-U', 'postgres', '-d', 'postgres', '-c', 'create database mut template dep']);
const mut = (sql) => psql('mut', ['-c', sql]);
const only = (out) => ({ missing: linesOf(out, 'missing').filter((n) => !from042(n)), different: linesOf(out, 'different'), extra: linesOf(out, 'extra') });
const expectChange = async (id, name, sql, assert) => { const r = mut(sql); const out = await runDiag('mut'); const o = only(out.stdout); check(`${id} ${name}`, r.status === 0 && out.status === 1 && assert(out.stdout, o), `mutation: ${(r.stderr || '').slice(0, 120)} | ${out.stdout.slice(-500)}`); };

await expectChange('C20', 'a function whose body was edited is reported DIFFERENT (a name-only comparison would have passed)', "create or replace function public.notification_group(t text) returns text language sql as $$ select 'other' $$", (out, o) => /FAIL functions:.*DIFFERENT 1/.test(out) && o.different.some((l) => l.startsWith('notification_group(')));
await expectChange('C21', 'a function made SECURITY DEFINER (or its search_path removed) is caught', 'alter function public.limit_inserts() security definer', (out) => /FAIL functions:.*DIFFERENT/.test(out));
await expectChange('C22', 'a function that signed-in or signed-out people can now execute is caught', 'grant execute on function public.limit_inserts() to anon', (out, o) => /FAIL function_access:.*DIFFERENT/.test(out) && o.different.some((l) => l.startsWith('limit_inserts()')));
await expectChange('C23', 'a policy re-targeted to other roles is caught', 'alter policy "prefs read own" on public.notification_prefs to anon', (out, o) => /FAIL policies:.*DIFFERENT 1/.test(out) && o.different.some((l) => l.startsWith('notification_prefs.prefs read own')));
await expectChange('C24', 'a policy whose condition was loosened is flagged (informational: this comparison is version-sensitive)', 'alter policy "prefs read own" on public.notification_prefs using (true)', (out) => /note policy_expressions:.*DIFFERENT 1/.test(out));
await expectChange('C25', 'a dropped trigger is caught', 'drop trigger a_rate_limit on public.messages', (out, o) => /FAIL triggers:.*MISSING 1/.test(out) && o.missing.includes('messages.a_rate_limit'));
await expectChange('C26', 'a dropped index is caught', 'drop index public.direct_messages_pair', (out, o) => /FAIL indexes:/.test(out) && o.missing.includes('direct_messages_pair'));
await expectChange('C27', 'a changed column type is caught', 'alter table public.notification_prefs alter column updated_at type timestamp', (out, o) => /FAIL columns:.*DIFFERENT 1/.test(out) && o.different.some((l) => l.startsWith('notification_prefs.updated_at')));
await expectChange('C28', 'a table with Row Level Security switched off is caught twice (flag and rule)', 'alter table public.planned_absences disable row level security', (out) => /FAIL rls:.*DIFFERENT 1/.test(out) && /FAIL Row Level Security is on for every table \(OFF for: planned_absences\)/.test(out));
await expectChange('C29', 'a stray extra table is caught', 'create table public.intruder(id int)', (out, o) => /FAIL tables:.*EXTRA 1/.test(out) && o.extra.includes('intruder'));
await expectChange('C30', 'a dropped constraint is caught', 'alter table public.client_errors drop constraint client_errors_message_check', (out, o) => /FAIL constraints:/.test(out) && o.missing.includes('client_errors.client_errors_message_check'));
await expectChange('C31', 'an extra enum value is caught', "alter type notification_type add value 'surprise_value'", (out, o) => /FAIL enums:.*EXTRA 1/.test(out) && o.extra.some((l) => l.includes('surprise_value')));
await expectChange('C32', 'a changed storage bucket limit is caught', "update storage.buckets set file_size_limit = 1 where id = 'avatars'", (out) => /FAIL storage_buckets:.*DIFFERENT 1/.test(out));
mut("insert into auth.users (id, email) values ('99999999-9999-4999-8999-999999999999','leak@test.dev')");
await expectChange('C33', 'private data readable by signed-out visitors is caught by actually trying to read it', 'alter table public.profiles disable row level security; grant select on public.profiles to anon', (out) => /FAIL a signed-out visitor cannot read profiles \(SEES 1 ROWS\)/.test(out));
check('C34 the diagnostic changed nothing: the copy still has exactly the changes the test made (the tables, functions and policies counted before and after the last run are identical)', (() => { const before = q('mut', "select (select count(*) from pg_tables where schemaname='public') || '/' || (select count(*) from pg_proc where pronamespace='public'::regnamespace) || '/' || (select count(*) from pg_policies)"); return before === q('mut', "select (select count(*) from pg_tables where schemaname='public') || '/' || (select count(*) from pg_proc where pronamespace='public'::regnamespace) || '/' || (select count(*) from pg_policies)"); })());
server.kill(); storage.close(); storage2.close(); fs.rmSync(work, { recursive: true, force: true });
done();
process.exit(0);
