-- 018 · Collaboration expansion. Additive and re-runnable; run after 017.
-- Sections are independent, so one failing in a different Supabase version can't hide the others.

-- ═════════ 0. Prerequisites: stop with a clear message instead of failing halfway ═════════
do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tasks' and column_name = 'milestone_id') then
    raise exception 'Run 014_task_priority_blocked.sql first (then 015, 016, 017), then run this file again.'; end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'contributions' and column_name = 'tasks_done') then
    raise exception 'Run 015_verified_contributions.sql first (then 016, 017), then run this file again.'; end if;
  if not exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'activation_events') then
    raise exception 'Run 016_activation_metrics.sql first (then 017), then run this file again.'; end if;
  if not exists (select 1 from pg_proc where proname = 'guard_task') then
    raise exception 'Run 017_security_hardening.sql first, then run this file again.'; end if;
end $$;

-- ═════════ 1. Task credit: a task only counts as personal evidence if it took real time ═════════
-- Before: create a task, assign it to yourself, tick it — instant "credit". Now a task must be finished at least
-- an hour after it was created for the assignee to be credited. (Teammate confirmation still outweighs raw counts.)
alter table public.tasks add column if not exists credited boolean not null default false;

drop trigger if exists on_task_done_credit on public.tasks;     -- replaced below

create or replace function public.task_credit_decide() returns trigger language plpgsql as $$
begin
  new.credited := new.status = 'done' and new.assignee_id is not null
                  and new.completed_at is not null and new.completed_at - new.created_at >= interval '1 hour';
  return new;
end $$;
drop trigger if exists z_task_credit on public.tasks;            -- "z_" so it runs after on_task_status stamps completed_at
create trigger z_task_credit before insert or update on public.tasks for each row execute function public.task_credit_decide();

-- Recompute from what already exists (no credit trigger is attached at this moment, so nothing is counted twice).
update public.tasks set credited = (status = 'done' and assignee_id is not null and completed_at is not null and completed_at - created_at >= interval '1 hour');
update public.contributions c set tasks_done = coalesce((
  select count(*) from public.tasks t where t.project_id = c.project_id and t.assignee_id = c.user_id and t.credited), 0)
where c.project_id is not null;

create or replace function public.contrib_on_task_done() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and old.credited and old.assignee_id is not null
     and (not new.credited or new.assignee_id is distinct from old.assignee_id) then
    update public.contributions set tasks_done = greatest(0, tasks_done - 1) where user_id = old.assignee_id and project_id = old.project_id;
  end if;
  if new.credited and (tg_op = 'INSERT' or not old.credited or new.assignee_id is distinct from old.assignee_id) then
    update public.contributions set tasks_done = tasks_done + 1 where user_id = new.assignee_id and project_id = new.project_id;
  end if;
  return new;
end $$;
create trigger on_task_done_credit after insert or update on public.tasks for each row execute function public.contrib_on_task_done();

-- ═════════ 2. Account deletion (App Store requirement) ═════════
-- Projects you own are handed to the longest-standing teammate (so a team never loses its project);
-- projects with no one else on them are deleted. Then the account and everything that cascades from it goes.
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public, auth as $$
declare uid uuid := auth.uid(); p record; heir uuid;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  for p in select id from public.projects where owner_id = uid loop
    select user_id into heir from public.project_members where project_id = p.id and user_id <> uid order by joined_at limit 1;
    if heir is not null then perform public.do_transfer(p.id, heir, 'approved');
    else delete from public.projects where id = p.id; end if;
  end loop;
  delete from auth.users where id = uid;
end $$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

notify pgrst, 'reload schema';

-- ═════════ 3. GitHub: repositories a person chooses to feature on their profile (max 3) ═════════
alter table public.profiles add column if not exists featured_repos text[] not null default '{}';
do $$ begin
  alter table public.profiles add constraint profiles_featured_repos_max check (cardinality(featured_repos) <= 3);
exception when duplicate_object then null; end $$;
notify pgrst, 'reload schema';

