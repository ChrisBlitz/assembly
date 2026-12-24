-- Step 2 of 2: trust, project health, proof of work, team changes, hardware basics.
-- Run AFTER 008_enum_values.sql (and 001–007).

-- ════════════════════════════ Columns ════════════════════════════
create type project_lifecycle as enum ('active', 'dormant');

alter table public.projects
  add column lifecycle     project_lifecycle not null default 'active',
  add column dormant_since timestamptz,
  add column shipped_at    timestamptz,
  add column shipped_note  text,
  add column location      text check (location is null or char_length(location) <= 80);

-- Hardware: where the work happens.
alter table public.project_roles
  add column work_mode text not null default 'remote' check (work_mode in ('remote', 'onsite', 'hybrid'));

-- Updates become dev logs.
alter table public.project_updates
  add column kind     text not null default 'progress'
    check (kind in ('progress', 'shipped', 'blocked', 'learned', 'lab', 'revision')),
  add column link_url text check (link_url is null or char_length(link_url) <= 300);

-- ═════════════════ Contribution credits (permanent) ═════════════════
-- Written only by triggers/functions, so they can't be self-claimed.
-- project_id is nulled (not deleted) if a project is deleted → the credit survives.
create table public.contributions (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles (id) on delete cascade,
  project_id    uuid references public.projects (id) on delete set null,
  project_name  text not null,
  role_title    text not null,
  joined_at     timestamptz not null default now(),
  left_at       timestamptz,
  ended_reason  text check (ended_reason in ('left', 'removed')),
  updates_count int not null default 0,
  shipped       boolean not null default false,
  unique (user_id, project_id)
);
create index on public.contributions (user_id);
alter table public.contributions enable row level security;
create policy "contributions readable" on public.contributions for select to authenticated using (true);

create function public.contrib_on_member_added() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.contributions (user_id, project_id, project_name, role_title, joined_at)
  select new.user_id, new.project_id, p.name, new.role_title, new.joined_at from public.projects p where p.id = new.project_id
  on conflict (user_id, project_id) do update
    set role_title = excluded.role_title, left_at = null, ended_reason = null;
  return new;
end $$;
create trigger on_member_added after insert on public.project_members
  for each row execute function public.contrib_on_member_added();

create function public.contrib_on_role_change() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.contributions set role_title = new.role_title where user_id = new.user_id and project_id = new.project_id;
  return new;
end $$;
create trigger on_member_role_changed after update of role_title on public.project_members
  for each row execute function public.contrib_on_role_change();

create function public.contrib_on_update_posted() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.contributions set updates_count = updates_count + 1
  where user_id = new.author_id and project_id = new.project_id;
  return new;
end $$;
create trigger on_update_counts_for_credit after insert on public.project_updates
  for each row execute function public.contrib_on_update_posted();

create function public.contrib_on_project_renamed() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.contributions set project_name = new.name where project_id = new.id;
  return new;
end $$;
create trigger on_project_renamed after update of name on public.projects
  for each row execute function public.contrib_on_project_renamed();

-- Backfill from today's teams.
insert into public.contributions (user_id, project_id, project_name, role_title, joined_at, updates_count)
select m.user_id, m.project_id, p.name, m.role_title, m.joined_at,
       (select count(*) from public.project_updates u where u.project_id = m.project_id and u.author_id = m.user_id)
from public.project_members m join public.projects p on p.id = m.project_id
on conflict (user_id, project_id) do nothing;

-- ═══════════════════════ Vouches (peer review) ═══════════════════════
create table public.vouches (
  id           uuid primary key default gen_random_uuid(),
  project_id   uuid references public.projects (id) on delete set null,
  project_name text not null,
  voucher_id   uuid not null references public.profiles (id) on delete cascade,
  vouchee_id   uuid not null references public.profiles (id) on delete cascade,
  skills       text[] not null default '{}',
  comment      text not null default '' check (char_length(comment) <= 240),
  created_at   timestamptz not null default now(),
  unique (project_id, voucher_id, vouchee_id),
  check (voucher_id <> vouchee_id)
);
create index on public.vouches (vouchee_id);
alter table public.vouches enable row level security;
create policy "vouches readable" on public.vouches for select to authenticated using (true);
-- No write policies: vouches are created only through vouch_for().

