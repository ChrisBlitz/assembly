-- Read-only pre-flight for migrations 038–049. Paste into Supabase → SQL Editor and run. It changes nothing.
-- Every row should say OK. Anything else says what to do first.

select 'Migration 037 is applied (required before 038)' as check,
       case when to_regclass('public.project_events') is not null then 'OK' else 'MISSING: run 037 first' end as result
union all
select 'Notification enum has sprint_ended (039 must have been run alone before 040)',
       case when exists (select 1 from pg_enum e join pg_type t on t.oid = e.enumtypid where t.typname = 'notification_type' and e.enumlabel = 'sprint_ended')
            then 'OK (039 done)' else 'Not yet: run 039 on its own, then 040' end
union all
select 'Extension available: vector (042)',   case when exists (select 1 from pg_available_extensions where name = 'vector')  then 'OK' else 'MISSING: enable pgvector in Dashboard → Database → Extensions' end
union all
select 'Extension available: pg_trgm (043)', case when exists (select 1 from pg_available_extensions where name = 'pg_trgm') then 'OK' else 'MISSING' end
union all
select 'Extension available: unaccent (043)', case when exists (select 1 from pg_available_extensions where name = 'unaccent') then 'OK' else 'MISSING' end
union all
select 'Extension available: pg_cron (040, sweeps, reminders)', case when exists (select 1 from pg_available_extensions where name = 'pg_cron') then 'OK' else 'MISSING: enable pg_cron (040 still runs and tells you what to schedule)' end
union all
select 'Extension available: pg_net (push, embedding sweep)', case when exists (select 1 from pg_available_extensions where name = 'pg_net') then 'OK' else 'MISSING: push alerts stay in-app only' end
union all
select 'Objects from 041–048 not yet created (expected before running)',
       case when to_regclass('public.discovery_events') is null and to_regclass('public.notification_prefs') is null and to_regproc('public.limit_inserts') is null and to_regclass('public.client_errors') is null
            then 'OK (not yet run)' else 'Already present: some of 041–048 was run before. Safe to re-run; check_migrations.sql shows which.' end
union all
select 'Objects from 049 not yet created (expected before running 049)',
       case when to_regclass('public.internal_email_rules') is null and to_regproc('public.account_kind') is null then 'OK (049 not yet run)' else 'Already present: 049 was run before. Safe to re-run.' end
union all
select 'Row counts, for your before/after comparison',
       'profiles ' || (select count(*) from public.profiles) || ', projects ' || (select count(*) from public.projects)
       || ', applications ' || (select count(*) from public.applications) || ', pulse_checkins ' || (select count(*) from public.pulse_checkins)
order by 1;
