-- In-app notifications, created by database triggers (no client inserts).
-- Run in SQL Editor after 001–005.

create type notification_type as enum (
  'application_received',   -- someone applied to your project
  'application_accepted',   -- your application was accepted
  'application_declined',   -- your application was declined
  'project_update'          -- new update on a project you're on
);

create table public.notifications (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references public.profiles (id) on delete cascade,  -- recipient
  type           notification_type not null,
  actor_id       uuid references public.profiles (id) on delete set null,          -- who caused it
  project_id     uuid references public.projects (id) on delete cascade,
  application_id uuid references public.applications (id) on delete cascade,
  update_id      uuid references public.project_updates (id) on delete cascade,
  read_at        timestamptz,
  created_at     timestamptz not null default now()
);
create index on public.notifications (user_id, created_at desc);

alter table public.notifications enable row level security;
create policy "notifications read own"   on public.notifications for select to authenticated using (user_id = auth.uid());
create policy "notifications update own" on public.notifications for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "notifications delete own" on public.notifications for delete to authenticated using (user_id = auth.uid());
-- No INSERT policy on purpose: only the triggers below (security definer) create rows.

-- 1) Someone applied → notify the project owner.
create function public.notify_application_received() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.notifications (user_id, type, actor_id, project_id, application_id)
  select p.owner_id, 'application_received', new.applicant_id, new.project_id, new.id
  from public.projects p
  where p.id = new.project_id and p.owner_id <> new.applicant_id;
  return new;
end $$;

create trigger on_application_created
  after insert on public.applications
  for each row execute function public.notify_application_received();

-- 2) Application accepted / declined → notify the applicant.
create function public.notify_application_decided() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.notifications (user_id, type, actor_id, project_id, application_id)
  values (
    new.applicant_id,
    (case when new.status = 'accepted' then 'application_accepted' else 'application_declined' end)::notification_type,
    (select owner_id from public.projects where id = new.project_id),
    new.project_id,
    new.id
  );
  return new;
end $$;

create trigger on_application_decided
  after update of status on public.applications
  for each row
  when (old.status = 'pending' and new.status in ('accepted', 'declined'))
  execute function public.notify_application_decided();

-- 3) New project update → notify every team member except the author.
create function public.notify_project_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.notifications (user_id, type, actor_id, project_id, update_id)
  select m.user_id, 'project_update', new.author_id, new.project_id, new.id
  from public.project_members m
  where m.project_id = new.project_id and m.user_id is distinct from new.author_id;
  return new;
end $$;

create trigger on_project_update_notify
  after insert on public.project_updates
  for each row execute function public.notify_project_update();

alter publication supabase_realtime add table public.notifications;
