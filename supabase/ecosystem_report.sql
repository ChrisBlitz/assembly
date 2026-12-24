-- Assembly project ecosystem audit (Stage 5). READ-ONLY. Run in the Supabase SQL editor.
-- Scores every project against the "launch-ready" bar in docs/LAUNCH_ECOSYSTEM.md, so you can see which real projects are strong
-- enough to feature to the first students, and what each weaker project is missing so you can ask its owner for a specific fix.
-- Returns project names and yes/no flags only (no descriptions, messages or personal data). It never changes anything.
--
-- The bar (each is a yes/no):
--   clear_objective   a pitch of 30+ characters and a description of 60+ characters
--   defined_mvp       "in V1" and "out of scope" both written (15+ and 10+ characters)
--   specific_roles    at least one OPEN role, each open role with skills listed and a description of 20+ characters
--   realistic_hours   every open role asks for between 2 and 20 hours a week
--   has_milestones    at least 3 milestones (a roadmap the team can follow)
--   active_owner      the founder did something in the last 14 days (project activity or progress)
--   recruiting        the project says it is recruiting
-- A project is "launch_ready" when all seven are yes. An owner who has not finished onboarding cannot be active, so it also needs onboarding.
with open_roles as (
  select r.project_id,
         count(*) as n,
         count(*) filter (where coalesce(cardinality(r.skills), 0) >= 1 and length(coalesce(r.description, '')) >= 20) as specific,
         count(*) filter (where r.hours_per_week between 2 and 20) as realistic
    from public.project_roles r where not coalesce(r.filled, false) group by r.project_id
),
ms as (select project_id, count(*) as n from public.milestones group by project_id),
scored as (
  select p.name,
         p.created_at::date as created,
         length(coalesce(p.tagline, '')) >= 30 and length(coalesce(p.description, '')) >= 60                          as clear_objective,
         length(coalesce(p.mvp_in, '')) >= 15 and length(coalesce(p.mvp_out, '')) >= 10                              as defined_mvp,
         coalesce(o.n, 0) >= 1 and o.specific = o.n                                                                   as specific_roles,
         coalesce(o.n, 0) >= 1 and o.realistic = o.n                                                                  as realistic_hours,
         coalesce(m.n, 0) >= 3                                                                                        as has_milestones,
         greatest(p.last_activity_at, coalesce(p.last_progress_at, p.last_activity_at)) >= now() - interval '14 days'
           and exists (select 1 from public.profiles f where f.id = p.owner_id and f.onboarded_at is not null)       as active_owner,
         coalesce(p.recruiting, false)                                                                                as recruiting,
         p.shipped_at is not null                                                                                     as shipped
    from public.projects p
    left join open_roles o on o.project_id = p.id
    left join ms m on m.project_id = p.id
)
select name, created, clear_objective, defined_mvp, specific_roles, realistic_hours, has_milestones, active_owner, recruiting,
       (clear_objective and defined_mvp and specific_roles and realistic_hours and has_milestones and active_owner and recruiting) as launch_ready,
       shipped,
       concat_ws(', ', case when not clear_objective then 'sharpen the pitch and description' end,
                       case when not defined_mvp then 'write what is in V1 and what is out' end,
                       case when not specific_roles then 'open roles need skills and a description' end,
                       case when not realistic_hours then 'role hours should be 2 to 20 a week' end,
                       case when not has_milestones then 'add at least 3 milestones' end,
                       case when not active_owner then 'founder has been quiet for 14+ days' end,
                       case when not recruiting then 'turn recruiting on' end) as to_fix
  from scored order by launch_ready desc, created desc;
