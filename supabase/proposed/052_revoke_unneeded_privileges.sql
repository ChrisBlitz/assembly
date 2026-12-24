-- PROPOSED migration 052 (PRD v4 audit finding B4). NOT applied to preview or production; not part of the numbered migration set yet.
--
-- Problem: Supabase gives every new table in `public` full rights (select, insert, update, delete, truncate, references, trigger) for
-- BOTH `anon` (signed-out visitors) and `authenticated` (signed-in people). Row-level security is the only thing that stops them, and
-- it does (verified live: a signed-out visitor reads no row and writes none). But (a) TRUNCATE, REFERENCES and TRIGGER are not governed
-- by row-level security at all, and (b) one careless policy added in a future migration would instantly become a data leak, because
-- the underlying right already exists. Migration 051 already did this for `feedback`; this does it for every table.
--
-- What it changes (and why each is safe, from reading all 51 migrations, every policy and every `.from()` call in the app):
--   (A third, optional step, removing signed-in rights that no policy can use, is in 052b: it changes how some refusals look, see there.)
--   1. `anon`: all rights on every table and sequence in `public`. No policy on any public table applies to `anon`, and the app never
--      reads or writes a table while signed out (signed-out screens call only the auth API and the public settings).
--   2. `authenticated`: TRUNCATE, REFERENCES and TRIGGER on every table. Nothing in the app, a trigger or a function uses them
--      (triggers and RI checks run as the table owner; the app never truncates).
-- What it does NOT change: `service_role`, the table owner, function EXECUTE rights, sequences for `authenticated` (inserts with
-- generated ids need them), the `auth` and `storage` schemas, policies, data, or any right that a policy relies on.
--
-- After it: a NEW table created in `public` still receives Supabase's default grants (this migration does not change default
-- privileges), so new migrations keep working as before. See the optional block at the end.
--
-- Safe to re-run. Rollback is at the bottom.

-- 1. Signed-out visitors
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;

-- 2. Signed-in people: rights that no feature can use
revoke truncate, references, trigger on all tables in schema public from authenticated;

-- ───────────────────────── OPTIONAL, separate decision (not part of the steps above) ─────────────────────────
-- Make FUTURE tables private by default too. Every future migration that adds a table must then grant what it needs, for example
--   grant select, insert, update, delete on public.new_table to authenticated;
-- or the table will exist but be unusable by the app until someone notices. Apply only together with that rule in the migration checklist.
--   alter default privileges for role postgres in schema public revoke all on tables from anon;
--   alter default privileges for role postgres in schema public revoke truncate, references, trigger on tables from authenticated;
--   alter default privileges for role postgres in schema public revoke all on sequences from anon;

-- ───────────────────────── ROLLBACK (restores Supabase's default rights) ─────────────────────────
--   grant all on all tables in schema public to anon, authenticated;
--   grant all on all sequences in schema public to anon, authenticated;
