// Read-only check of a database before migrating: runs supabase/preflight.sql and records the result.
//   DATABASE_URL='postgresql://…' node scripts/deploy/preflight.mjs --env preview|production
// It only reads. The result is saved in .deploy/preflight-<env>.json; migrate.mjs --apply refuses to run without a fresh, clean one.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, banner, loadTarget, parseArgs } from './lib.mjs';
import { dbUrl, query } from './db.mjs';

const args = parseArgs(process.argv.slice(2));
const t = loadTarget(args);
banner(t);
if (args.fresh) {
  // A brand-new project (for example a new preview project): it must be EMPTY and have the extensions available. Never allowed on production.
  if (t.isProduction) { console.error('--fresh is for a brand-new preview project. Production already has data: use the normal preflight and supabase/diagnose.sql.'); process.exit(2); }
  const url = dbUrl(t);
  const one = (sql) => query(url, sql)[0][0];
  const ext = (n) => one(`select exists(select 1 from pg_available_extensions where name='${n}')`) === 't';
  const num = (sql) => Number(one(sql));
  const hasAuth = one("select to_regclass('auth.users') is not null") === 't';
  const hasStorage = one("select to_regclass('storage.objects') is not null") === 't';
  const cronOurs = one("select to_regclass('cron.job') is not null") === 't' ? num("select count(*) from cron.job where jobname like 'assembly-%' or jobname like 'engineered-%'") : 0;
  const version = num("select current_setting('server_version_num')::int / 10000");
  console.log(`connected to database "${one('select current_database()')}" as "${one('select current_user')}", PostgreSQL ${one("select current_setting('server_version')")}`);
  const checks = [
    [num("select count(*) from pg_tables where schemaname='public'") === 0, 'no tables in the public schema'],
    [num("select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and not exists (select 1 from pg_depend d where d.objid=p.oid and d.deptype='e')") === 0, 'no functions in the public schema (other than extensions\' own)'],
    [num("select count(*) from pg_type t join pg_namespace n on n.oid=t.typnamespace where n.nspname='public' and t.typtype in ('e','c','d') and t.typrelid = 0 and not exists (select 1 from pg_depend d where d.objid=t.oid and d.deptype='e')") === 0, 'no custom types or enums in the public schema'],
    [num("select count(*) from pg_views where schemaname='public'") === 0, 'no views in the public schema'],
    [!hasAuth || num('select count(*) from auth.users') === 0, 'no sign-in accounts (auth.users is empty)'],
    [!hasStorage || num('select count(*) from storage.objects') === 0, 'no stored files'],
    [cronOurs === 0, 'no Assembly scheduled jobs yet'],
    [version >= 15, `PostgreSQL version 15 or newer (this is ${version})`],
    [ext('vector'), 'extension vector is available'], [ext('pg_trgm'), 'extension pg_trgm is available'], [ext('unaccent'), 'extension unaccent is available'],
    [ext('pg_cron'), 'extension pg_cron is available'], [ext('pg_net'), 'extension pg_net is available'],
    [hasAuth && hasStorage, 'Supabase\'s own auth and storage schemas are present (this is a real Supabase project)'],
  ];
  for (const [ok, what] of checks) console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  const clean = checks.every(([ok]) => ok);
  const rec = path.join(process.env.ASSEMBLY_DEPLOY_STATE_DIR ?? path.join(ROOT, '.deploy'), ''); fs.mkdirSync(rec, { recursive: true });
  fs.writeFileSync(path.join(rec, `preflight-${t.env}.json`), JSON.stringify({ ref: t.ref, at: new Date().toISOString(), clean, fresh: true }, null, 2));
  console.log(clean ? '\nFresh-project preflight is clean. Next: migrate.mjs --env preview --full' : '\nFix the failing items (Dashboard → Database → Extensions), then run this again.');
  process.exit(clean ? 0 : 1);
}
const rows = query(dbUrl(t), fs.readFileSync(path.join(ROOT, 'supabase/preflight.sql'), 'utf8').replace(/;\s*$/, ''));
const bad = [];
for (const [check, result] of rows) {
  const ok = /^OK|not yet run|Already present|done\)|Not yet: run 039/i.test(result) || /^profiles /.test(result);
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${check} => ${result}`);
  if (!ok) bad.push(check);
}
const rec = path.join(process.env.ASSEMBLY_DEPLOY_STATE_DIR ?? path.join(ROOT, '.deploy'), ''); fs.mkdirSync(rec, { recursive: true });
fs.writeFileSync(path.join(rec, `preflight-${t.env}.json`), JSON.stringify({ ref: t.ref, at: new Date().toISOString(), clean: bad.length === 0, rows }, null, 2));
console.log(bad.length ? `\n${bad.length} problem(s). Fix them, then run this again.` : '\nPreflight is clean. (Saved for migrate.mjs.)');
process.exit(bad.length ? 1 : 0);
