-- 056: draft projects and archived projects (PRD 5.13: Draft "not discoverable until published"; Archived "hidden from Discover,
-- kept for the team's records", owner only).
--
--   published_at  when the project went public. NULL = a draft: only its owner can see it; nobody can apply; no "new project" alerts.
--                 Every existing project counts as published (set to its creation time). Publishing is one way: a published project
--                 cannot go back to draft (archive it instead).
--   archived_at   set by the owner to retire a project. It stays readable (the team keeps its record), nobody can apply,
--                 and it never turns "dormant", so nobody can request to take it over. The owner can un-archive it.
-- Changing a member's role title needs no change: the founder's update rights on project_members already allow it (migration 038).
--
-- Roll back: drop trigger a_guard_application_open on public.applications; drop trigger a_guard_project_state on public.projects;
-- drop trigger on_project_published_notify on public.projects; re-run notify_new_project from migration 012;
-- drop policy "projects readable" on public.projects; create policy "projects readable" on public.projects for select to authenticated using (true);
-- then (only if you want the columns gone) alter table public.projects drop column published_at, drop column archived_at.

alter table public.projects add column if not exists published_at timestamptz;
alter table public.projects add column if not exists archived_at timestamptz;
update public.projects set published_at = created_at where published_at is null and archived_at is null and not exists (
  select 1 from pg_catalog.pg_attribute a where a.attrelid = 'public.projects'::regclass and a.attname = 'published_at' and a.atthasdef);
alter table public.projects alter column published_at set default now();
create index if not exists projects_drafts_idx on public.projects (owner_id) where published_at is null;

-- Drafts are visible only to their owner.
drop policy if exists "projects readable" on public.projects;
create policy "projects readable" on public.projects for select to authenticated using (published_at is not null or owner_id = auth.uid());

-- The rules of the two states, enforced for every client.
create or replace function public.guard_project_state() returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    if new.published_at is not null then new.published_at := now(); end if;   -- the database sets the time
    new.archived_at := null;                                                  -- a new project is never archived
    return new;
  end if;
  if old.published_at is not null and new.published_at is null then
    raise exception 'A published project can’t go back to draft. Archive it instead.';
  end if;
  if old.published_at is null and new.published_at is not null then new.published_at := now(); end if;
  if old.published_at is not null and new.published_at is distinct from old.published_at then new.published_at := old.published_at; end if;
  if new.archived_at is not null and old.archived_at is null then
    if new.published_at is null then raise exception 'A draft can’t be archived. Delete it instead.'; end if;
    new.archived_at := now();
  end if;
  if new.archived_at is not null and old.archived_at is not null then new.archived_at := old.archived_at; end if;
  -- An archived project is kept as it is: it never becomes dormant, so it can't be claimed by someone else.
  if new.archived_at is not null and new.lifecycle = 'dormant' and old.lifecycle is distinct from 'dormant' then new.lifecycle := old.lifecycle; end if;
  return new;
end $$;
drop trigger if exists a_guard_project_state on public.projects;
create trigger a_guard_project_state before insert or update on public.projects for each row execute function public.guard_project_state();

-- Nobody can apply to a draft or an archived project.
create or replace function public.guard_application_open() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.projects p where p.id = new.project_id and (p.published_at is null or p.archived_at is not null)) then
    raise exception 'This project isn’t taking applications.';
  end if;
  return new;
end $$;
drop trigger if exists a_guard_application_open on public.applications;
create trigger a_guard_application_open before insert on public.applications for each row execute function public.guard_application_open();

-- "New project in a category you follow" alerts go out when a project is published, not while it is a draft.
create or replace function public.notify_new_project() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.published_at is null then return new; end if;
  if tg_op = 'UPDATE' and old.published_at is not null then return new; end if;
  insert into public.notifications (user_id, type, actor_id, project_id, detail)
  select p.id, 'new_project', new.owner_id, new.id, new.category::text
  from public.profiles p
  where p.id <> new.owner_id and new.category::text = any (p.interests)
  limit 200;
  return new;
end $$;
drop trigger if exists on_project_published_notify on public.projects;
create trigger on_project_published_notify after update of published_at on public.projects
  for each row when (old.published_at is null and new.published_at is not null) execute function public.notify_new_project();

-- New accounts get a starting @handle from their NAME, not from their email address (before: "jane.doe@…" became @janedoe, which
-- revealed part of the email). People can change it in onboarding and Settings. Existing handles are not changed.
-- Same as migration 019 otherwise: unique (a number is added if taken), a name, a colour.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare base text; h text; nm text; hu int; given text;
begin
  given := coalesce(nullif(btrim(new.raw_user_meta_data ->> 'name'), ''), nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''));
  base := left(lower(regexp_replace(coalesce(new.raw_user_meta_data ->> 'handle', given, ''), '[^a-zA-Z0-9]', '', 'g')), 16);
  if base !~ '[a-z]' or length(base) < 3 then base := 'builder'; end if;
  h := base;
  while exists (select 1 from public.profiles where handle = h) loop h := base || (1000 + floor(random() * 9000)::int); end loop;
  nm := left(coalesce(given, 'New builder'), 100);
  hu := case when (new.raw_user_meta_data ->> 'hue') ~ '^[0-9]{1,3}$' and (new.raw_user_meta_data ->> 'hue')::int <= 360
             then (new.raw_user_meta_data ->> 'hue')::int else floor(random() * 360)::int end;
  insert into public.profiles (id, handle, name, hue) values (new.id, h, nm, hu);
  return new;
end $$;
