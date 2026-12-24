-- Did the embedding variant do better than control? A READ-ONLY query for the SQL editor (it changes nothing).
-- It compares PEOPLE, not impressions: each person is in one variant for life (rec_variant_of), so the unit of
-- comparison is "of the people who were shown projects, how many opened one / applied / were accepted / became an
-- active contributor / had work acknowledged". Counting per person keeps a heavy scroller from counting 200 times.
--
-- Outcomes use only events the database already records reliably:
--   (only real members count: administrators, accounts flagged with set_account_kind() and email-rule matches are left out, 049)
--   opened       discovery_events kind = 'open'
--   applied      applications.created_at inside the window, after that person's first impression
--   accepted     applications.status = 'accepted'
--   contributor  accepted AND now a member of that project
--   meaningful   a completed check-in on that project, acknowledged by a teammate, with proof (the "verified work" rule, 037)
-- Milestone completion is NOT here: milestones belong to the project, not to the person a recommendation brought in, so
-- there is no reliable event to credit to a variant.
--
-- Change the two numbers below: how many days of events to look at, and how many impressions a person needs before they count as exposed.
with params as (select 30 as days, 1 as min_impressions),
exposed as (   -- people who were actually shown something, and how much
  select e.user_id, e.variant, count(*) as impressions, min(e.created_at) as first_seen,
         bool_or(e.ranked_with = 'embedding') as saw_embedding_ranking   -- the embedding group only really got embedding ranking once their embeddings existed
  from public.discovery_events e, params p
  where e.kind = 'impression' and e.created_at >= now() - make_interval(days => p.days)
    and public.account_kind(e.user_id) = 'member'                         -- team and test accounts never count (migration 049)
  group by e.user_id, e.variant
  having count(*) >= (select min_impressions from params)
),
opened as (select distinct e.user_id from public.discovery_events e, params p where e.kind = 'open' and e.created_at >= now() - make_interval(days => p.days)),
apps as (      -- applications by exposed people, made after they first saw something
  select a.id, a.applicant_id as user_id, a.project_id, a.status
  from public.applications a join exposed x on x.user_id = a.applicant_id and a.created_at >= x.first_seen
),
per_person as (
  select x.variant, x.user_id, x.impressions, coalesce(x.saw_embedding_ranking, false) as saw_embedding_ranking,
         (x.user_id in (select user_id from opened)) as opened,
         exists (select 1 from apps a where a.user_id = x.user_id) as applied,
         exists (select 1 from apps a where a.user_id = x.user_id and a.status = 'accepted') as accepted,
         exists (select 1 from apps a join public.project_members m on m.project_id = a.project_id and m.user_id = a.user_id
                 where a.user_id = x.user_id and a.status = 'accepted') as contributor,
         exists (select 1 from apps a join public.pulse_checkins k on k.project_id = a.project_id and k.user_id = a.user_id
                 where a.user_id = x.user_id and a.status = 'accepted' and k.status = 'completed' and k.review_status = 'acknowledged'
                   and k.proof_url is not null) as meaningful
  from exposed x
),
by_variant as (
  select variant,
         count(*) as people,
         round(avg(impressions), 1) as avg_impressions_per_person,   -- exposure: if this differs a lot, read the rates with care
         count(*) filter (where saw_embedding_ranking) as people_ranked_with_embeddings,   -- in the embedding group this is who the experiment actually reached
         count(*) filter (where opened) as opened, count(*) filter (where applied) as applied, count(*) filter (where accepted) as accepted,
         count(*) filter (where contributor) as contributors, count(*) filter (where meaningful) as meaningful
  from per_person group by variant
)
select v.variant, v.people, v.avg_impressions_per_person, v.people_ranked_with_embeddings,
       v.opened,       round(v.opened::numeric / v.people, 4)       as opened_rate,
       v.applied,      round(v.applied::numeric / v.people, 4)      as applied_rate,
       v.accepted,     round(v.accepted::numeric / nullif(v.applied, 0), 4)      as accepted_of_applicants,
       v.contributors, round(v.contributors::numeric / nullif(v.accepted, 0), 4) as contributor_of_accepted,
       v.meaningful,   round(v.meaningful::numeric / nullif(v.contributors, 0), 4) as meaningful_of_contributors,
       -- two-proportion z for "applied": |z| below about 2 means this is not distinguishable from chance yet.
       round(((v.applied::numeric / v.people) - (o.applied::numeric / o.people))
             / nullif(sqrt(((v.applied + o.applied)::numeric / (v.people + o.people)) * (1 - (v.applied + o.applied)::numeric / (v.people + o.people)) * (1.0 / v.people + 1.0 / o.people)), 0), 2) as z_applied_vs_other
from by_variant v left join by_variant o on o.variant <> v.variant
order by v.variant;
