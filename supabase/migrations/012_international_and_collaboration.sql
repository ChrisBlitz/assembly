-- International collaboration, saved projects, close recruitment, covers, tasks, files,
-- announcements, direct messages, and the notifications that tie them together.
-- Run AFTER 011_enum_values_2.sql (and 001–010).

-- ═════════════════ Profiles: where you are, what you speak, where you studied ═════════════════
alter table public.profiles
  add column country    text,
  add column timezone   text,                       -- IANA, e.g. 'Asia/Kolkata'
  add column languages  text[] not null default '{}',
  add column university text not null default '',
  add column degree     text not null default '';

-- ═════════════════ Projects: remote / international flags, comms, cover, recruiting ═════════════════
alter table public.projects
  add column is_remote            boolean not null default true,
  add column accepts_international boolean not null default true,
  add column communication        text not null default '' check (char_length(communication) <= 40),
  add column languages            text[] not null default '{English}',
  add column country              text,
  add column recruiting           boolean not null default true,
  add column cover_url            text;

-- Applying now respects: recruitment open, project active, and the international rule.
drop policy if exists "applications apply" on public.applications;
create policy "applications apply" on public.applications for insert to authenticated
  with check (
    applicant_id = auth.uid() and status = 'pending' and not public.owns_project(project_id)
    and exists (
      select 1 from public.projects p
      where p.id = project_id and p.recruiting and p.lifecycle = 'active'
        and (p.accepts_international or p.country is null
             or p.country = (select country from public.profiles where id = auth.uid()))
    )
  );

-- ═════════════════ Saved projects ═════════════════
create table public.saved_projects (
  user_id    uuid not null references public.profiles (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, project_id)
);
alter table public.saved_projects enable row level security;
create policy "saved read own"   on public.saved_projects for select to authenticated using (user_id = auth.uid());
create policy "saved insert own" on public.saved_projects for insert to authenticated with check (user_id = auth.uid());
create policy "saved delete own" on public.saved_projects for delete to authenticated using (user_id = auth.uid());

-- ═════════════════ Announcements (pinned, owner-only) ═════════════════
alter table public.project_updates add column is_announcement boolean not null default false;

drop policy if exists "updates post as member" on public.project_updates;
create policy "updates post as member" on public.project_updates for insert to authenticated
  with check (
    public.is_project_member(project_id) and author_id = auth.uid()
    and (not is_announcement or public.owns_project(project_id))
  );

-- ═════════════════ Tasks ═════════════════
create table public.tasks (
  id           uuid primary key default gen_random_uuid(),
  project_id   uuid not null references public.projects (id) on delete cascade,
  title        text not null check (char_length(btrim(title)) between 1 and 120),
  description  text not null default '' check (char_length(description) <= 500),
  status       text not null default 'todo' check (status in ('todo', 'doing', 'done')),
  assignee_id  uuid references public.profiles (id) on delete set null,
  due_on       date,
  created_by   uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at   timestamptz not null default now(),
  completed_at timestamptz
);
create index on public.tasks (project_id, status);
create index on public.tasks (assignee_id);
alter table public.tasks enable row level security;

create policy "tasks members read"   on public.tasks for select to authenticated using (public.is_project_member(project_id));
create policy "tasks members create" on public.tasks for insert to authenticated
  with check (public.is_project_member(project_id) and created_by = auth.uid());
create policy "tasks members update" on public.tasks for update to authenticated
  using (public.is_project_member(project_id)) with check (public.is_project_member(project_id));
create policy "tasks delete"         on public.tasks for delete to authenticated
  using (created_by = auth.uid() or public.owns_project(project_id));

create function public.task_completed_stamp() returns trigger language plpgsql as $$
begin
  if new.status = 'done' and (tg_op = 'INSERT' or old.status <> 'done') then new.completed_at := now();
  elsif new.status <> 'done' then new.completed_at := null; end if;
  return new;
end $$;
create trigger on_task_status before insert or update of status on public.tasks
  for each row execute function public.task_completed_stamp();

-- ═════════════════ Shared files (private bucket, members only) ═════════════════
create function public.is_project_member_text(pid text) returns boolean
language sql stable security definer set search_path = public as $$
  select case when pid ~ '^[0-9a-fA-F-]{36}$' then public.is_project_member(pid::uuid) else false end;
$$;

create table public.project_files (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects (id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 160),
  path        text not null,                       -- storage path: <project_id>/<timestamp>-<name>
  size        bigint not null default 0,
  mime        text not null default '',
  uploaded_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now()
);
create index on public.project_files (project_id, created_at desc);
alter table public.project_files enable row level security;
create policy "files members read"   on public.project_files for select to authenticated using (public.is_project_member(project_id));
create policy "files members add"    on public.project_files for insert to authenticated
  with check (public.is_project_member(project_id) and uploaded_by = auth.uid());
create policy "files delete"         on public.project_files for delete to authenticated
  using (uploaded_by = auth.uid() or public.owns_project(project_id));

