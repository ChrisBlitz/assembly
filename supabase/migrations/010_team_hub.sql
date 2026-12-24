-- Team hub: onboarding brief, workspace links, setup checklist, team chat, sprints.
-- Run AFTER 009. Everything here is visible to project members only.

-- ═════════════════ Brief, resources, setup checklist ═════════════════
create table public.project_briefs (
  project_id   uuid primary key references public.projects (id) on delete cascade,
  welcome      text not null default '' check (char_length(welcome) <= 600),
  expectations text not null default '' check (char_length(expectations) <= 1200),
  commitment   text not null default '' check (char_length(commitment) <= 400),
  updated_at   timestamptz not null default now()
);

create table public.project_resources (
  id         uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  kind       text not null default 'other'
             check (kind in ('discord','slack','github','figma','onshape','trello','notion','drive','other')),
  title      text not null check (char_length(title) between 1 and 60),
  url        text not null check (char_length(url) <= 300),
  note       text not null default '' check (char_length(note) <= 140),
  position   int not null default 0
);
create index on public.project_resources (project_id, position);

create table public.project_setup_steps (
  id         uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  title      text not null check (char_length(title) between 1 and 100),
  position   int not null default 0
);
create index on public.project_setup_steps (project_id, position);

create table public.setup_progress (
  step_id uuid not null references public.project_setup_steps (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  done_at timestamptz not null default now(),
  primary key (step_id, user_id)
);

-- ═════════════════════════ Team chat ═════════════════════════
create table public.messages (
  id         uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  sender_id  uuid references public.profiles (id) on delete set null,   -- null = system message
  kind       text not null default 'user' check (kind in ('user', 'system')),
  body       text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index on public.messages (project_id, created_at desc);

-- ═════════════════════════ Sprints ═════════════════════════
create table public.sprints (
  id           uuid primary key default gen_random_uuid(),
  project_id   uuid not null references public.projects (id) on delete cascade,
  name         text not null check (char_length(name) between 1 and 60),
  goal         text not null default '' check (char_length(goal) <= 240),
  starts_on    date not null default current_date,
  ends_on      date not null,
  status       text not null default 'active' check (status in ('active', 'completed')),
  created_at   timestamptz not null default now(),
  completed_at timestamptz
);
create unique index on public.sprints (project_id) where status = 'active';
create index on public.sprints (project_id, created_at desc);

alter table public.contributions add column sprints_completed int not null default 0;

-- ═══════════════════ Row level security (members only) ═══════════════════
alter table public.project_briefs      enable row level security;
alter table public.project_resources   enable row level security;
alter table public.project_setup_steps enable row level security;
alter table public.setup_progress      enable row level security;
alter table public.messages            enable row level security;
alter table public.sprints             enable row level security;

create policy "brief members read" on public.project_briefs for select to authenticated using (public.is_project_member(project_id));
create policy "brief owner write"  on public.project_briefs for all    to authenticated using (public.owns_project(project_id)) with check (public.owns_project(project_id));

create policy "resources members read" on public.project_resources for select to authenticated using (public.is_project_member(project_id));
create policy "resources owner write"  on public.project_resources for all    to authenticated using (public.owns_project(project_id)) with check (public.owns_project(project_id));

create policy "steps members read" on public.project_setup_steps for select to authenticated using (public.is_project_member(project_id));
create policy "steps owner write"  on public.project_setup_steps for all    to authenticated using (public.owns_project(project_id)) with check (public.owns_project(project_id));

-- You see your own ticks; the owner sees everyone's (to know who's set up).
create policy "progress read" on public.setup_progress for select to authenticated
  using (user_id = auth.uid() or exists (select 1 from public.project_setup_steps s where s.id = step_id and public.owns_project(s.project_id)));
create policy "progress tick" on public.setup_progress for insert to authenticated
  with check (user_id = auth.uid() and exists (select 1 from public.project_setup_steps s where s.id = step_id and public.is_project_member(s.project_id)));
create policy "progress untick" on public.setup_progress for delete to authenticated using (user_id = auth.uid());

create policy "messages members read" on public.messages for select to authenticated using (public.is_project_member(project_id));
create policy "messages members send" on public.messages for insert to authenticated
  with check (sender_id = auth.uid() and kind = 'user' and public.is_project_member(project_id));
create policy "messages delete own or owner" on public.messages for delete to authenticated
  using (sender_id = auth.uid() or public.owns_project(project_id));

create policy "sprints members read" on public.sprints for select to authenticated using (public.is_project_member(project_id));
-- Sprints are written only through start_sprint()/complete_sprint().

-- ═════════════════════════ Sprint functions ═════════════════════════
create function public.start_sprint(p_project uuid, p_name text, p_goal text, p_weeks int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.owns_project(p_project) then raise exception 'Only the owner can start a sprint'; end if;
  if p_weeks not between 1 and 8 then raise exception 'Sprints run 1–8 weeks'; end if;
  if exists (select 1 from public.sprints where project_id = p_project and status = 'active') then
    raise exception 'Finish the current sprint first'; end if;

  insert into public.sprints (project_id, name, goal, ends_on)
  values (p_project, left(btrim(p_name), 60), left(coalesce(p_goal, ''), 240), current_date + (p_weeks * 7));
  insert into public.messages (project_id, kind, body)
  values (p_project, 'system', '🏁 Sprint started: ' || left(btrim(p_name), 60) || case when coalesce(p_goal, '') <> '' then ' — ' || left(p_goal, 240) else '' end);
  update public.projects set last_activity_at = now() where id = p_project;
end $$;

-- Completing a sprint credits everyone currently on the team.
create function public.complete_sprint(p_sprint uuid) returns void
language plpgsql security definer set search_path = public as $$
declare s public.sprints;
begin
  select * into s from public.sprints where id = p_sprint and status = 'active';
  if not found then raise exception 'Sprint not found or already finished'; end if;
  if not public.owns_project(s.project_id) then raise exception 'Only the owner can finish a sprint'; end if;

  update public.sprints set status = 'completed', completed_at = now() where id = p_sprint;
  update public.contributions set sprints_completed = sprints_completed + 1 where project_id = s.project_id and left_at is null;
  insert into public.messages (project_id, kind, body) values (s.project_id, 'system', '✅ Sprint complete: ' || s.name || '. Everyone on the team earned credit for it.');
  update public.projects set last_activity_at = now() where id = s.project_id;
end $$;

-- ═════════ Accepting someone now welcomes them in the team chat ═════════
create or replace function public.decide_application(app_id uuid, new_status application_status)
returns void language plpgsql security definer set search_path = public as $$
declare
  a public.applications;
  p public.projects;
  r public.project_roles;
  who text;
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

    select coalesce(nullif(name, ''), handle) into who from public.profiles where id = a.applicant_id;
    insert into public.messages (project_id, kind, body)
    values (a.project_id, 'system', '👋 ' || who || ' joined as ' || coalesce(r.title, 'a teammate') || '. Say hi!');
  end if;

  update public.projects set last_activity_at = now() where id = p.id;
end $$;

do $$ declare f text; begin
  foreach f in array array['start_sprint(uuid, text, text, int)', 'complete_sprint(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

alter publication supabase_realtime add table public.messages, public.sprints, public.project_resources;
