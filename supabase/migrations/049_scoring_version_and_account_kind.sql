-- 049 · Which scoring produced a recommendation, which accounts count in the experiment, and a closed door on other people's group.
-- Additive and safe to re-run. Nothing is deleted or rewritten: events and applications written before this migration simply have
-- no scoring version (shown as "unknown" in reports). PREPARED, NOT APPLIED: run it on preview first.
--
--  1. Scoring version. Every impression/open records the version of the scoring the app used to rank (`scoring_version`, e.g.
--     'w1:3fa9c2d1', see src/lib/scoringConfig.ts) and which signal ranked it (`ranked_with`: 'weighted' = the original score, 'embedding' =
--     with pgvector similarity). The app computes the ranking, so the version is what the app says it ran; the database adds the one
--     rule it can check: someone in the control group is never recorded as ranked with embeddings. An application copies the version
--     from that person's latest impression of that project (server-side), so attribution cannot be claimed after the fact.
--  2. Internal and test accounts. account_kind() says whether an account is a 'member', 'internal' or 'test', from things a signed-in
--     person cannot edit: an administrator row, a flag in auth app metadata (set with set_account_kind()), or an email pattern rule
--     (internal_email_rules). The reports count members only. No list of user ids to maintain.
--  3. Privacy. rec_variant_of() used to answer for anyone; a signed-in person can now learn only their own group (others get null).
--     Assignment itself is unchanged: the same stable 50/50 split from the account id.

-- ═════════ 1. Scoring version ═════════
alter table public.discovery_events add column if not exists scoring_version text;
alter table public.discovery_events add column if not exists ranked_with text;
alter table public.applications add column if not exists source_scoring_version text;
alter table public.applications add column if not exists source_ranked_with text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'discovery_events_scoring_known') then
    alter table public.discovery_events add constraint discovery_events_scoring_known check (
      (scoring_version is null or scoring_version ~ '^[A-Za-z0-9._:-]{1,40}$') and (ranked_with is null or ranked_with in ('weighted', 'embedding')));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'applications_scoring_known') then
    alter table public.applications add constraint applications_scoring_known check (
      (source_scoring_version is null or source_scoring_version ~ '^[A-Za-z0-9._:-]{1,40}$') and (source_ranked_with is null or source_ranked_with in ('weighted', 'embedding')));
  end if;
end $$;

create or replace function public.guard_discovery_event() returns trigger language plpgsql set search_path = public as $$
begin
  if current_user in ('authenticated', 'anon') then
    new.variant := public.rec_variant_of(new.user_id); new.day := (now() at time zone 'utc')::date; new.created_at := now();
    -- Whatever the app says, someone in the control group was never ranked with embeddings.
    if new.variant = 'control' and new.ranked_with is not null then new.ranked_with := 'weighted'; end if;
  end if;
  return new;
end $$;

create or replace function public.stamp_application_source() returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.source := coalesce(new.source, 'direct');
    new.source_variant := public.rec_variant_of(new.applicant_id);
    -- The scoring that ranked this project for this person: taken from their own latest impression of it (last 14 days).
    select e.scoring_version, e.ranked_with into new.source_scoring_version, new.source_ranked_with
      from public.discovery_events e
      where e.user_id = new.applicant_id and e.project_id = new.project_id and e.kind = 'impression' and e.created_at >= now() - interval '14 days'
      order by e.created_at desc limit 1;
  elsif current_user in ('authenticated', 'anon') then
    -- Attribution is written once, when someone applies.
    new.source := old.source; new.source_rank := old.source_rank; new.source_variant := old.source_variant;
    new.source_scoring_version := old.source_scoring_version; new.source_ranked_with := old.source_ranked_with;
  end if;
  return new;
end $$;

-- ═════════ 2. Which accounts count ═════════
create table if not exists public.internal_email_rules (
  pattern    text primary key check (pattern = lower(pattern) and pattern like '%@%' and char_length(pattern) between 4 and 120),
  note       text,
  created_at timestamptz not null default now()
);
alter table public.internal_email_rules enable row level security;
revoke all on public.internal_email_rules from anon, authenticated;   -- no policies: only the SQL editor and the service role