insert into storage.buckets (id, name, public) values ('project-files', 'project-files', false) on conflict (id) do nothing;
create policy "pfiles read"   on storage.objects for select to authenticated
  using (bucket_id = 'project-files' and public.is_project_member_text((storage.foldername(name))[1]));
create policy "pfiles upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'project-files' and public.is_project_member_text((storage.foldername(name))[1]));
create policy "pfiles delete" on storage.objects for delete to authenticated
  using (bucket_id = 'project-files' and public.is_project_member_text((storage.foldername(name))[1]));

-- ═════════════════ Project cover images (public bucket, owner folder) ═════════════════
insert into storage.buckets (id, name, public) values ('project-covers', 'project-covers', true) on conflict (id) do nothing;
create policy "covers public read" on storage.objects for select using (bucket_id = 'project-covers');
create policy "covers upload own"  on storage.objects for insert to authenticated
  with check (bucket_id = 'project-covers' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "covers delete own"  on storage.objects for delete to authenticated
  using (bucket_id = 'project-covers' and (storage.foldername(name))[1] = auth.uid()::text);

-- ═════════════════ Direct messages (only between people who actually work together) ═════════════════
create table public.direct_messages (
  id           uuid primary key default gen_random_uuid(),
  sender_id    uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  body         text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at   timestamptz not null default now(),
  check (sender_id <> recipient_id)
);
create index on public.direct_messages (sender_id, created_at desc);
create index on public.direct_messages (recipient_id, created_at desc);
create function public.can_message(other uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and other <> auth.uid() and (
    exists (select 1 from public.project_members a join public.project_members b on a.project_id = b.project_id
            where a.user_id = auth.uid() and b.user_id = other)
    or exists (select 1 from public.applications ap join public.projects p on p.id = ap.project_id
               where (ap.applicant_id = auth.uid() and p.owner_id = other) or (ap.applicant_id = other and p.owner_id = auth.uid()))
    -- Owners who are recruiting can reach out to people (e.g. suggested teammates)…
    or exists (select 1 from public.projects p where p.owner_id = auth.uid() and p.recruiting and p.lifecycle = 'active')
    -- …and anyone who got a message can reply.
    or exists (select 1 from public.direct_messages d where d.sender_id = other and d.recipient_id = auth.uid())
  );
$$;

alter table public.direct_messages enable row level security;
create policy "dm read own" on public.direct_messages for select to authenticated using (sender_id = auth.uid() or recipient_id = auth.uid());
create policy "dm send"     on public.direct_messages for insert to authenticated with check (sender_id = auth.uid() and public.can_message(recipient_id));

-- ═════════════════ Notifications: a detail line + new triggers ═════════════════
alter table public.notifications add column detail text;

-- New project in a category you follow (interests) → notify, capped.
create function public.notify_new_project() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.notifications (user_id, type, actor_id, project_id, detail)
  select p.id, 'new_project', new.owner_id, new.id, new.category::text
  from public.profiles p
  where p.id <> new.owner_id and new.category::text = any (p.interests)
  limit 200;
  return new;
end $$;
create trigger on_project_created_notify after insert on public.projects
  for each row execute function public.notify_new_project();

-- Milestone completed → tell the team.
create function public.notify_milestone_done() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.notifications (user_id, type, actor_id, project_id, detail)
  select m.user_id, 'milestone_done', auth.uid(), new.project_id, new.title
  from public.project_members m
  where m.project_id = new.project_id and m.user_id is distinct from auth.uid();
  return new;
end $$;
create trigger on_milestone_done after update of done on public.milestones
  for each row when (old.done = false and new.done = true) execute function public.notify_milestone_done();

-- Task assigned → tell the assignee.
create function public.notify_task_assigned() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.assignee_id is not null and new.assignee_id is distinct from auth.uid()
     and (tg_op = 'INSERT' or old.assignee_id is distinct from new.assignee_id) then
    insert into public.notifications (user_id, type, actor_id, project_id, detail)
    values (new.assignee_id, 'task_assigned', auth.uid(), new.project_id, new.title);
  end if;
  return new;
end $$;
create trigger on_task_assigned after insert or update of assignee_id on public.tasks
  for each row execute function public.notify_task_assigned();

-- Direct message → one notification per sender until it's read (no spam).
create function public.notify_direct_message() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.notifications
                 where user_id = new.recipient_id and type = 'direct_message' and actor_id = new.sender_id and read_at is null) then
    insert into public.notifications (user_id, type, actor_id, detail)
    values (new.recipient_id, 'direct_message', new.sender_id, left(new.body, 80));
  end if;
  return new;
end $$;
create trigger on_direct_message after insert on public.direct_messages
  for each row execute function public.notify_direct_message();

alter publication supabase_realtime add table public.tasks, public.project_files, public.direct_messages;

-- Make the API pick up the new columns immediately (otherwise errors like
-- "could not find the 'country' column … in the schema cache" can linger).
notify pgrst, 'reload schema';
