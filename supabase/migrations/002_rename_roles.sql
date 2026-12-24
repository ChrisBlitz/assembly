-- Rename roles → project_roles and keep server logic in sync.
-- Run AFTER 001_schema.sql and BEFORE 003_seed.sql.

alter table public.roles rename to project_roles;

create or replace function public.decide_application(app_id uuid, new_status application_status)
returns void language plpgsql security definer set search_path = public as $$
declare
  a public.applications;
  p public.projects;
  r public.project_roles;
begin
  select * into a from public.applications where id = app_id;
  if not found then raise exception 'Application not found'; end if;

  select * into p from public.projects where id = a.project_id;
  if p.owner_id is distinct from auth.uid() then raise exception 'Only the project owner can decide'; end if;
  if new_status = 'pending' then raise exception 'Invalid status'; end if;

  update public.applications set status = new_status where id = app_id;

  if new_status = 'accepted' then
    update public.project_roles set filled = true where id = a.role_id returning * into r;
    insert into public.project_members (project_id, user_id, role_title)
    values (a.project_id, a.applicant_id, coalesce(r.title, 'Member'))
    on conflict do nothing;
  end if;

  update public.projects set last_activity_at = now() where id = p.id;
end $$;

revoke all on function public.decide_application(uuid, application_status) from public, anon;
grant execute on function public.decide_application(uuid, application_status) to authenticated;
