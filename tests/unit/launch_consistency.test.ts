// Keeps the deployment files in step with the migrations, so a new migration can't be forgotten in a script or a guide.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const read = (p: string) => fs.readFileSync(p, 'utf8');
const migrations = fs.readdirSync('supabase/migrations').filter((f) => /^\d{3}_.*\.sql$/.test(f)).sort();
const latest = migrations[migrations.length - 1].slice(0, 3);
const FIRST_PENDING = '038';
const pending = migrations.filter((f) => f.slice(0, 3) >= FIRST_PENDING);

test('the latest migration is 049 (update this test and the guides when a new one is added)', () => assert.equal(latest, '049'));

test('check_migrations.sql has a row for every migration from 038 on, with a real object check', () => {
  const sql = read('supabase/check_migrations.sql');
  for (const f of pending) assert.ok(sql.includes(`'${f}'`), `${f} missing from check_migrations.sql`);
});

test('preflight.sql is for the same range and checks the objects the last migrations create', () => {
  const sql = read('supabase/preflight.sql');
  assert.ok(sql.includes(`038–${latest}`), 'range in the header');
  for (const needle of ['discovery_events', 'notification_prefs', 'limit_inserts', 'client_errors', 'sprint_ended', "'vector'", "'pg_trgm'", "'unaccent'", "'pg_cron'", "'pg_net'", 'project_events']) assert.ok(sql.includes(needle), needle);
});

test('migrate.mjs plans exactly 038 to the latest, in order, with 039 called out', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cfg-'));
  const w = (f: string, c: Record<string, string>) => fs.writeFileSync(path.join(dir, f), Object.entries(c).map(([k, v]) => `${k}=${v}`).join('\n'));
  w('preview.env', { SUPABASE_PROJECT_REF: 'abcdefghijklmnopqrst', SUPABASE_URL: 'https://abcdefghijklmnopqrst.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_x', SITE_URL: 'https://p.example.vercel.app', ALLOWED_ORIGINS: 'https://p.example.vercel.app' });
  const r = spawnSync(process.execPath, ['scripts/deploy/migrate.mjs', '--env', 'preview'], { encoding: 'utf8', env: { ...process.env, ASSEMBLY_DEPLOY_DIR: dir } });
  assert.equal(r.status, 0, r.stderr);
  const planned = [...r.stdout.matchAll(/^\s+(\d{3})\s+\d{3}_/gm)].map((m) => m[1]);
  assert.deepEqual(planned, pending.map((f) => f.slice(0, 3)));
  assert.match(r.stdout, /039[^\n]*ALONE/);
  const from = spawnSync(process.execPath, ['scripts/deploy/migrate.mjs', '--env', 'preview', '--from', '046'], { encoding: 'utf8', env: { ...process.env, ASSEMBLY_DEPLOY_DIR: dir } });
  assert.deepEqual([...from.stdout.matchAll(/^\s+(\d{3})\s+\d{3}_/gm)].map((m) => m[1]), ['046', '047', '048', '049']);
});

test('the rollback covers every migration from 041 on that adds objects (047 and 048 included), and 049 has its own', () => {
  const r49 = read('supabase/rollback_049.sql');
  for (const obj of ['internal_email_rules', 'account_kind', 'set_account_kind', 'recommendation_report_by_scoring', 'scoring_version', 'ranked_with', 'source_scoring_version']) assert.ok(r49.includes(obj), `rollback_049 covers ${obj}`);
  const sql = read('supabase/rollback_041_048.sql');
  for (const n of ['048', '047', '046', '045', '044', '043', '042', '041', '040']) assert.ok(sql.includes(`═ ${n} ·`) || sql.includes(`═════════ ${n} ·`) || new RegExp(`${n} ·`).test(sql), `section ${n}`);
  for (const obj of ['client_errors', 'admin_list_client_errors', 'prune_client_errors', 'limit_inserts', 'a_rate_limit']) assert.ok(sql.includes(obj), obj);
  assert.ok(!fs.existsSync('supabase/rollback_041_047.sql'), 'the old rollback file name must be gone');
});

test('the guides agree: the range, the order, the rollback file, and no stale "latest is 046/047" wording', () => {
  const guides = ['docs/DEPLOY.md', 'docs/BETA.md', 'docs/PRODUCTION_READINESS.md', 'docs/LAUNCH_SETUP.md', 'docs/PRD.md', 'docs/PRODUCT_REVIEW.md'].map((p) => [p, read(p)] as const);
  for (const [p, t] of guides) {
    assert.ok(!/(038|041)[–-]04[0-7]\b/.test(t), `${p} still mentions a range that stops before 048`);
    assert.ok(!/rollback_041_04[0-7]/.test(t), `${p} names an old rollback file`);
    assert.ok(!/037→04[0-7]/.test(t), `${p}: upgrade range`);
  }
  const order = /`038`, then \*\*`039` on its own\*\*, then `040`, `041`, `042`, `043`, `044`, `045`, `046`, `047`, `048`/;
  assert.match(read('docs/PRODUCTION_READINESS.md'), order);
  assert.match(read('docs/DEPLOY.md'), /038 → 039 \(alone\) → 040 → … → 048/);
  assert.match(read('docs/BETA.md'), /Migrations 038–048 applied/);
  assert.match(read('docs/LAUNCH_SETUP.md'), /`041` … `048`/);
});

