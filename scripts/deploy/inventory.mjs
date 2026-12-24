// The ONE definition of "what the database should contain", shared by the generator (which runs it on a database built from the migrations)
// and by diagnose.mjs (which runs it on the real database), so both sides are normalised identically.
//
// Each query returns one text column. A line is "<key> @@ <value>": the key says WHICH object, the value fixes WHAT it is (a column's type,
// a function's exact body hash and security settings, a policy's roles, ...). A changed value is reported as DIFFERENT, not as a match.
// strict:false items are compared but only reported as notes, because PostgreSQL deparses expressions slightly differently between major versions.
const S = ' @@ ';
const pub = "n.nspname = 'public'";

export const INVENTORY = {
  tables: { sql: "select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where " + pub + " and c.relkind in ('r','p')", strict: true },
  columns: { sql: `select c.relname||'.'||a.attname||'${S}'||format_type(a.atttypid, a.atttypmod)||' '||(case when a.attnotnull then 'NOT NULL' else 'null' end)||(case when a.attgenerated <> '' then ' GENERATED' else '' end) from pg_attribute a join pg_class c on c.oid=a.attrelid join pg_namespace n on n.oid=c.relnamespace where ${pub} and c.relkind in ('r','p') and a.attnum > 0 and not a.attisdropped`, strict: true },
  rls: { sql: `select c.relname||'${S}rls='||c.relrowsecurity||' force='||c.relforcerowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace where ${pub} and c.relkind in ('r','p')`, strict: true },
  functions: { sql: `select p.proname||'('||pg_get_function_identity_arguments(p.oid)||')${S}'||md5(p.prosrc)||' definer='||p.prosecdef||' vol='||p.provolatile::text||' config='||coalesce(array_to_string(p.proconfig, ','), '')||' returns='||p.prorettype::regtype::text from pg_proc p join pg_namespace n on n.oid=p.pronamespace where ${pub} and p.prokind='f' and not exists (select 1 from pg_depend d where d.objid=p.oid and d.deptype='e')`, strict: true },
  function_access: { sql: `select p.proname||'('||pg_get_function_identity_arguments(p.oid)||')${S}anon='||has_function_privilege('anon', p.oid, 'execute')||' authenticated='||has_function_privilege('authenticated', p.oid, 'execute') from pg_proc p join pg_namespace n on n.oid=p.pronamespace where ${pub} and p.prokind='f' and not exists (select 1 from pg_depend d where d.objid=p.oid and d.deptype='e')`, strict: true },
  triggers: { sql: `select c.relname||'.'||t.tgname||'${S}'||(case when t.tgtype & 64 <> 0 then 'INSTEAD' when t.tgtype & 2 <> 0 then 'BEFORE' else 'AFTER' end)||' '||concat_ws(',', case when t.tgtype & 4 <> 0 then 'INSERT' end, case when t.tgtype & 8 <> 0 then 'DELETE' end, case when t.tgtype & 16 <> 0 then 'UPDATE' end, case when t.tgtype & 32 <> 0 then 'TRUNCATE' end)||(case when t.tgtype & 1 <> 0 then ' ROW' else ' STATEMENT' end)||' -> '||p.proname||' enabled='||t.tgenabled::text from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace join pg_proc p on p.oid=t.tgfoid where ${pub} and not t.tgisinternal`, strict: true },
  policies: { sql: "select tablename||'.'||policyname||'" + S + "'||permissive||' for '||cmd||' to '||array_to_string(roles, ',') from pg_policies where schemaname='public'", strict: true },
  policy_expressions: { sql: "select tablename||'.'||policyname||'" + S + "'||md5(coalesce(qual,'')||'|'||coalesce(with_check,'')) from pg_policies where schemaname='public'", strict: false },
  indexes: { sql: "select indexname||'" + S + "on '||tablename from pg_indexes where schemaname='public'", strict: true },
  index_definitions: { sql: "select indexname||'" + S + "'||md5(regexp_replace(indexdef, '\\s+', ' ', 'g')) from pg_indexes where schemaname='public'", strict: false },
  constraints: { sql: `select c.relname||'.'||k.conname||'${S}'||k.contype::text from pg_constraint k join pg_class c on c.oid=k.conrelid join pg_namespace n on n.oid=c.relnamespace where ${pub} and k.contype <> 'n'`, strict: true },
  enums: { sql: "select t.typname||'.'||e.enumlabel||'" + S + "enum value' from pg_enum e join pg_type t on t.oid=e.enumtypid join pg_namespace n on n.oid=t.typnamespace where " + pub, strict: true },
  storage_buckets: { sql: "select id||'" + S + "public='||public||' limit='||coalesce(file_size_limit::text,'none')||' types='||coalesce(array_to_string(allowed_mime_types, ','),'any') from storage.buckets", strict: true },
  storage_policies: { sql: "select policyname||'" + S + "'||cmd||' to '||array_to_string(roles, ',') from pg_policies where schemaname='storage' and tablename='objects'", strict: true },
  realtime_tables: { sql: "select tablename from pg_publication_tables where pubname='supabase_realtime' and schemaname='public'", strict: true },
};

/** Scheduled-job names the migrations create (read from the migration files themselves, so this cannot go stale). */
export const cronJobsFrom = (texts) => [...new Set(texts.flatMap((t) => [...t.matchAll(/cron\.schedule\(\s*'([^']+)'/g)].map((m) => m[1])))].sort();
export const KEY = (line) => line.split(S)[0];