-- 'member' (counts), 'internal' (the team) or 'test'. Administrators are internal; the flag lives in auth app metadata, which a
-- signed-in person cannot edit (unlike user metadata); an email rule such as '%@assembly-test.dev' catches a whole test domain.
create or replace function public.account_kind(p_user uuid) returns text
language sql stable security definer set search_path = public, auth as $$
  select coalesce((
    select case
      when exists (select 1 from public.admins a where a.user_id = u.id) then 'internal'
      when u.raw_app_meta_data ->> 'account_kind' in ('internal', 'test') then u.raw_app_meta_data ->> 'account_kind'
      when exists (select 1 from public.internal_email_rules r where lower(u.email) like r.pattern) then 'test'
      else 'member' end
    from auth.users u where u.id = p_user), 'member')
$$;

-- Mark an account from the SQL editor: select set_account_kind('<user id>', 'test');  (back to normal: 'member')
create or replace function public.set_account_kind(p_user uuid, p_kind text) returns void
language plpgsql security definer set search_path = public, auth as $$
begin
  if p_kind not in ('member', 'internal', 'test') then raise exception 'Kind must be member, internal or test'; end if;
  update auth.users set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('account_kind', p_kind) where id = p_user;
  if not found then raise exception 'No such account'; end if;
end $$;
revoke all on function public.account_kind(uuid), public.set_account_kind(uuid, text) from public, anon, authenticated;

-- ═════════ 3. Reports count members only, and say which scoring produced what ═════════
create or replace function public.recommendation_report(p_days int default 30)
returns table (variant text, surface text, people bigint, impressions bigint, opens bigint, applications bigint, open_rate numeric, apply_rate numeric)
language sql stable security definer set search_path = public as $$
  with imp as (
    select e.variant, e.surface, e.user_id, e.project_id, min(e.created_at) as seen
    from public.discovery_events e
    where e.kind = 'impression' and e.created_at >= now() - make_interval(days => p_days) and public.account_kind(e.user_id) = 'member'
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
             from public.applications where created_at >= now() - make_interval(days => p_days) and public.account_kind(applicant_id) = 'member')
  select c.imps::bigint, round(c.apps::numeric / nullif(c.imps, 0), 4), e.imps::bigint, round(e.apps::numeric / nullif(e.imps, 0), 4),
         round(100 * ((e.apps::numeric / nullif(e.imps, 0)) / nullif(c.apps::numeric / nullif(c.imps, 0), 0) - 1), 1),
         round(s.rec::numeric / nullif(s.total, 0), 4)
  from c, e, s
$$;

-- Which scoring version (and which signal) the impressions came from. Events from before 049 show as 'unknown'.
create or replace function public.recommendation_report_by_scoring(p_days int default 30)
returns table (variant text, scoring_version text, ranked_with text, people bigint, impressions bigint, opens bigint)
language sql stable security definer set search_path = public as $$
  select e.variant, coalesce(e.scoring_version, 'unknown'), coalesce(e.ranked_with, 'unknown'),
         count(distinct e.user_id), count(*) filter (where e.kind = 'impression'), count(*) filter (where e.kind = 'open')
  from public.discovery_events e
  where e.created_at >= now() - make_interval(days => p_days) and public.account_kind(e.user_id) = 'member'
  group by 1, 2, 3 order by 1, 2, 3
$$;
revoke all on function public.recommendation_report(int), public.recommendation_lift(int), public.recommendation_report_by_scoring(int) from public, anon, authenticated;

-- ═════════ 4. Nobody reads another person's group ═════════
create or replace function public.rec_variant_of(p_user uuid) returns text
language plpgsql stable security definer set search_path = public as $$
begin
  if p_user is null then return 'control'; end if;
  -- A signed-in person learns only their own group. The SQL editor and the service role (no signed-in person) can look anyone up.
  if auth.uid() is not null and p_user is distinct from auth.uid() then return null; end if;
  return case when (('x' || substr(md5(p_user::text), 1, 8))::bit(32)::int & 1) = 0 then 'control' else 'embedding' end;
end $$;
revoke all on function public.rec_variant_of(uuid) from public, anon;
grant execute on function public.rec_variant_of(uuid) to authenticated;
