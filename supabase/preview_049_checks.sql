-- Checks for migration 049, to run in the SUPABASE SQL EDITOR OF THE PREVIEW PROJECT after applying 049. Run each part on its own.
-- Part A only reads. Part B changes things inside a transaction and ALWAYS rolls them back (it ends by raising an error on purpose,
-- and the error text is the report). Part C only reads. Nothing here keeps any change.

-- ═════════ PART A · is 049 in place? (read-only) ═════════
select check_name, result from (
  select 1 as n, 'four new columns exist (events: scoring_version, ranked_with; applications: source_scoring_version, source_ranked_with)' as check_name,
         case when (select count(*) from information_schema.columns where table_schema = 'public'
                    and ((table_name = 'discovery_events' and column_name in ('scoring_version', 'ranked_with'))
                      or (table_name = 'applications' and column_name in ('source_scoring_version', 'source_ranked_with')))) = 4 then 'PASS' else 'FAIL' end as result
  union all select 2, 'internal_email_rules table exists, with row security on and no policies',
         case when exists (select 1 from pg_class c where c.oid = to_regclass('public.internal_email_rules') and c.relrowsecurity) and not exists (select 1 from pg_policies where tablename = 'internal_email_rules') then 'PASS' else 'FAIL' end
  union all select 3, 'account_kind, set_account_kind and recommendation_report_by_scoring exist',
         case when (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname in ('account_kind', 'set_account_kind', 'recommendation_report_by_scoring')) = 3 then 'PASS' else 'FAIL' end
  union all select 4, 'signed-in and signed-out people cannot run account_kind, set_account_kind or the reports',
         case when not has_function_privilege('authenticated', 'public.account_kind(uuid)', 'execute') and not has_function_privilege('anon', 'public.account_kind(uuid)', 'execute')
                   and not has_function_privilege('authenticated', 'public.set_account_kind(uuid,text)', 'execute') and not has_function_privilege('authenticated', 'public.recommendation_report_by_scoring(integer)', 'execute')
                   and not has_function_privilege('anon', 'public.recommendation_report(integer)', 'execute') then 'PASS' else 'FAIL' end
  union all select 5, 'rec_variant_of: signed-in people may call it (it only answers for themselves); signed-out people may not',
         case when has_function_privilege('authenticated', 'public.rec_variant_of(uuid)', 'execute') and not has_function_privilege('anon', 'public.rec_variant_of(uuid)', 'execute') then 'PASS' else 'FAIL' end
  union all select 6, 'rec_variant_of is now a security-definer function that checks the caller',
         case when (select prosecdef and provolatile = 's' from pg_proc where proname = 'rec_variant_of' and pronamespace = 'public'::regnamespace) then 'PASS' else 'FAIL' end
  union all select 7, 'events written before 049 were not given a made-up version (count of old events with a version; expect 0 right after applying)',
         (select count(*)::text from public.discovery_events where scoring_version is not null)
  union all select 8, 'row counts, to compare with the preflight you ran before: profiles / projects / applications / events',
         (select count(*) from public.profiles) || ' / ' || (select count(*) from public.projects) || ' / ' || (select count(*) from public.applications) || ' / ' || (select count(*) from public.discovery_events)
) t order by n;

-- ═════════ PART B · privacy and test-account exclusion (rolled back; read the ERROR text) ═════════
-- Expected: an error that starts with "RESULT" and lists PASS for every line. That error is intentional: it makes the database undo everything.
do $$
declare a uuid; b uuid; r text := ''; v text; n_before bigint; n_after bigint;
begin
  select id into a from public.profiles order by created_at limit 1;
  select id into b from public.profiles where id <> a order by created_at limit 1;
  if a is null or b is null then raise exception 'RESULT: need at least two profiles on preview to run this part'; end if;

  -- signed in as person A
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', a::text, true);
  set local role authenticated;
  v := public.rec_variant_of(a);  r := r || case when v in ('control', 'embedding') then 'PASS' else 'FAIL' end || '  a signed-in person can read their own group' || E'\n';
  v := public.rec_variant_of(b);  r := r || case when v is null then 'PASS' else 'FAIL' end || '  ...but not another person''s (gets nothing)' || E'\n';
  v := public.my_rec_variant();   r := r || case when v is not distinct from (select public.rec_variant_of(a)) then 'PASS' else 'FAIL' end || '  my_rec_variant agrees' || E'\n';
  begin perform public.account_kind(a); r := r || E'FAIL  a signed-in person can read account kinds\n'; exception when insufficient_privilege then r := r || E'PASS  account_kind is closed to signed-in people\n'; end;
  begin perform public.set_account_kind(a, 'test'); r := r || E'FAIL  a signed-in person can change account kinds\n'; exception when insufficient_privilege then r := r || E'PASS  set_account_kind is closed to signed-in people\n'; end;
  begin perform 1 from public.internal_email_rules; r := r || E'FAIL  the email rules are readable by the app\n'; exception when insufficient_privilege then r := r || E'PASS  the email rules are closed to signed-in people\n'; end;
  reset role;

  -- signed out
  set local role anon;
  begin perform public.rec_variant_of(a); r := r || E'FAIL  a signed-out visitor can ask for a group\n'; exception when insufficient_privilege then r := r || E'PASS  a signed-out visitor is refused\n'; end;
  reset role;

  -- the editor can still look anyone up (this is how reports work), and the group is the stable one
  r := r || case when public.rec_variant_of(a) = (case when (('x' || substr(md5(a::text), 1, 8))::bit(32)::int & 1) = 0 then 'control' else 'embedding' end) then 'PASS' else 'FAIL' end || '  assignment is still the same stable 50/50 rule' || E'\n';

  -- test accounts leave the reports (everything below is undone)
  select coalesce(sum(impressions), 0) into n_before from public.recommendation_report(3650);
  perform public.set_account_kind(p.id, 'test') from public.profiles p;
  select coalesce(sum(impressions), 0) into n_after from public.recommendation_report(3650);
  r := r || case when n_after = 0 then 'PASS' else 'FAIL' end || '  with every account marked test, the report counts none (' || n_before || ' impressions counted before, ' || n_after || ' after)' || E'\n';
  r := r || case when public.account_kind(a) = 'test' then 'PASS' else 'FAIL' end || '  the flag is read back as "test"' || E'\n';

  raise exception E'RESULT (this error is on purpose; nothing was changed)\n%', r;
end $$;

-- ═════════ PART C · after you open Discover on the preview site while signed in (read-only) ═════════
-- Shows your newest events with the scoring version recorded. Replace nothing; it uses the newest events overall.
select e.created_at, e.kind, e.surface, e.rank, e.score, e.variant, e.scoring_version, e.ranked_with
from public.discovery_events e order by e.created_at desc limit 20;
-- Expect: new rows with scoring_version like 'w1:xxxxxxxx' and ranked_with 'weighted' (control group) or 'weighted'/'embedding' (embedding group).
-- Then: which scoring produced what (members only):
-- select * from public.recommendation_report_by_scoring(30);