create function public.vouch_for(p_project uuid, p_vouchee uuid, p_skills text[], p_comment text)
returns void language plpgsql security definer set search_path = public as $$
declare proj public.projects; done_count int;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if p_vouchee = auth.uid() then raise exception 'You can’t vouch for yourself'; end if;
  select * into proj from public.projects where id = p_project;
  if not found then raise exception 'Project not found'; end if;

  -- Both must have actually worked on the project (a day, so accounts can't be spun up to vouch instantly).
  if not exists (select 1 from public.contributions where project_id = p_project and user_id = auth.uid() and joined_at < now() - interval '1 day') then
    raise exception 'Only people who have worked on this project can vouch'; end if;
  if not exists (select 1 from public.contributions where project_id = p_project and user_id = p_vouchee and joined_at < now() - interval '1 day') then
    raise exception 'They haven’t worked on this project yet'; end if;

  select count(*) into done_count from public.milestones where project_id = p_project and done;
  if done_count = 0 and proj.shipped_at is null then raise exception 'Vouching opens once the project completes a milestone'; end if;

  insert into public.vouches (project_id, project_name, voucher_id, vouchee_id, skills, comment)
  values (p_project, proj.name, auth.uid(), p_vouchee, coalesce(p_skills, '{}'), left(coalesce(p_comment, ''), 240))
  on conflict (project_id, voucher_id, vouchee_id) do update set skills = excluded.skills, comment = excluded.comment;

  insert into public.notifications (user_id, type, actor_id, project_id) values (p_vouchee, 'vouch_received', auth.uid(), p_project);
end $$;

-- ═══════════════════════ Ownership claims ═══════════════════════
create type claim_status as enum ('pending', 'approved', 'rejected', 'auto_approved');

create table public.ownership_claims (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects (id) on delete cascade,
  claimant_id uuid not null references public.profiles (id) on delete cascade,
  status      claim_status not null default 'pending',
  created_at  timestamptz not null default now(),
  resolved_at timestamptz
);
create unique index on public.ownership_claims (project_id) where status = 'pending';
alter table public.ownership_claims enable row level security;
create policy "claims visible to parties" on public.ownership_claims for select to authenticated
  using (claimant_id = auth.uid() or public.owns_project(project_id));

-- Internal: hands the project over. Previous owner stays on as "Former founder".
create function public.do_transfer(p_project uuid, p_new_owner uuid, p_how text) returns void
language plpgsql security definer set search_path = public as $$
declare old_owner uuid;
begin
  select owner_id into old_owner from public.projects where id = p_project;
  if old_owner is null or old_owner = p_new_owner then return; end if;

  update public.projects set owner_id = p_new_owner, last_activity_at = now() where id = p_project;
  insert into public.project_members (project_id, user_id, role_title) values (p_project, p_new_owner, 'Founder')
    on conflict (project_id, user_id) do update set role_title = 'Founder';
  update public.project_members set role_title = 'Former founder' where project_id = p_project and user_id = old_owner;

  update public.ownership_claims
     set status = (case when claimant_id = p_new_owner then (case when p_how = 'auto' then 'auto_approved' else 'approved' end) else 'rejected' end)::claim_status,
         resolved_at = now()
   where project_id = p_project and status = 'pending';

  insert into public.notifications (user_id, type, actor_id, project_id) values
    (p_new_owner, 'ownership_transferred', old_owner, p_project),
    (old_owner,   'ownership_transferred', p_new_owner, p_project);
end $$;
revoke all on function public.do_transfer(uuid, uuid, text) from public, anon, authenticated;

create function public.request_ownership(p_project uuid) returns void
language plpgsql security definer set search_path = public as $$
declare proj public.projects;
begin
  select * into proj from public.projects where id = p_project;
  if not found then raise exception 'Project not found'; end if;
  if proj.lifecycle <> 'dormant' then raise exception 'Only dormant projects can be taken over'; end if;
  if proj.owner_id = auth.uid() then raise exception 'You already own this project'; end if;
  if not exists (select 1 from public.project_members where project_id = p_project and user_id = auth.uid()) then
    raise exception 'Only team members can ask to take over'; end if;
  insert into public.ownership_claims (project_id, claimant_id) values (p_project, auth.uid());
  insert into public.notifications (user_id, type, actor_id, project_id) values (proj.owner_id, 'ownership_claim', auth.uid(), p_project);
exception when unique_violation then raise exception 'A request is already pending for this project';
end $$;

create function public.respond_ownership_claim(p_claim uuid, p_approve boolean) returns void
language plpgsql security definer set search_path = public as $$
declare c public.ownership_claims;
begin
  select * into c from public.ownership_claims where id = p_claim and status = 'pending';
  if not found then raise exception 'Request not found or already resolved'; end if;
  if not public.owns_project(c.project_id) then raise exception 'Only the owner can respond'; end if;
  if p_approve then
    perform public.do_transfer(c.project_id, c.claimant_id, 'approved');
  else
    update public.ownership_claims set status = 'rejected', resolved_at = now() where id = p_claim;
    update public.projects set last_activity_at = now() where id = c.project_id; -- the owner is clearly around → reactivates
  end if;
end $$;

create function public.transfer_project(p_project uuid, p_new_owner uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.owns_project(p_project) then raise exception 'Only the owner can hand over a project'; end if;
  if not exists (select 1 from public.project_members where project_id = p_project and user_id = p_new_owner) then
    raise exception 'They need to be on the team first'; end if;
  perform public.do_transfer(p_project, p_new_owner, 'manual');
end $$;

-- ══════════════════ Leaving / removing (team ghosting) ══════════════════
create function public._drop_member(p_project uuid, p_user uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from public.project_members where project_id = p_project and user_id = p_user;
  update public.contributions set left_at = now(), ended_reason = p_reason where project_id = p_project and user_id = p_user;
  -- Reopen the role they were filling so the project can recruit a replacement.
  update public.project_roles set filled = false
   where id in (select role_id from public.applications where project_id = p_project and applicant_id = p_user and status = 'accepted');
end $$;
revoke all on function public._drop_member(uuid, uuid, text) from public, anon, authenticated;

create function public.leave_project(p_project uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_owner uuid;
begin
  select owner_id into v_owner from public.projects where id = p_project;
  if v_owner = auth.uid() then raise exception 'Hand the project to a teammate before leaving'; end if;
  if not exists (select 1 from public.project_members where project_id = p_project and user_id = auth.uid()) then
    raise exception 'You’re not on this team'; end if;
  perform public._drop_member(p_project, auth.uid(), 'left');
  insert into public.notifications (user_id, type, actor_id, project_id) values (v_owner, 'member_left', auth.uid(), p_project);
end $$;

create function public.remove_member(p_project uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.owns_project(p_project) then raise exception 'Only the owner can remove people'; end if;
  if p_user = auth.uid() then raise exception 'You can’t remove yourself'; end if;
  perform public._drop_member(p_project, p_user, 'removed');
  insert into public.notifications (user_id, type, actor_id, project_id) values (p_user, 'member_removed', auth.uid(), p_project);
end $$;

-- ═══════════════════════ Shipping ═══════════════════════
create function public.ship_project(p_project uuid, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare proj public.projects;
begin
  select * into proj from public.projects where id = p_project;
  if not found or proj.owner_id <> auth.uid() then raise exception 'Only the owner can ship a project'; end if;
  if proj.github_url is null and proj.demo_url is null then
    raise exception 'Add a GitHub or demo link first — shipped projects need something people can open'; end if;

  update public.projects
     set shipped_at = now(), shipped_note = left(coalesce(p_note, ''), 280), stage = 'live', last_activity_at = now()
   where id = p_project;
  update public.contributions set shipped = true where project_id = p_project and left_at is null;
  insert into public.project_updates (project_id, author_id, body, kind)
  values (p_project, auth.uid(), 'We shipped! ' || left(coalesce(p_note, ''), 280), 'shipped');
end $$;

-- ═════════════ Project health (run daily) ═════════════
-- 1) Active projects silent for 45 days → Dormant.   2) Pending applications unanswered for
-- 21 days (or on dormant projects) → Expired.        3) Ownership requests unanswered for 7 days → auto-transfer.
create function public.sweep_project_health() returns jsonb
language plpgsql security definer set search_path = public as $$
declare dormant_n int := 0; expired_n int := 0; transferred_n int := 0; c record;
begin
  with d as (
    update public.projects set lifecycle = 'dormant', dormant_since = now()
     where lifecycle = 'active' and shipped_at is null and last_activity_at < now() - interval '45 days'
    returning id, owner_id
  ), n as (
    insert into public.notifications (user_id, type, project_id) select owner_id, 'project_dormant', id from d returning 1
  ) select count(*) into dormant_n from d;

  with e as (
    update public.applications a set status = 'expired'
     where a.status = 'pending'
       and (a.created_at < now() - interval '21 days'
            or exists (select 1 from public.projects p where p.id = a.project_id and p.lifecycle = 'dormant'))
    returning a.id, a.applicant_id, a.project_id
  ), n as (
    insert into public.notifications (user_id, type, project_id, application_id)
    select applicant_id, 'application_expired', project_id, id from e returning 1
  ) select count(*) into expired_n from e;

  for c in
    select oc.project_id, oc.claimant_id from public.ownership_claims oc
      join public.projects p on p.id = oc.project_id
     where oc.status = 'pending' and oc.created_at < now() - interval '7 days' and p.lifecycle = 'dormant'
  loop
    perform public.do_transfer(c.project_id, c.claimant_id, 'auto');
    transferred_n := transferred_n + 1;
  end loop;

  return jsonb_build_object('dormant', dormant_n, 'expired', expired_n, 'transferred', transferred_n);
end $$;
revoke all on function public.sweep_project_health() from public, anon, authenticated;

-- Any new activity wakes a dormant project.
create function public.reactivate_on_activity() returns trigger language plpgsql as $$
begin
  if new.last_activity_at > old.last_activity_at and old.lifecycle = 'dormant' then
    new.lifecycle := 'active'; new.dormant_since := null;
  end if;
  return new;
end $$;
create trigger on_project_activity before update of last_activity_at on public.projects
  for each row execute function public.reactivate_on_activity();

-- Schedule the sweep daily at 04:00 UTC. If pg_cron isn't enabled on your project, enable it in
-- Dashboard → Database → Extensions, then run just the cron.schedule(...) line below.
do $$ begin
  create extension if not exists pg_cron;
  perform cron.schedule('engineered-health-sweep', '0 4 * * *', 'select public.sweep_project_health()');
exception when others then
  raise notice 'pg_cron not available yet — enable it in Dashboard → Database → Extensions and re-run the schedule line.';
end $$;

-- ═════════ Expired applications: closable, and no decisions on non-pending ones ═════════
-- Applicants may clear an expired (or pending) application, which lets them apply to that role again.
drop policy if exists "applications withdraw" on public.applications;
create policy "applications withdraw" on public.applications for delete to authenticated
  using (applicant_id = auth.uid() and status in ('pending', 'expired'));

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
  if new_status not in ('accepted', 'declined') then raise exception 'Invalid status'; end if;
  if a.status <> 'pending' then raise exception 'This application is no longer pending'; end if;

  update public.applications set status = new_status where id = app_id;

  if new_status = 'accepted' then
    update public.project_roles set filled = true where id = a.role_id returning * into r;
    insert into public.project_members (project_id, user_id, role_title)
    values (a.project_id, a.applicant_id, coalesce(r.title, 'Member'))
    on conflict do nothing;
  end if;

  update public.projects set last_activity_at = now() where id = p.id;
end $$;

-- ═════════════ Permissions for the user-facing functions ═════════════
do $$ declare f text; begin
  foreach f in array array[
    'vouch_for(uuid, uuid, text[], text)', 'request_ownership(uuid)', 'respond_ownership_claim(uuid, boolean)',
    'transfer_project(uuid, uuid)', 'leave_project(uuid)', 'remove_member(uuid, uuid)', 'ship_project(uuid, text)'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

alter publication supabase_realtime add table public.contributions, public.vouches, public.ownership_claims;
