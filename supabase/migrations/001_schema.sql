-- Engineered — core schema, security and server-side logic.
-- Run once in: Supabase Dashboard → SQL Editor → New query → paste → Run.

create extension if not exists pgcrypto with schema extensions;

-- ─────────────────────────────── Enums ───────────────────────────────
create type project_stage      as enum ('idea', 'building', 'live');
create type project_category   as enum ('Developer Tools', 'AI / ML', 'Fintech', 'Health', 'Climate', 'Education', 'Games', 'Social', 'Hardware');
create type experience_level   as enum ('Beginner', 'Intermediate', 'Advanced', 'Any');
create type application_status as enum ('pending', 'accepted', 'declined');

-- ───────────────────────────── Profiles ──────────────────────────────
create table public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  handle       text unique not null,
  name         text not null default '',
  headline     text not null default '',
  bio          text not null default '',
  hue          int  not null default 217 check (hue between 0 and 360),
  weekly_hours int  not null default 5   check (weekly_hours between 0 and 80),
  experience   experience_level not null default 'Intermediate',
  github       text,
  avatar_url   text,
  skills       text[] not null default '{}',
  interests    text[] not null default '{}',
  github_stats jsonb,
  created_at   timestamptz not null default now()
);

create table public.past_projects (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  name       text not null,
  role       text not null default '',
  year       text not null default '',
  summary    text not null default '',
  tech       text[] not null default '{}',
  created_at timestamptz not null default now()
);
create index on public.past_projects (user_id);

-- ────────────────────────────── Projects ─────────────────────────────
create table public.projects (
  id               uuid primary key default gen_random_uuid(),
  owner_id         uuid not null references public.profiles (id) on delete cascade,
  name             text not null check (char_length(name) between 2 and 60),
  tagline          text not null default '',
  description      text not null default '',
  category         project_category not null,
  stage            project_stage not null default 'idea',
  tech_stack       text[] not null default '{}',
  weekly_hours     int not null default 5 check (weekly_hours between 1 and 80),
  experience       experience_level not null default 'Any',
  github_url       text,
  demo_url         text,
  last_activity_at timestamptz not null default now(),
  created_at       timestamptz not null default now()
);
create index on public.projects (owner_id);
create index on public.projects (last_activity_at desc);

