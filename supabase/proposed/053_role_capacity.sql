-- 053: a role is ONE seat, and the database now guarantees it (PRD 8.13: "refuse an acceptance when the role is full; handle
-- simultaneous acceptances safely").
--
-- Before: decide_application() marked the role filled but never asked whether it already was, and took no lock, so a founder could accept
-- two applicants for the same seat, one after the other or at the same moment.
--
-- Now:
--   1. decide_application() locks the application row, then the role row, and refuses an acceptance when the role is already filled or
--      already has an accepted applicant. A second simultaneous request waits for the first to finish, then sees the role is taken.
--      Locks are always taken in the same order (application, then role), so there is no deadlock. Accepting into an open seat,
--      declining, the ownership check, the 48-hour rule, notifications and the welcome message are unchanged.
--   2. A unique index makes "two accepted applicants for one role" impossible for any code path, as a safety net.
--      (Removing or losing a member already marks their old accepted application "expired", so re-opened roles can be filled again.)
--
-- Other pending applicants for a filled role are left as they are: the founder can decline them, and they expire after 48 hours.
-- Roll back (restores the previous behaviour): drop index if exists public.applications_one_accepted_per_role; then re-run the
-- decide_application definition from migration 025.

create unique index if not exists applications_one_accepted_per_role
  on public.applications (role_id) where status = 'accepted';

create or replace function public.decide_application(app_id uuid, new_status application_status)
returns void language plpgsql security definer set search_path = public as $$
declare a public.applications; p public.projects; r public.project_roles; who text;
begin
  select * into a from public.applications where id = app_id;
  if not found then raise exception 'Application not found'; end if;
  select * into p from public.projects where id = a.project_id;
  if p.owner_id is distinct from auth.uid() then raise exception 'Only the project owner can decide'; end if;
  if new_status not in ('accepted', 'declined') then raise exception 'Invalid status'; end if;

  -- Lock this application, then look again: a second request for the same application waits here and finds it already decided.
  select * into a from public.applications where id = app_id for update;
  if a.status <> 'pending' then raise exception 'This application is no longer pending'; end if;
  if a.created_at < now() - interval '48 hours' and not (a.stage = 'interviewing' and a.interview_at is not null and a.interview_at > now()) then
    raise exception 'This application expired after 48 hours';
  end if;

  if new_status = 'accepted' then
    -- Lock the seat. A simultaneous acceptance for the same role waits here until the first one has committed, then sees it taken.
    select * into r from public.project_roles where id = a.role_id for update;
    if r.filled or exists (select 1 from public.applications x where x.role_id = a.role_id and x.status = 'accepted' and x.id <> a.id) then
      raise exception 'This role is already filled. Decline this application, or re-open the role first.';
    end if;
  end if;

  update public.applications set status = new_status where id = app_id;
  if new_status = 'accepted' then
    update public.project_roles set filled = true where id = a.role_id;
    insert into public.project_members (project_id, user_id, role_title) values (a.project_id, a.applicant_id, coalesce(r.title, 'Member')) on conflict do nothing;
    select coalesce(nullif(name, ''), handle) into who from public.profiles where id = a.applicant_id;
    insert into public.messages (project_id, kind, body) values (a.project_id, 'system', '👋 ' || who || ' joined as ' || coalesce(r.title, 'a teammate') || '. Say hi!');
  end if;
  update public.projects set last_activity_at = now() where id = p.id;
end $$;

revoke all on function public.decide_application(uuid, application_status) from public, anon;
grant execute on function public.decide_application(uuid, application_status) to authenticated;
