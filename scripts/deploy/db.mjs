// Runs SQL against a database with psql. Refuses a DATABASE_URL that does not belong to the chosen environment.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { buildDatabaseUrl, collectPassword, databaseUrlProblem, pgEnv, poolerHostProblem, psqlArgs } from './lib.mjs';

// psql is found on PATH, or inside $PG_BIN (for example Postgres.app: /Applications/Postgres.app/Contents/Versions/latest/bin).
const PSQL = process.env.PG_BIN ? path.join(process.env.PG_BIN, 'psql') : 'psql';

export function psqlAvailable() { return spawnSync(PSQL, ['--version'], { encoding: 'utf8' }).status === 0; }

// Asks on the real terminal (/dev/tty). Returns null when there is no terminal to ask on, '' for an empty answer.
const TTY_READ = (flags) => `exec 3</dev/tty 2>/dev/null || exit 3; read ${flags} -p "$1" v <&3; echo >&2; printf %s "$v"`;
function ask(question, hidden) {
  const r = spawnSync('bash', ['-c', TTY_READ(hidden ? '-rs' : '-r'), 'ask', question], { stdio: ['inherit', 'pipe', 'inherit'], encoding: 'utf8' });
  if (r.status === 3) return null;
  return r.status === 0 ? r.stdout : '';
}

/**
 * The database address for this run. Preferred: DATABASE_URL if you set it. Otherwise the script builds the session-pooler address itself
 * from this environment's public settings and asks you for ONLY the database password (hidden, re-asked if it looks wrong). The password
 * is kept in memory for this run and is never written anywhere.
 */
function obtainUrl(target) {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  let host = target.config.SUPABASE_POOLER_HOST;
  if (!host) {
    const typed = ask('The pooler server name (Dashboard → Connect → Session pooler, like aws-0-us-east-2.pooler.supabase.com): ', false);
    host = (typed ?? '').trim();
    const bad = typed === null ? 'No terminal to ask on. Set SUPABASE_POOLER_HOST in the settings file, or DATABASE_URL for this run.' : poolerHostProblem(host);
    if (bad) { console.error(bad); process.exit(2); }
  }
  console.log(`Connecting to project ${target.ref} through ${host}`);
  const got = collectPassword((q) => ask(q.replace('Database password', `Database password for ${target.env.toUpperCase()}`), true), console.log);
  if (got.error) { console.error(got.error); process.exit(2); }
  return buildDatabaseUrl({ ref: target.ref, host, password: got.password });
}

export const dbObtain = obtainUrl;

export function dbUrl(target) {
  const url = obtainUrl(target);
  const problem = databaseUrlProblem(url, target.config, target.other);
  if (problem) { console.error(problem); process.exit(2); }
  if (!psqlAvailable()) { console.error('psql was not found. Install the PostgreSQL tools (Postgres.app is fine), then run again with PG_BIN=/Applications/Postgres.app/Contents/Versions/latest/bin in front of the command.'); process.exit(2); }
  return url;
}

/** Runs a file (each call is its own session; the migration files hold no BEGIN/COMMIT, so each file is one go). */
export function runFile(url, file, extra = []) {
  return spawnSync(PSQL, psqlArgs(url, ['-v', 'ON_ERROR_STOP=1', '-X', '-q', ...extra, '-f', file]), { encoding: 'utf8', env: pgEnv(url) });
}
/** PostgreSQL prints type names, index definitions and expressions differently depending on the session's search_path (`vector` or
 * `extensions.vector`). Comparing definitions must not depend on it, so inventory queries run with only pg_catalog on the path:
 * every non-built-in name is then always schema-qualified, here and when the expected inventory is generated. */
export const PIN_SEARCH_PATH = 'SET search_path = pg_catalog';
/** Runs a query and returns rows as arrays of text (tuples only, pipe separated). */
/** (The Supabase pooler ignores read-only options sent at connection start, so the session is also switched to read-only with its own first statement, in the same connection.)
 * `readOnly: true` makes the DATABASE refuse every write in this session (default_transaction_read_only), not just this script. */
export function query(url, sql, { readOnly = false, sep = '|', pinSearchPath = false } = {}) {
  const r = spawnSync(PSQL, psqlArgs(url, ['-v', 'ON_ERROR_STOP=1', '-X', '-q', '-A', '-t', '-F', sep, ...(readOnly ? ['-c', 'SET SESSION CHARACTERISTICS AS TRANSACTION READ ONLY'] : []), ...(pinSearchPath ? ['-c', PIN_SEARCH_PATH] : []), '-c', sql]), { encoding: 'utf8', env: pgEnv(url, { readOnly }) });
  if (r.status !== 0) throw new Error((r.stderr || 'psql failed').trim());
  return r.stdout.split('\n').filter(Boolean).map((l) => l.split(sep));
}