-- ═════════ 4. Team compatibility: how a person prefers to communicate (same options as a project's) ═════════
alter table public.profiles add column if not exists communication text not null default '';
notify pgrst, 'reload schema';

-- ═════════ 5. Roadmaps: phases, real target dates and dependencies on milestones ═════════
alter table public.milestones
  add column if not exists phase     text not null default '' check (char_length(phase) <= 30),
  add column if not exists target_on date,
  add column if not exists depends_on uuid references public.milestones (id) on delete set null;

-- A milestone can wait on one other milestone of the SAME project, never on itself or in a loop.
create or replace function public.guard_milestone_dependency() returns trigger language plpgsql as $$
declare cur uuid := new.depends_on; hops int := 0;
begin
  if new.depends_on is null then return new; end if;
  if new.depends_on = new.id then raise exception 'A milestone can’t depend on itself'; end if;
  if not exists (select 1 from public.milestones m where m.id = new.depends_on and m.project_id = new.project_id) then
    raise exception 'A milestone can only depend on another milestone of the same project'; end if;
  while cur is not null and hops < 50 loop
    select depends_on into cur from public.milestones where id = cur;
    if cur = new.id then raise exception 'That would create a loop of dependencies'; end if;
    hops := hops + 1;
  end loop;
  return new;
end $$;
drop trigger if exists a_guard_milestone_dependency on public.milestones;
create trigger a_guard_milestone_dependency before insert or update of depends_on on public.milestones
  for each row execute function public.guard_milestone_dependency();

-- Task progress per milestone, as counts only. Tasks themselves stay private to the team, but anyone viewing the
-- (public) roadmap can see how far along each milestone is.
create or replace function public.roadmap_progress(p_project uuid) returns table (milestone_id uuid, total int, done int)
language sql stable security definer set search_path = public as $$
  select m.id, count(t.id)::int, (count(t.id) filter (where t.status = 'done'))::int
  from public.milestones m left join public.tasks t on t.milestone_id = m.id
  where m.project_id = p_project group by m.id
$$;
revoke all on function public.roadmap_progress(uuid) from public, anon;
grant execute on function public.roadmap_progress(uuid) to authenticated;
notify pgrst, 'reload schema';

-- ═════════ 6. Recruitment pipeline ═════════
-- "pending" stays the status for every open application (so withdrawal, expiry and decide_application are untouched);
-- stage is just where an open application is in the owner's process.
alter table public.applications
  add column if not exists stage          text not null default 'applied' check (stage in ('applied', 'reviewing', 'interviewing')),
  add column if not exists interview_at   timestamptz,
  add column if not exists interview_note text not null default '' check (char_length(interview_note) <= 200);

-- Applications still have no UPDATE policy: these two functions are the only ways to change them, and only for the owner.
create or replace function public.set_application_stage(p_app uuid, p_stage text) returns void
language plpgsql security definer set search_path = public as $$
declare a public.applications;
begin
  select * into a from public.applications where id = p_app;
  if not found or not public.owns_project(a.project_id) then raise exception 'Only the project owner can do this'; end if;
  if a.status <> 'pending' then raise exception 'This application is no longer open'; end if;
  if p_stage not in ('applied', 'reviewing', 'interviewing') then raise exception 'Unknown stage'; end if;
  update public.applications set stage = p_stage where id = p_app;
end $$;

-- Propose (or clear) an intro conversation. Proposing one moves the application to "interviewing".
create or replace function public.schedule_intro(p_app uuid, p_at timestamptz, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare a public.applications;
begin
  select * into a from public.applications where id = p_app;
  if not found or not public.owns_project(a.project_id) then raise exception 'Only the project owner can do this'; end if;
  if a.status <> 'pending' then raise exception 'This application is no longer open'; end if;
  if p_at is not null and p_at < now() - interval '5 minutes' then raise exception 'Pick a time in the future'; end if;
  update public.applications
     set interview_at = p_at, interview_note = left(coalesce(p_note, ''), 200),
         stage = case when p_at is null then stage else 'interviewing' end
   where id = p_app;
end $$;

-- Private notes: a separate table, because RLS can't hide one column of a row the applicant is allowed to read.
create table if not exists public.application_notes (
  application_id uuid primary key references public.applications (id) on delete cascade,
  body           text not null default '' check (char_length(body) <= 1000),
  updated_at     timestamptz not null default now()
);
alter table public.application_notes enable row level security;
drop policy if exists "notes owner" on public.application_notes;
create policy "notes owner" on public.application_notes for all to authenticated
  using (exists (select 1 from public.applications a where a.id = application_id and public.owns_project(a.project_id)))
  with check (exists (select 1 from public.applications a where a.id = application_id and public.owns_project(a.project_id)));

do $$ declare f text; begin
  foreach f in array array['set_application_stage(uuid, text)', 'schedule_intro(uuid, timestamptz, text)', 'delete_my_account()'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
notify pgrst, 'reload schema';

-- ═════════ 7. Team reliability: "last progress" that edits and toggles can't fake ═════════
-- last_activity_at (still used to decide when a project goes dormant) also moves when an owner edits the project,
-- changes recruiting or answers applications. Labels like "Active today" must not rest on that, so progress gets its own
-- timestamp that only real work moves: a posted update, a finished task, a reached milestone.
alter table public.projects add column if not exists last_progress_at timestamptz;

create or replace function public.mark_progress(pid uuid) returns void
language sql security definer set search_path = public as $$
  update public.projects set last_progress_at = now() where id = pid
$$;
revoke all on function public.mark_progress(uuid) from public, anon, authenticated;

create or replace function public.progress_from_update() returns trigger language plpgsql security definer set search_path = public as $$
begin perform public.mark_progress(new.project_id); return new; end $$;
drop trigger if exists on_update_progress on public.project_updates;
create trigger on_update_progress after insert on public.project_updates for each row execute function public.progress_from_update();

create or replace function public.progress_from_task() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'done' and (tg_op = 'INSERT' or old.status <> 'done') then perform public.mark_progress(new.project_id); end if;
  return new;
end $$;
drop trigger if exists on_task_progress on public.tasks;
create trigger on_task_progress after insert or update of status on public.tasks for each row execute function public.progress_from_task();

create or replace function public.progress_from_milestone() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.done and (tg_op = 'INSERT' or not old.done) then perform public.mark_progress(new.project_id); end if;
  return new;
end $$;
drop trigger if exists on_milestone_progress on public.milestones;
create trigger on_milestone_progress after insert or update of done on public.milestones for each row execute function public.progress_from_milestone();

-- Progress can only be moved by the triggers above. Without this an owner could write the column directly and look active.
create or replace function public.guard_project_ship() returns trigger language plpgsql as $$
begin
  if current_user in ('authenticated', 'anon') then   -- direct API call; the triggers and ship_project() run as their owner and are unaffected
    new.shipped_at := old.shipped_at;
    new.shipped_note := old.shipped_note;
    new.last_progress_at := old.last_progress_at;
  end if;
  return new;
end $$;

-- Backfill from real history only.
update public.projects p set last_progress_at = nullif(greatest(
  coalesce((select max(created_at) from public.project_updates u where u.project_id = p.id), 'epoch'::timestamptz),
  coalesce((select max(completed_at) from public.tasks t where t.project_id = p.id and t.status = 'done'), 'epoch'::timestamptz)
), 'epoch'::timestamptz);

-- What an applicant can learn about a project's health — counts only. No task titles, no names, nothing per person.
create or replace function public.project_pulse(p_project uuid) returns table (
  tasks_done_30d int, tasks_open int, tasks_overdue int, tasks_blocked int, last_task_done_at timestamptz,
  members_total int, members_active_14d int
) language sql stable security definer set search_path = public as $$
  select
    (select count(*)::int from public.tasks t where t.project_id = p_project and t.status = 'done' and t.completed_at > now() - interval '30 days'),
    (select count(*)::int from public.tasks t where t.project_id = p_project and t.status <> 'done'),
    (select count(*)::int from public.tasks t where t.project_id = p_project and t.status <> 'done' and t.due_on < current_date),
    (select count(*)::int from public.tasks t where t.project_id = p_project and t.status <> 'done' and t.blocked),
    (select max(t.completed_at) from public.tasks t where t.project_id = p_project and t.status = 'done'),
    (select count(*)::int from public.project_members m where m.project_id = p_project),
    -- "active" = posted an update or finished a task in the last 14 days. Only the number leaves the database.
    (select count(*)::int from public.project_members m where m.project_id = p_project and (
       exists (select 1 from public.project_updates u where u.project_id = p_project and u.author_id = m.user_id and u.created_at > now() - interval '14 days')
    or exists (select 1 from public.tasks t where t.project_id = p_project and t.assignee_id = m.user_id and t.status = 'done' and t.completed_at > now() - interval '14 days')))
$$;
revoke all on function public.project_pulse(uuid) from public, anon;
grant execute on function public.project_pulse(uuid) to authenticated;
notify pgrst, 'reload schema';

-- ═════════ 8. Demo Day: a demo video link (a link, not an upload) ═════════
alter table public.projects add column if not exists demo_video_url text;
do $$ begin
  alter table public.projects add constraint projects_demo_video_https check (demo_video_url is null or (demo_video_url ~* '^https://' and char_length(demo_video_url) <= 300));
exception when duplicate_object then null; end $$;
notify pgrst, 'reload schema';
