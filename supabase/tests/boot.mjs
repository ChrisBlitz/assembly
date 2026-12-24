import { PGlite } from '@electric-sql/pglite';
import { vector } from '@electric-sql/pglite-pgvector';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { unaccent } from '@electric-sql/pglite/contrib/unaccent';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
// Runs the REAL migrations, in order, on an isolated in-memory Postgres (PGlite). Supabase's auth/storage schemas are stubbed.
// Nothing here touches your Supabase project.
const MIG = fileURLToPath(new URL('../migrations/', import.meta.url));

/** The minimal Supabase environment (roles, auth and storage schemas) the migrations expect. Shared with the backup/restore test. */
export const STUB_SQL = `
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create schema auth; create schema storage; create schema extensions;
    create function extensions.crypt(a text, b text) returns text language sql as $$ select a $$;
    create function extensions.gen_salt(t text) returns text language sql as $$ select 'salt' $$;
    create table auth.users (id uuid primary key, instance_id uuid, aud text, role text, email text, encrypted_password text, email_confirmed_at timestamptz, raw_user_meta_data jsonb default '{}', raw_app_meta_data jsonb default '{}', created_at timestamptz default now(), updated_at timestamptz default now(), confirmation_token text, recovery_token text, email_change text, email_change_token_new text);
    create table auth.identities (id uuid primary key default gen_random_uuid(), user_id uuid references auth.users (id) on delete cascade, provider text not null, provider_id text not null, identity_data jsonb default '{}', created_at timestamptz default now(), unique (provider, provider_id));
    create function auth.uid() returns uuid language sql stable as $$
      select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''), (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'))::uuid $$;
    create function auth.role() returns text language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), 'anon') $$;
    create table storage.buckets (id text primary key, name text, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid, owner_id text, metadata jsonb, created_at timestamptz default now());
    alter table storage.objects enable row level security;
    create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
    create publication supabase_realtime;
    grant usage on schema public, auth, storage, extensions to anon, authenticated, service_role;
    grant execute on function auth.uid(), auth.role(), storage.foldername(text) to anon, authenticated, service_role;
    grant all on all tables in schema storage to anon, authenticated, service_role;
    -- what Supabase does for every object created in public
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
    alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
  `;

export async function boot({ verbose = true } = {}) {
  const db = new PGlite({ extensions: { vector, pg_trgm, unaccent } });
  // ── Minimal Supabase environment ──
  await db.exec(STUB_SQL);
  const files = fs.readdirSync(MIG).filter((f) => f.endsWith('.sql') && !(process.env.SKIP_SEED && f.startsWith('003')) && !(process.env.UPTO && f.slice(0,3) > process.env.UPTO) && !(process.env.SKIP_017 && f.startsWith('017'))).sort();
  const failed = [];
  for (const f of files) {
    try { await db.exec(fs.readFileSync(MIG + f, 'utf8').replace(/create extension[^;]*pgcrypto[^;]*;/gi, '')); if (verbose) console.log('ok  ', f); }
    catch (e) { failed.push(f); console.log('FAIL', f, '→', String(e.message).split('\n')[0]); }
  }
  // Optional: apply extra SQL after the migrations (a proposed migration, to run the whole suite against it). Not set by default.
  for (const f of (process.env.ASSEMBLY_EXTRA_SQL ?? '').split(',').filter(Boolean)) {
    try { await db.exec(fs.readFileSync(f, 'utf8')); if (verbose) console.log('ok  (extra)', f); } catch (e) { failed.push(f); console.log('FAIL (extra)', f, '→', String(e.message).split('\n')[0]); }
  }
  return { db, failed };
}
