-- EMERGENCY ROLLBACK for migration 049 only (scoring version, account kinds, private experiment group). Do not run unless you have decided to undo it.
--
--  * It removes the account-kind tools (`internal_email_rules` and its rows, `account_kind`, `set_account_kind`) and the
--    by-scoring report, and puts the 041-048 versions of the guards, the reports and `rec_variant_of` back.
--  * It KEEPS the four columns 049 added (`discovery_events.scoring_version/ranked_with`, `applications.source_scoring_version/
--    source_ranked_with`) and their values: they are nullable and harmless, and dropping them would destroy real measurements.
--    It also keeps any `account_kind` flags in auth app metadata (harmless; nothing reads them once these functions are gone).
--  * WARNING: it restores the 048 definition of `rec_variant_of`, which lets any caller, signed in or not, read anyone's experiment
--    group. That is the privacy problem 049 fixed. Prefer fixing forward unless 049 itself is what is broken.
--  * Run it top to bottom in the SQL Editor. Safe to run twice. To go forward again, re-run 049 (it is written to be re-run).
-- Tested on a copy: supabase/tests/rollback.test.mjs.

drop function if exists public.recommendation_report_by_scoring(integer);
drop function if exists public.set_account_kind(uuid, text);
drop function if exists public.account_kind(uuid);
drop table if exists public.internal_email_rules;

-- the 041 reports (all accounts counted)
create or replace function public.recommendation_report(p_days int default 30)
returns table (variant text, surface text, people bigint, impressions bigint, opens bigint, applications bigint, open_rate numeric, apply_rate numeric)
language sql stable security definer set search_path = public as $$
  with imp as (
    select e.variant, e.surface, e.user_id, e.project_id, min(e.created_at) as seen
    from public.discovery_events e
    where e.kind = 'impression' and e.created_at >= now() - make_interval(days => p_days)
    group by 1, 2, 3, 4
  ), opened as (
    select distinct e.user_id, e.project_id, e.surface from public.discovery_events e
    where e.kind = 'open' and e.created_at >= now() - make_interval(days => p_days)
  ), applied as (
    select distinct i.variant, i.surface, i.user_id, i.project_id
    from imp i join public.applications a on a.applicant_id = i.user_id and a.project_id = i.project_id
      and a.created_at >= i.seen and a.created_at <= i.seen + interval '14 days'
  )
  select i.variant, i.surface, count(distinct i.user_id), count(*),
         count(o.project_id), (select count(*) from applied a where a.variant = i.variant and a.surface = i.surface),
         round(count(o.project_id)::numeric / nullif(count(*), 0), 4),
         round((select count(*) from applied a where a.variant = i.variant and a.surface = i.surface)::numeric / nullif(count(*), 0), 4)
  from imp i left join opened o on o.user_id = i.user_id and o.project_id = i.project_id and o.surface = i.surface
  group by i.variant, i.surface
  order by i.surface, i.variant
$$;
create or replace function public.recommendation_lift(p_days int default 30)
returns table (control_impressions bigint, control_apply_rate numeric, embedding_impressions bigint, embedding_apply_rate numeric, lift_pct numeric,
               recommended_share_of_applications numeric)
language sql stable security definer set search_path = public as $$
  with r as (select variant, sum(impressions) imps, sum(applications) apps from public.recommendation_report(p_days) group by variant),
       c as (select coalesce(sum(imps), 0) imps, coalesce(sum(apps), 0) apps from r where variant = 'control'),
       e as (select coalesce(sum(imps), 0) imps, coalesce(sum(apps), 0) apps from r where variant = 'embedding'),
       s as (select count(*) filter (where source in ('discover', 'home', 'top_picks', 'similar')) rec, count(*) total
             from public.applications where created_at >= now() - make_interval(days => p_days))
  select c.imps::bigint, round(c.apps::numeric / nullif(c.imps, 0), 4), e.imps::bigint, round(e.apps::numeric / nullif(e.imps, 0), 4),
         round(100 * ((e.apps::numeric / nullif(e.imps, 0)) / nullif(c.apps::numeric / nullif(c.imps, 0), 0) - 1), 1),
         round(s.rec::numeric / nullif(s.total, 0), 4)
  from c, e, s
$$;
revoke all on function public.recommendation_report(int), public.recommendation_lift(int) from public, anon, authenticated;

-- the 041 guards (no scoring version)
create or replace function public.guard_discovery_event() returns trigger language plpgsql set search_path = public as $$
begin
  if current_user in ('authenticated', 'anon') then new.variant := public.rec_variant_of(new.user_id); new.day := (now() at time zone 'utc')::date; new.created_at := now(); end if;
  return new;
end $$;
create or replace function public.stamp_application_source() returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.source := coalesce(new.source, 'direct');
    new.source_variant := public.rec_variant_of(new.applicant_id);
  elsif current_user in ('authenticated', 'anon') then
    -- Attribution is written once, when someone applies.
    new.source := old.source; new.source_rank := old.source_rank; new.source_variant := old.source_variant;
  end if;
  return new;
end $$;

-- the 041 assignment function (answers for anyone; see the warning above)
create or replace function public.rec_variant_of(p_user uuid) returns text
language sql immutable set search_path = public as $$
  select case when p_user is null then 'control'
              when (('x' || substr(md5(p_user::text), 1, 8))::bit(32)::int & 1) = 0 then 'control' else 'embedding' end
$$;
grant execute on function public.rec_variant_of(uuid) to public;
