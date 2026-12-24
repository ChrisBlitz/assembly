-- PROPOSED migration 052b (PRD v4 audit finding B4, OPTIONAL, apply only after 052). NOT applied anywhere.
--
-- Removes select/insert/update/delete from `authenticated` on a table where NO policy allows that command for signed-in people.
-- Row-level security already refuses these commands, so nothing a person can do changes. What changes is HOW the refusal looks:
-- today such an UPDATE or DELETE through the API succeeds with "0 rows changed"; afterwards it fails with "permission denied" (HTTP 403).
-- The web app never issues such a command (checked against every `.from()` call in the source), but existing database tests assert
-- the "0 rows" form for "no update policy" cases (the first one hit: security.test 'applicant cannot self-accept') and would have to be
-- changed to accept either refusal. That is why this step is
-- separate: it is hygiene (a future permissive policy could not silently re-enable a right that was never meant to exist), not a fix.
-- On production it would remove: 12 delete, 9 insert and 18 update rights, on tables that have no matching policy.
-- Safe to re-run. Rollback: `grant all on all tables in schema public to authenticated;` (restores Supabase's default).

-- Signed-in people: a command with no policy is already refused, so remove the unusable right
do $$
declare r record;
begin
  for r in
    select c.relname as t, v.p as p
      from pg_class c
      cross join (values ('select'), ('insert'), ('update'), ('delete')) v(p)
     where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
       and has_table_privilege('authenticated', c.oid, v.p)
       and not exists (
         select 1 from pg_policies pol
          where pol.schemaname = 'public' and pol.tablename = c.relname
            and (pol.cmd = 'ALL' or lower(pol.cmd) = v.p)
            and pol.roles && array['authenticated', 'public']::name[])
  loop
    execute format('revoke %s on table public.%I from authenticated', r.p, r.t);
  end loop;
end $$;

