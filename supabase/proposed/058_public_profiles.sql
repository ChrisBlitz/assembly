-- 058: public builder profiles and public project showcases, both OPT-IN and WORK-ONLY (owner's decision, 24 Dec 2026).
--
--   profiles.public_profile    off by default. When the person switches it on, anyone with the link (signed in or not) can see:
--                              name, @handle, headline, skills, photo, the Verified Builder badge, and the SHIPPED projects they were
--                              on: their role, the work teammates acknowledged (with its link), and the team (team-vs-person credit).
--                              Never: email, bio, university, degree, country, time zone, hours, applications, messages, private projects.
--   projects.public_showcase   off by default; only the founder of a SHIPPED project can switch it on. Then anyone can see the
--                              project's showcase: what was built, links, the team's roles and the work acknowledged for each person.
-- On every public page, a teammate who has NOT made their own profile public appears only as their role ("Backend teammate"):
-- no name, no handle, no individual work. Drafts are never shown.
-- Read through two functions only; the tables themselves stay closed to signed-out visitors.
-- Roll back: drop function public.public_builder_profile(text); drop function public.public_project_showcase(uuid);
-- alter table public.profiles drop column public_profile; alter table public.projects drop column public_showcase;

alter table public.profiles add column if not exists public_profile boolean not null default false;
alter table public.projects add column if not exists public_showcase boolean not null default false;

-- Only a shipped project can be made public, and only by its owner (the owner-update policy already limits who can update).
create or replace function public.guard_public_showcase() returns trigger language plpgsql as $$
begin
  if new.public_showcase and new.shipped_at is null then raise exception 'Only a shipped project can have a public showcase'; end if;
  return new;
end $$;
drop trigger if exists a_guard_public_showcase on public.projects;
create trigger a_guard_public_showcase before insert or update of public_showcase, shipped_at on public.projects for each row execute function public.guard_public_showcase();

-- One person's acknowledged work on one project (shared by both functions).
create or replace function public._public_work(p_project uuid, p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'summary', k.summary, 'my_part', k.my_part,
           'url', case when k.proof_url ~* '^https://' then k.proof_url end,
           'acknowledged_at', k.reviewed_at) order by k.created_at), '[]'::jsonb)
    from public.pulse_checkins k
   where k.project_id = p_project and k.user_id = p_user and k.status = 'completed' and k.review_status = 'acknowledged'
$$;
revoke all on function public._public_work(uuid, uuid) from public, anon, authenticated;

-- The team of a project as the public may see it: names only for people whose profile is public.
create or replace function public._public_team(p_project uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'role', m.role_title,
           'is_founder', m.user_id = p.owner_id,
           'name', case when pr.public_profile then pr.name end,
           'handle', case when pr.public_profile then pr.handle end,
           'badge', case when pr.public_profile then exists (select 1 from public.badges b where b.project_id = p.id and b.user_id = m.user_id) end,
           'work', case when pr.public_profile then public._public_work(p.id, m.user_id) else '[]'::jsonb end
         ) order by (m.user_id = p.owner_id) desc, m.joined_at), '[]'::jsonb)
    from public.project_members m join public.projects p on p.id = m.project_id join public.profiles pr on pr.id = m.user_id
   where m.project_id = p_project
$$;
revoke all on function public._public_team(uuid) from public, anon, authenticated;

create or replace function public.public_builder_profile(p_handle text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'name', pr.name, 'handle', pr.handle, 'headline', coalesce(pr.headline, ''), 'skills', to_jsonb(coalesce(pr.skills[1:12], '{}')),
    'avatar_url', pr.avatar_url, 'hue', pr.hue,
    'verified', exists (select 1 from public.badges b where b.user_id = pr.id),
    'projects', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', p.id, 'name', p.name, 'tagline', p.tagline, 'shipped_at', p.shipped_at, 'shipped_note', p.shipped_note,
               'built', p.shipped_built, 'tech', to_jsonb(coalesce(p.tech_stack[1:10], '{}')),
               'demo_url', case when p.demo_url ~* '^https://' then p.demo_url end,
               'role', m.role_title, 'is_founder', p.owner_id = pr.id,
               'badge', exists (select 1 from public.badges b where b.project_id = p.id and b.user_id = pr.id),
               'showcase_public', p.public_showcase,
               'my_work', public._public_work(p.id, pr.id),
               'team', public._public_team(p.id)
             ) order by p.shipped_at desc)
        from public.project_members m join public.projects p on p.id = m.project_id
       where m.user_id = pr.id and p.shipped_at is not null and p.published_at is not null), '[]'::jsonb)
  )
  from public.profiles pr
  where pr.handle = lower(btrim(coalesce(p_handle, ''))) and pr.public_profile
$$;

create or replace function public.public_project_showcase(p_project uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', p.id, 'name', p.name, 'tagline', p.tagline, 'shipped_at', p.shipped_at, 'shipped_note', p.shipped_note, 'built', p.shipped_built,
    'tech', to_jsonb(coalesce(p.tech_stack[1:10], '{}')),
    'demo_url', case when p.demo_url ~* '^https://' then p.demo_url end,
    'github_url', case when p.github_url ~* '^https://' then p.github_url end,
    'demo_video_url', case when p.demo_video_url ~* '^https://' then p.demo_video_url end,
    'team', public._public_team(p.id)
  )
  from public.projects p
  where p.id = p_project and p.public_showcase and p.shipped_at is not null and p.published_at is not null
$$;

revoke all on function public.public_builder_profile(text) from public;
revoke all on function public.public_project_showcase(uuid) from public;
grant execute on function public.public_builder_profile(text) to anon, authenticated;
grant execute on function public.public_project_showcase(uuid) to anon, authenticated;