test('the preview and production examples have the same settings, and production sets nothing that only previews should', () => {
  const keys = (p: string) => read(p).split('\n').filter((l) => /^[A-Z_]+=/.test(l)).map((l) => l.split('=')[0]);
  const live = (p: string) => read(p).split('\n').filter((l) => /^[A-Z_]+=/.test(l)).map((l) => l.split('=')[0]);
  const prod = live('deploy/production.env.example'), prev = live('deploy/preview.env.example');
  for (const k of prod) assert.ok(prev.includes(k), `${k} is in production but not preview`);
  for (const k of ['SUPABASE_PROJECT_REF', 'SUPABASE_URL', 'SUPABASE_PUBLISHABLE_KEY', 'SITE_URL', 'ALLOWED_ORIGINS']) assert.ok(prod.includes(k) && prev.includes(k), k);
  assert.ok(!prod.includes('ALLOW_LOCALHOST') && !prod.includes('ALLOWED_ORIGIN_PATTERNS'));
  assert.ok(keys('deploy/preview.env.example').length >= 5);
});

test('every environment variable and secret the guides tell you to set is one the code reads', () => {
  const code = ['supabase/functions/_shared/http.ts', 'supabase/functions/_shared/origins.ts', 'src/lib/supabase.ts', 'src/lib/errorReport.web.ts'].map(read).join('\n');
  for (const name of ['ALLOWED_ORIGINS', 'ALLOWED_ORIGIN_PATTERNS', 'ALLOW_LOCALHOST', 'EMBED_SWEEP_SECRET', 'GITHUB_TOKEN', 'GITHUB_API_BASE', 'EXPO_PUBLIC_SUPABASE_URL', 'EXPO_PUBLIC_SUPABASE_KEY']) assert.ok(code.includes(name), `${name} is not read by the code`);
  const deploy = read('docs/DEPLOY.md');
  for (const name of ['ALLOWED_ORIGINS', 'GITHUB_TOKEN', 'EMBED_SWEEP_SECRET', 'EXPO_PUBLIC_SUPABASE_URL', 'EXPO_PUBLIC_SUPABASE_KEY']) assert.ok(deploy.includes(name), `${name} missing from DEPLOY.md`);
});

test('migrate.mjs --full (a brand-new preview project) plans every migration except the demo seed, and is refused on production', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cfg-full-'));
  const w = (f: string, c: Record<string, string>) => fs.writeFileSync(path.join(dir, f), Object.entries(c).map(([k, v]) => `${k}=${v}`).join('\n'));
  w('preview.env', { SUPABASE_PROJECT_REF: 'abcdefghijklmnopqrst', SUPABASE_URL: 'https://abcdefghijklmnopqrst.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_x', SITE_URL: 'https://p.example.vercel.app', ALLOWED_ORIGINS: 'https://p.example.vercel.app' });
  w('production.env', { SUPABASE_PROJECT_REF: 'zyxwvutsrqponmlkjihg', SUPABASE_URL: 'https://zyxwvutsrqponmlkjihg.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_y', SITE_URL: 'https://app.example.com', ALLOWED_ORIGINS: 'https://app.example.com' });
  const env = { ...process.env, ASSEMBLY_DEPLOY_DIR: dir };
  const all = migrations.filter((f) => !f.startsWith('003')).map((f) => f.slice(0, 3));
  const plan = (extra: string[]) => spawnSync(process.execPath, ['scripts/deploy/migrate.mjs', '--env', 'preview', '--full', ...extra], { encoding: 'utf8', env });
  assert.deepEqual([...plan([]).stdout.matchAll(/^\s+(\d{3})\s+\d{3}_/gm)].map((m) => m[1]), all);
  assert.ok([...plan(['--with-seed']).stdout.matchAll(/^\s+(\d{3})\s+\d{3}_/gm)].some((m) => m[1] === '003'));
  const prod = spawnSync(process.execPath, ['scripts/deploy/migrate.mjs', '--env', 'production', '--full'], { encoding: 'utf8', env });
  assert.equal(prod.status, 2); assert.match(prod.stderr, /never production/);
  const noPre = spawnSync(process.execPath, ['scripts/deploy/migrate.mjs', '--env', 'preview', '--full', '--apply'], { encoding: 'utf8', env: { ...env, DATABASE_URL: '' } });
  assert.notEqual(noPre.status, 0);
  const freshOnProd = spawnSync(process.execPath, ['scripts/deploy/preflight.mjs', '--env', 'production', '--fresh'], { encoding: 'utf8', env });
  assert.equal(freshOnProd.status, 2); assert.match(freshOnProd.stderr, /brand-new preview/);
});

test('the recovery and migration-state guides exist, point at tools that exist, and the diagnostic covers the whole range', () => {
  for (const f of ['docs/RECOVERY.md', 'docs/MIGRATION_STATE.md', 'scripts/backup/backup.mjs', 'scripts/backup/verify.mjs', 'scripts/backup/restore.mjs', 'supabase/diagnose.sql']) assert.ok(fs.existsSync(f), f);
  const rec = read('docs/RECOVERY.md');
  for (const needle of ['scripts/backup/backup.mjs', 'verify.mjs', 'restore.mjs', 'rollback_041_048.sql', 'NOT-INCLUDED', 'Session pooler']) assert.ok(rec.includes(needle), needle);
  const diag = read('supabase/diagnose.sql');
  for (const m of pending) assert.ok(diag.includes(`'${m.slice(0, 3)}'`), `diagnose.sql lacks ${m}`);
  for (const needle of ['SUMMARY', 'MISSING', 'FUNCTION', 'NOT APPLIED', 'PARTIAL', 'APPLIED']) assert.ok(diag.includes(needle), needle);
  assert.ok(/backups\//.test(read('.gitignore')) && /\.deploy\//.test(read('.gitignore')), 'backups and deploy state must be git-ignored');
});
