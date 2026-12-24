-- Assembly launch funnel (Stage 5). READ-ONLY: it only selects, and it returns COUNTS ONLY (no names, emails, messages or any content).
-- Run it in the Supabase SQL editor (production or preview). Works on the schema through migration 048; needs nothing new.
--
-- THE FUNNEL (strict: a person counts at a step only if they also passed every step above it)
--   1 Registered            has an account
--   2 Completed onboarding  profiles.onboarded_at is set
--   3 Profile ready         skills, a bio of 20+ characters, a headline and interests (an approximation of the app's "ready to apply" score)
--   4 Project interaction   opened a project from Discover, Home or search (first_project_viewed or a discovery "open" event)
--   5 Applied or created    sent an application, or created a project
--   6 Active collaborator   on a team (owner or accepted member) whose project has started a sprint, AND finished a task or a check-in
--   7 Shipped contribution  on the team of a project that has been shipped
--
-- WHAT IT CANNOT SEE: visitors and registration starts happen before an account exists, so they are not in the database. They come
-- from the website's own page-view counter (docs/ANALYTICS.md). Internal and test accounts: put their ids in `exclude_ids` below.

with params as (
  select array[]::uuid[] as exclude_ids,           -- e.g. array['<your id>'::uuid, '<test account id>'::uuid]
         null::timestamptz as since                -- e.g. '2026-12-23'::timestamptz to count only people who joined on or after a date
),
people as (
  select p.* from public.profiles p, params q
   where p.id <> all (q.exclude_ids) and (q.since is null or p.created_at >= q.since)
),
viewed as (
  select user_id from public.activation_events where event = 'first_project_viewed'
  union select user_id from public.discovery_events where kind = 'open'
),
tried as (
  select applicant_id as user_id from public.applications
  union select owner_id from public.projects
),
teams as (   -- everyone on a team: owners and accepted members
  select owner_id as user_id, id as project_id from public.projects
  union select user_id, project_id from public.project_members
),
worked as (  -- people who finished a task or a check-in on a project that has a sprint going or finished
  select t.assignee_id as user_id, t.project_id from public.tasks t where t.status = 'done' and t.assignee_id is not null
  union select c.user_id, c.project_id from public.pulse_checkins c where c.status = 'completed'
),
active as (
  select distinct tm.user_id
    from teams tm
    join public.projects pr on pr.id = tm.project_id and pr.sprint_started_at is not null
    join worked w on w.user_id = tm.user_id and w.project_id = tm.project_id
),
shipped as (
  select distinct tm.user_id from teams tm join public.projects pr on pr.id = tm.project_id and pr.shipped_at is not null
),
step as (
  select p.id,
    true                                                                                                  as s1,
    p.onboarded_at is not null                                                                            as s2,
    coalesce(cardinality(p.skills), 0) >= 1 and length(coalesce(p.bio, '')) >= 20
      and length(coalesce(p.headline, '')) >= 3 and coalesce(cardinality(p.interests), 0) >= 1            as s3,
    p.id in (select user_id from viewed)                                                                  as s4,
    p.id in (select user_id from tried)                                                                   as s5,
    p.id in (select user_id from active)                                                                  as s6,
    p.id in (select user_id from shipped)                                                                 as s7
  from people p
),
strict as (
  select id, s1 as r1, s1 and s2 as r2, s1 and s2 and s3 as r3, s1 and s2 and s3 and s4 as r4,
         s1 and s2 and s3 and s4 and s5 as r5, s1 and s2 and s3 and s4 and s5 and s6 as r6,
         s1 and s2 and s3 and s4 and s5 and s6 and s7 as r7
  from step
),
funnel as (
  select 1 as ord, '1 Registered' as label, count(*) filter (where r1) as people from strict union all
  select 2, '2 Completed onboarding',  count(*) filter (where r2) from strict union all
  select 3, '3 Profile ready',          count(*) filter (where r3) from strict union all
  select 4, '4 Project interaction',    count(*) filter (where r4) from strict union all
  select 5, '5 Applied or created',     count(*) filter (where r5) from strict union all
  select 6, '6 Active collaborator',    count(*) filter (where r6) from strict union all
  select 7, '7 Shipped contribution',   count(*) filter (where r7) from strict
)
select label as funnel_step, people,
       case when lag(people) over (order by ord) > 0 then round(100.0 * people / lag(people) over (order by ord), 1) end as pct_of_previous_step,
       case when first_value(people) over (order by ord) > 0 then round(100.0 * people / first_value(people) over (order by ord), 1) end as pct_of_registered
  from funnel order by ord;

-- ───────── Activity counts (not strict: each is just "how many") ─────────
with params as (select array[]::uuid[] as exclude_ids, null::timestamptz as since),
people as (select p.id from public.profiles p, params q where p.id <> all (q.exclude_ids) and (q.since is null or p.created_at >= q.since)),
days as (   -- every day a person did something we recorded (browsing Discover, applying, tasks, check-ins, updates, messages)
  select user_id as id, created_at::date as d from public.discovery_events
  union select applicant_id, created_at::date from public.applications
  union select assignee_id, completed_at::date from public.tasks where completed_at is not null and assignee_id is not null
  union select user_id, created_at::date from public.pulse_checkins
  union select author_id, created_at::date from public.project_updates
  union select sender_id, created_at::date from public.messages where kind = 'user'
  union select sender_id, created_at::date from public.direct_messages
),
span as (select id, count(distinct d) as active_days, max(d) - min(d) as days_between from days where id in (select id from people) group by id)
select * from (
  select 1 as ord, 'Applications submitted' as metric, count(*)::bigint as n from public.applications where applicant_id in (select id from people) union all
  select 2, 'Applications accepted', count(*) from public.applications where applicant_id in (select id from people) and status = 'accepted' union all
  select 3, 'Projects created', count(*) from public.projects where owner_id in (select id from people) union all
  select 4, 'Projects with a teammate who is not the owner (joined)', count(distinct m.project_id) from public.project_members m join public.projects pr on pr.id = m.project_id and pr.owner_id <> m.user_id where pr.owner_id in (select id from people) union all
  select 5, 'People who joined someone else''s project', count(distinct m.user_id) from public.project_members m join public.projects pr on pr.id = m.project_id and pr.owner_id <> m.user_id where m.user_id in (select id from people) union all
  select 6, 'Projects that started a sprint', count(*) from public.projects where owner_id in (select id from people) and sprint_started_at is not null union all
  select 7, 'Tasks completed', count(*) from public.tasks where status = 'done' and assignee_id in (select id from people) union all
  select 8, 'Contributions submitted (completed check-ins)', count(*) from public.pulse_checkins where status = 'completed' and user_id in (select id from people) union all
  select 9, 'Contributions acknowledged by a teammate', count(*) from public.pulse_checkins where status = 'completed' and review_status = 'acknowledged' and user_id in (select id from people) union all
  select 10, 'Projects shipped', count(*) from public.projects where shipped_at is not null and owner_id in (select id from people) union all
  select 11, 'Returning people (active on 2 or more different days, at least a day apart)', count(*) from span where active_days >= 2 and days_between >= 1 union all
  select 12, 'People active in the last 7 days', count(distinct id) from days where id in (select id from people) and d >= current_date - 7
) x order by ord;
