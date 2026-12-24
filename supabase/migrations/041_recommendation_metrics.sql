-- 041 · Measuring recommendations
-- Records what each person was shown and opened (and where), tags every application with where it came from, splits
-- people into two ranking variants, and reports open and apply rates per variant, so "did recommendations help?" has
-- a number. Safe to re-run.

-- ═════════ 1. Which variant someone sees: stable per person, 50/50 ═════════
-- control   = the weighted profile score (skills, interests, hours, level, stack, word similarity)
-- embedding = the same score with the word-similarity signal replaced by pgvector similarity (042) when available
create or replace function public.rec_variant_of(p_user uuid) returns text
language sql immutable set search_path = public as $$
  select case when p_user is null then 'control'
              when (('x' || substr(md5(p_user::text), 1, 8))::bit(32)::int & 1) = 0 then 'control' else 'embedding' end
$$;

create or replace function public.my_rec_variant() returns text
language sql stable set search_path = public as $$ select public.rec_variant_of(auth.uid()) $$;
revoke all on function public.my_rec_variant() from public, anon;
grant execute on function public.my_rec_variant() to authenticated;

-- ═════════ 2. Impressions and opens ═════════
create table if not exists public.discovery_events (
  id         bigint generated always as identity primary key,
  user_id    uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  kind       text not null check (kind in ('impression', 'open')),
  surface    text not null check (surface in ('discover', 'search', 'home', 'top_picks', 'similar', 'other')),
  rank       int check (rank between 1 and 1000),
  score      int check (score between 0 and 100),
  variant    text not null check (variant in ('control', 'embedding')),
  day        date not null default ((now() at time zone 'utc')::date),
  created_at timestamptz not null default now()
);
-- One impression (and one open) per project, per surface, per person, per day: scrolling past twice isn't two views.
create unique index if not exists discovery_events_once on public.discovery_events (user_id, project_id, kind, surface, day);
create index if not exists discovery_events_day on public.discovery_events (day, variant);
create index if not exists discovery_events_project on public.discovery_events (project_id);

alter table public.discovery_events enable row level security;
drop policy if exists "discovery own insert" on public.discovery_events;
drop policy if exists "discovery own read" on public.discovery_events;
create policy "discovery own insert" on public.discovery_events for insert to authenticated with check (user_id = auth.uid());
create policy "discovery own read"   on public.discovery_events for select to authenticated using (user_id = auth.uid());
-- No update or delete: the log is append-only.

-- The variant is the person's own, never a client's choice.
create or replace function public.guard_discovery_event() returns trigger language plpgsql set search_path = public as $$
begin
  if current_user in ('authenticated', 'anon') then new.variant := public.rec_variant_of(new.user_id); new.day := (now() at time zone 'utc')::date; new.created_at := now(); end if;
  return new;
end $$;
drop trigger if exists guard_discovery_event on public.discovery_events;
create trigger guard_discovery_event before insert on public.discovery_events for each row execute function public.guard_discovery_event();

-- ═════════ 3. Where each application came from ═════════
alter table public.applications add column if not exists source text;
alter table public.applications add column if not exists source_rank int;
alter table public.applications add column if not exists source_variant text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'applications_source_known') then
    alter table public.applications add constraint applications_source_known check (
      (source is null or source in ('discover', 'search', 'home', 'top_picks', 'similar', 'direct', 'other'))
      and (source_rank is null or source_rank between 1 and 1000));
  end if;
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
drop trigger if exists stamp_application_source on public.applications;
create trigger stamp_application_source before insert or update on public.applications for each row execute function public.stamp_application_source();

-- ═════════ 4. The report (run in the SQL editor; not callable from the app) ═════════
-- Per variant and surface: people reached, impressions, opens, applications that followed an impression of that
-- project within 14 days, and the rates.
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

-- The headline number: applications per 100 impressions in each variant, and the lift of one over the other.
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
revoke all on function public.recommendation_report(int) from public, anon, authenticated;
revoke all on function public.recommendation_lift(int) from public, anon, authenticated;
