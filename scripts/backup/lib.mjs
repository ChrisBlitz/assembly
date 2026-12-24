// Shared helpers for backup and restore. Everything here is local: it never uploads a backup anywhere.
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, banner, databaseUrlProblem, loadTarget, parseArgs, pgEnv, psqlArgs } from '../deploy/lib.mjs';
import { dbObtain } from '../deploy/db.mjs';
export { pgEnv, psqlArgs };

export { ROOT, banner, loadTarget, parseArgs };
export const BACKUPS = process.env.ASSEMBLY_BACKUP_DIR ?? path.join(ROOT, 'backups');

/** Finds a PostgreSQL client tool on PATH, or inside $PG_BIN (a folder that holds pg_dump, psql, pg_restore). */
export function tool(name) {
  const candidates = [process.env.PG_BIN ? path.join(process.env.PG_BIN, name) : null, name].filter(Boolean);
  for (const c of candidates) if (spawnSync(c, ['--version'], { encoding: 'utf8' }).status === 0) return c;
  console.error(`${name} was not found. Install the PostgreSQL client tools (macOS: brew install libpq && brew link --force libpq), or set PG_BIN=/folder/with/${name}.`);
  process.exit(2);
}

/** The database URL for this environment: must name this project and not the other one. */
export function databaseUrl(target) {
  const url = dbObtain(target);
  const problem = databaseUrlProblem(url, target.config, target.other);
  if (problem) { console.error(problem); process.exit(2); }
  return url;
}

export function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 1024 * 1024 * 512, ...opts });
  if (r.status !== 0) throw new Error(`${path.basename(cmd)} failed: ${(r.stderr || r.stdout || '').trim().split('\n').slice(-3).join(' | ')}`);
  return r.stdout;
}

/** Runs one query and returns rows as arrays of text. */
export function rows(psql, url, sql) {
  return run(psql, psqlArgs(url, ['-X', '-A', '-t', '-F', '\t', '-v', 'ON_ERROR_STOP=1', '-c', sql]), { env: pgEnv(url) }).split('\n').filter(Boolean).map((l) => l.split('\t'));
}

export const sha256 = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

/** A new, private (owner-only) folder for one backup. */
export function newBackupDir(env) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const dir = path.join(BACKUPS, `${env}-${stamp}`);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  fs.chmodSync(BACKUPS, 0o700);
  return dir;
}

export const readManifest = (dir) => JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));

/** Tables whose rows we count and compare after a restore. */
export const COUNT_TABLES = ['public.profiles', 'public.projects', 'public.project_roles', 'public.project_members', 'public.applications', 'public.milestones', 'public.tasks', 'public.pulse_checkins', 'public.messages', 'public.direct_messages', 'public.notifications', 'public.project_updates', 'auth.users', 'auth.identities'];