create table public.project_members (
  project_id uuid not null references public.projects (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  role_title text not null default 'Member',
  joined_at  timestamptz not null default now(),
  primary key (project_id, user_id)
);

create table public.roles (
  id             uuid primary key default gen_random_uuid(),
  project_id     uuid not null references public.projects (id) on delete cascade,
  title          text not null,
  description    text not null default '',
  skills         text[] not null default '{}',
  hours_per_week int not null default 5 check (hours_per_week between 1 and 80),
  filled         boolean not null default false,
  created_at     timestamptz not null default now()
);
create index on public.roles (project_id);

create table public.applications (
  id           uuid primary key default gen_random_uuid(),
  project_id   uuid not null references public.projects (id) on delete cascade,
  role_id      uuid not null references public.roles (id) on delete cascade,
  applicant_id uuid not null references public.profiles (id) on delete cascade,
  message      text not null default '',
  status       application_status not null default 'pending',
  created_at   timestamptz not null default now(),
  unique (role_id, applicant_id)
);
create index on public.applications (project_id);
create index on public.applications (applicant_id);

create table public.project_updates (
  id         uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  author_id  uuid references public.profiles (id) on delete set null,
  title      text not null,
  body       text not null default '',
  created_at timestamptz not null default now()
);
create index on public.project_updates (project_id, created_at desc);

create table public.milestones (
  id         uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  title      text not null,
  target     text not null default '',
  done       boolean not null default false,
  position   int not null default 0
);
create index on public.milestones (project_id, position);

-- ───────────────────────────── Triggers ──────────────────────────────

-- New auth user → profile row.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  base text;
  h    text;
begin
  base := lower(regexp_replace(
            coalesce(new.raw_user_meta_data ->> 'handle', split_part(new.email, '@', 1), 'user'),
            '[^a-zA-Z0-9_]', '', 'g'));
  if base = '' then base := 'user'; end if;
  h := base;
  while exists (select 1 from public.profiles where handle = h) loop
    h := base || floor(random() * 10000)::int;
  end loop;

  insert into public.profiles (id, handle, name, hue)
  values (
    new.id,
    h,
    coalesce(nullif(new.raw_user_meta_data ->> 'name', ''), initcap(base)),
    coalesce((new.raw_user_meta_data ->> 'hue')::int, floor(random() * 360)::int)
  );
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Owner is automatically a team member.
create function public.add_owner_as_member() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.project_members (project_id, user_id, role_title)
  values (new.id, new.owner_id, 'Founder')
  on conflict do nothing;
  return new;
end $$;

create trigger on_project_created
  after insert on public.projects
  for each row execute function public.add_owner_as_member();

-- New update → bump project activity.
create function public.bump_project_activity() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.projects set last_activity_at = now() where id = new.project_id;
  return new;
end $$;

create trigger on_project_update_created
  after insert on public.project_updates
  for each row execute function public.bump_project_activity();

-- ───────────────── Accept / decline (atomic, owner only) ──────────────
create function public.decide_application(app_id uuid, new_status application_status)
returns void language plpgsql security definer set search_path = public as $$
declare
  a public.applications;
  p public.projects;
  r public.roles;
begin
  select * into a from public.applications where id = app_id;
  if not found then raise exception 'Application not found'; end if;

  select * into p from public.projects where id = a.project_id;
  if p.owner_id is distinct from auth.uid() then raise exception 'Only the project owner can decide'; end if;
  if new_status = 'pending' then raise exception 'Invalid status'; end if;

  update public.applications set status = new_status where id = app_id;

  if new_status = 'accepted' then
    update public.roles set filled = true where id = a.role_id returning * into r;
    insert into public.project_members (project_id, user_id, role_title)
    values (a.project_id, a.applicant_id, coalesce(r.title, 'Member'))
    on conflict do nothing;
  end if;

  update public.projects set last_activity_at = now() where id = p.id;
end $$;

revoke all on function public.decide_application(uuid, application_status) from public, anon;
grant execute on function public.decide_application(uuid, application_status) to authenticated;

-- ─────────────────────── Row level security ──────────────────────────
alter table public.profiles        enable row level security;
alter table public.past_projects   enable row level security;
alter table public.projects        enable row level security;
alter table public.project_members enable row level security;
alter table public.roles           enable row level security;
alter table public.applications    enable row level security;
alter table public.project_updates enable row level security;
alter table public.milestones      enable row level security;

create function public.owns_project(pid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.projects where id = pid and owner_id = auth.uid());
$$;

-- profiles
create policy "profiles readable"   on public.profiles for select to authenticated using (true);
create policy "profiles insert own" on public.profiles for insert to authenticated with check (id = auth.uid());
create policy "profiles update own" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- past projects
create policy "past readable"   on public.past_projects for select to authenticated using (true);
create policy "past write own"  on public.past_projects for all    to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- projects
create policy "projects readable"     on public.projects for select to authenticated using (true);
create policy "projects insert owner" on public.projects for insert to authenticated with check (owner_id = auth.uid());
create policy "projects update owner" on public.projects for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy "projects delete owner" on public.projects for delete to authenticated using (owner_id = auth.uid());

-- members / roles / updates / milestones: everyone reads, owner writes
create policy "members readable"  on public.project_members for select to authenticated using (true);
create policy "members owner"     on public.project_members for all    to authenticated using (public.owns_project(project_id)) with check (public.owns_project(project_id));

create policy "roles readable"    on public.roles for select to authenticated using (true);
create policy "roles owner"       on public.roles for all    to authenticated using (public.owns_project(project_id)) with check (public.owns_project(project_id));

create policy "updates readable"  on public.project_updates for select to authenticated using (true);
create policy "updates owner"     on public.project_updates for all    to authenticated using (public.owns_project(project_id)) with check (public.owns_project(project_id) and author_id = auth.uid());

create policy "milestones readable" on public.milestones for select to authenticated using (true);
create policy "milestones owner"    on public.milestones for all    to authenticated using (public.owns_project(project_id)) with check (public.owns_project(project_id));

-- applications: applicant sees own, owner sees theirs. Decisions go through decide_application().
create policy "applications visible" on public.applications for select to authenticated
  using (applicant_id = auth.uid() or public.owns_project(project_id));
create policy "applications apply"   on public.applications for insert to authenticated
  with check (applicant_id = auth.uid() and status = 'pending' and not public.owns_project(project_id));
create policy "applications withdraw" on public.applications for delete to authenticated
  using (applicant_id = auth.uid() and status = 'pending');

-- ─────────────────────────── Storage (avatars) ───────────────────────
insert into storage.buckets (id, name, public) values ('avatars', 'avatars', true)
on conflict (id) do nothing;

create policy "avatars public read" on storage.objects for select using (bucket_id = 'avatars');
create policy "avatars upload own"  on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "avatars update own"  on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "avatars delete own"  on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- ───────────────────────────── Realtime ──────────────────────────────
alter publication supabase_realtime add table
  public.applications, public.project_updates, public.projects,
  public.project_members, public.roles, public.milestones;
