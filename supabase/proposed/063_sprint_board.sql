-- 063: the sprint board (25 Dec 2026). Needs 055 (set_task_status with a note) and 063a (two notification kinds) first.
--
-- What it does, all enforced HERE (the screens only reflect it):
--   * every task belongs to ONE sprint (tasks.sprint_no). Existing tasks go into the current sprint (or Sprint 1 if none started).
--     A member sees only tasks of sprints that have been released (sprint_no <= projects.sprint_number); the founder sees all.
--   * only the founder creates, edits, assigns, reassigns and deletes tasks (unchanged) and plans future sprints (sprint_plans).
--   * a task's status can no longer be changed by a plain update or by set_task_status. It moves only through:
--       start_task    (the assignee: To Do -> In Progress, with a written plan)
--       submit_task   (the assignee: In Progress -> In Review, with a written summary and optional link)
--       review_task   (the FOUNDER only: approve -> Completed, or request changes -> back to In Progress with written feedback)
--     Every step is kept forever in task_events (nothing is overwritten).
--   * complete_sprint: founder only, refused while any task of the sprint is not approved; release_next_sprint: founder only, only after completion.
--     One active sprint per project (there is a single sprint counter, so two cannot overlap).
-- Roll back: re-grant start_next_sprint(uuid,text,int,text) and set_task_status(uuid,text,text) to authenticated, drop the triggers
--   a_task_sprint / a_task_flow, restore the policy "tasks members read" (is_project_member(project_id)), then drop the new columns/tables.

-- ═════════ columns and tables ═════════
alter table public.projects add column if not exists sprint_completed_at timestamptz;   -- set when the founder completes the active sprint; cleared when the next is released

alter table public.tasks
  add column if not exists sprint_no          int check (sprint_no is null or sprint_no >= 1),
  add column if not exists priority           text not null default 'normal' check (priority in ('low', 'normal', 'high')),
  add column if not exists acceptance         text not null default '' check (char_length(acceptance) <= 600),
  add column if not exists start_note         text check (start_note is null or char_length(start_note) <= 600),
  add column if not exists started_at         timestamptz,
  add column if not exists started_by         uuid references public.profiles (id) on delete set null,
  add column if not exists submitted_summary  text check (submitted_summary is null or char_length(submitted_summary) <= 600),
  add column if not exists submitted_at       timestamptz,
  add column if not exists approved_by        uuid references public.profiles (id) on delete set null,
  add column if not exists approved_at        timestamptz;

-- Existing tasks join the current sprint (nothing is deleted, nothing moves to an arbitrary sprint).
update public.tasks t set sprint_no = greatest(1, coalesce((select p.sprint_number from public.projects p where p.id = t.project_id), 1)) where t.sprint_no is null;
create index if not exists tasks_sprint on public.tasks (project_id, sprint_no);

create table if not exists public.task_events (
  id         uuid primary key default gen_random_uuid(),
  task_id    uuid not null references public.tasks (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  sprint_no  int,
  actor_id   uuid references public.profiles (id) on delete set null,
  kind       text not null check (kind in ('assigned', 'started', 'submitted', 'approved', 'changes_requested')),
  body       text not null default '' check (char_length(body) <= 1200),
  meta       jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default clock_timestamp()   -- the real moment (not the transaction start), so the order is never ambiguous
);
create index if not exists task_events_task on public.task_events (task_id, created_at);
alter table public.task_events enable row level security;
revoke all on public.task_events from anon, authenticated;
grant select on public.task_events to authenticated;
drop policy if exists "task events: founder and assignee" on public.task_events;
create policy "task events: founder and assignee" on public.task_events for select to authenticated
  using (public.owns_project(project_id) or exists (select 1 from public.tasks t where t.id = task_id and t.assignee_id = auth.uid()));

create table if not exists public.sprint_plans (
  project_id uuid not null references public.projects (id) on delete cascade,
  sprint_no  int not null check (sprint_no >= 1),
  name       text not null default '' check (char_length(name) <= 60),
  objective  text not null default '' check (char_length(objective) <= 300),
  starts_on  date,
  ends_on    date,
  created_at timestamptz not null default now(),
  primary key (project_id, sprint_no),
  check (starts_on is null or ends_on is null or starts_on <= ends_on)
);
alter table public.sprint_plans enable row level security;
revoke all on public.sprint_plans from anon;
drop policy if exists "sprint plans: founder all" on public.sprint_plans;
create policy "sprint plans: founder all" on public.sprint_plans for all to authenticated using (public.owns_project(project_id)) with check (public.owns_project(project_id));
drop policy if exists "sprint plans: team reads released" on public.sprint_plans;
create policy "sprint plans: team reads released" on public.sprint_plans for select to authenticated
  using (public.is_project_member(project_id) and exists (select 1 from public.projects p where p.id = project_id and p.sprint_started_at is not null and sprint_plans.sprint_no <= p.sprint_number));

-- ═════════ who sees which tasks: members see released sprints only ═════════
drop policy if exists "tasks members read" on public.tasks;
create policy "tasks members read" on public.tasks for select to authenticated
  using (public.owns_project(project_id)
         or (public.is_project_member(project_id)
             and exists (select 1 from public.projects p where p.id = tasks.project_id and p.sprint_started_at is not null and tasks.sprint_no <= p.sprint_number)));

-- ═════════ guards ═════════
-- A task lands in the sprint being planned (the active one while it runs, the next one once it is completed); finished sprints are closed.
create or replace function public.guard_task_sprint() returns trigger language plpgsql as $$
declare p public.projects;
begin
  select * into p from public.projects where id = new.project_id;
  if tg_op = 'INSERT' and new.sprint_no is null then
    new.sprint_no := case when p.sprint_started_at is null then 1 when p.sprint_completed_at is not null then p.sprint_number + 1 else p.sprint_number end;
  end if;
  if new.sprint_no is null then new.sprint_no := coalesce(old.sprint_no, 1); end if;
  if tg_op = 'INSERT' or new.sprint_no is distinct from old.sprint_no then
    if p.sprint_started_at is not null and (new.sprint_no < p.sprint_number or (new.sprint_no = p.sprint_number and p.sprint_completed_at is not null)) then
      raise exception 'That sprint is finished. Plan the task in a later sprint.';
    end if;
    if tg_op = 'UPDATE' and old.status <> 'todo' then raise exception 'Only a task that has not started can move to another sprint'; end if;
    if new.sprint_no > greatest(1, p.sprint_number) + 5 then raise exception 'You can plan at most five sprints ahead'; end if;
  end if;
  return new;
end $$;
drop trigger if exists a_task_sprint on public.tasks;
create trigger a_task_sprint before insert or update on public.tasks for each row execute function public.guard_task_sprint();

-- Status and the work record change only through start_task / submit_task / review_task. A direct update, even by the founder, is refused.
create or replace function public.guard_task_flow() returns trigger language plpgsql as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.status := 'todo'; new.start_note := null; new.started_at := null; new.started_by := null;
      new.submitted_summary := null; new.submitted_at := null; new.approved_by := null; new.approved_at := null;
    else
      if new.status is distinct from old.status then raise exception 'Move a task by dragging it on the board: starting, submitting and approving each ask for a note.'; end if;
      new.start_note := old.start_note; new.started_at := old.started_at; new.started_by := old.started_by;
      new.submitted_summary := old.submitted_summary; new.submitted_at := old.submitted_at; new.approved_by := old.approved_by; new.approved_at := old.approved_at;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists a_task_flow on public.tasks;
create trigger a_task_flow before insert or update on public.tasks for each row execute function public.guard_task_flow();

-- Reassigning is logged (who gave the task to whom).
create or replace function public.log_task_assigned() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.assignee_id is not null and (tg_op = 'INSERT' or new.assignee_id is distinct from old.assignee_id) and auth.uid() is not null then
    insert into public.task_events (task_id, project_id, sprint_no, actor_id, kind, meta) values (new.id, new.project_id, new.sprint_no, auth.uid(), 'assigned', jsonb_build_object('assignee', new.assignee_id));
  end if;
  return new;
end $$;
drop trigger if exists z_task_assigned_log on public.tasks;
create trigger z_task_assigned_log after insert or update of assignee_id on public.tasks for each row execute function public.log_task_assigned();

-- ═════════ the three moves ═════════
create or replace function public.start_task(p_task uuid, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare t public.tasks; p public.projects; note text := btrim(coalesce(p_note, ''), E' \t\r\n');
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into t from public.tasks where id = p_task for update;
  if not found then raise exception 'Task not found'; end if;
  select * into p from public.projects where id = t.project_id;
  if t.assignee_id is distinct from auth.uid() then raise exception 'Only the person this task is assigned to can start it'; end if;
  if not public.is_project_member(t.project_id) then raise exception 'Task not found'; end if;
  if p.shipped_at is not null then raise exception 'This project has shipped'; end if;
  if p.sprint_started_at is null or t.sprint_no is distinct from p.sprint_number or p.sprint_completed_at is not null then raise exception 'This task is not part of the active sprint'; end if;
  if t.status <> 'todo' then raise exception 'This task has already been started'; end if;
  if char_length(note) < 10 then raise exception 'Tell your team what you plan to do: a sentence or two'; end if;
  if char_length(note) > 600 then raise exception 'Keep it to 600 characters'; end if;
  update public.tasks set status = 'doing', start_note = note, started_at = now(), started_by = auth.uid() where id = p_task;
  insert into public.task_events (task_id, project_id, sprint_no, actor_id, kind, body) values (p_task, t.project_id, t.sprint_no, auth.uid(), 'started', note);
  update public.projects set last_activity_at = now() where id = t.project_id;
end $$;

create or replace function public.submit_task(p_task uuid, p_summary text, p_link text default null, p_notes text default null) returns void
language plpgsql security definer set search_path = public as $$
declare t public.tasks; p public.projects; sm text := btrim(coalesce(p_summary, ''), E' \t\r\n'); lk text := nullif(btrim(coalesce(p_link, '')), ''); nt text := nullif(btrim(coalesce(p_notes, ''), E' \t\r\n'), '');
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into t from public.tasks where id = p_task for update;
  if not found then raise exception 'Task not found'; end if;
  select * into p from public.projects where id = t.project_id;
  if t.assignee_id is distinct from auth.uid() then raise exception 'Only the person this task is assigned to can submit it'; end if;
  if not public.is_project_member(t.project_id) then raise exception 'Task not found'; end if;
  if p.sprint_started_at is null or t.sprint_no is distinct from p.sprint_number or p.sprint_completed_at is not null then raise exception 'This task is not part of the active sprint'; end if;
  if t.status <> 'doing' then raise exception 'Start the task first: only a task in progress can be submitted'; end if;
  if char_length(sm) < 20 then raise exception 'Tell your founder what you completed, in a sentence or two'; end if;
  if char_length(sm) > 600 or char_length(coalesce(nt, '')) > 600 then raise exception 'Keep each answer to 600 characters'; end if;
  if lk is not null and (lk !~* '^https://[^ ]+$' or char_length(lk) > 300) then raise exception 'The link must start with https://'; end if;
  update public.tasks set status = 'review', submitted_summary = sm, submitted_at = now() where id = p_task;
  insert into public.task_events (task_id, project_id, sprint_no, actor_id, kind, body, meta) values (p_task, t.project_id, t.sprint_no, auth.uid(), 'submitted', sm, jsonb_strip_nulls(jsonb_build_object('link', lk, 'notes', nt)));
  if p.owner_id <> auth.uid() then
    insert into public.notifications (user_id, type, actor_id, project_id, detail) values (p.owner_id, 'task_in_review', auth.uid(), t.project_id, left(t.title || E'\n' || sm, 300));
  end if;
  update public.projects set last_activity_at = now() where id = t.project_id;
end $$;

create or replace function public.review_task(p_task uuid, p_decision text, p_feedback text default null) returns void
language plpgsql security definer set search_path = public as $$
declare t public.tasks; p public.projects; fb text := nullif(btrim(coalesce(p_feedback, ''), E' \t\r\n'), '');
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into t from public.tasks where id = p_task for update;
  if not found then raise exception 'Task not found'; end if;
  select * into p from public.projects where id = t.project_id;
  if p.owner_id is distinct from auth.uid() then raise exception 'Only the founder can approve work or ask for changes'; end if;
  if t.status <> 'review' then raise exception 'Only a task that is waiting for review can be reviewed'; end if;
  if p_decision not in ('approve', 'changes') then raise exception 'Choose approve or request changes'; end if;
  if char_length(coalesce(fb, '')) > 600 then raise exception 'Keep the feedback to 600 characters'; end if;
  if p_decision = 'changes' then
    if char_length(coalesce(fb, '')) < 10 then raise exception 'Say what needs to change: a sentence or two'; end if;
    update public.tasks set status = 'doing' where id = p_task;
    insert into public.task_events (task_id, project_id, sprint_no, actor_id, kind, body) values (p_task, t.project_id, t.sprint_no, auth.uid(), 'changes_requested', fb);
    if t.assignee_id is not null and t.assignee_id <> auth.uid() then
      insert into public.notifications (user_id, type, actor_id, project_id, detail) values (t.assignee_id, 'task_changes', auth.uid(), t.project_id, left(t.title || E'\n' || fb, 300));
    end if;
  else
    update public.tasks set status = 'done', approved_by = auth.uid(), approved_at = now(), blocked = false, blocked_reason = '' where id = p_task;
    insert into public.task_events (task_id, project_id, sprint_no, actor_id, kind, body) values (p_task, t.project_id, t.sprint_no, auth.uid(), 'approved', coalesce(fb, ''));
    if t.assignee_id is not null and t.assignee_id <> auth.uid() then
      insert into public.notifications (user_id, type, actor_id, project_id, detail) values (t.assignee_id, 'task_approved', auth.uid(), t.project_id, left(t.title, 120));
    end if;
  end if;
  update public.projects set last_activity_at = now() where id = t.project_id;
end $$;

-- ═════════ finishing a sprint and releasing the next ═════════
create or replace function public.complete_project_sprint(p_project uuid, p_review text default null) returns void
language plpgsql security definer set search_path = public as $$
declare p public.projects; n int; total int; todo int; doing int; rev int; r text := nullif(btrim(coalesce(p_review, ''), E' \t\r\n'), '');
begin
  select * into p from public.projects where id = p_project for update;
  if not found or p.owner_id is distinct from auth.uid() then raise exception 'Only the founder can complete a sprint'; end if;
  if p.sprint_started_at is null then raise exception 'There is no active sprint'; end if;
  if p.sprint_completed_at is not null then raise exception 'This sprint is already completed'; end if;
  if p.shipped_at is not null then raise exception 'This project has shipped'; end if;
  n := p.sprint_number;
  select count(*), count(*) filter (where status = 'todo'), count(*) filter (where status = 'doing'), count(*) filter (where status = 'review')
    into total, todo, doing, rev from public.tasks where project_id = p_project and sprint_no = n;
  if total = 0 then raise exception 'Add at least one task to this sprint before completing it'; end if;
  if todo + doing + rev > 0 then
    raise exception '% of % tasks are not approved yet (% to do, % in progress, % in review)', todo + doing + rev, total, todo, doing, rev;
  end if;
  if char_length(coalesce(r, '')) > 1000 then raise exception 'Keep the summary to 1000 characters'; end if;
  insert into public.sprint_reviews (project_id, number, started_at, planned_end, review, created_by)
  values (p_project, n, p.sprint_started_at, p.sprint_ends_on, coalesce(r, 'Sprint ' || n || ' completed: all ' || total || ' tasks approved.'), auth.uid())
  on conflict (project_id, number) do update set review = excluded.review, ended_at = now();
  update public.projects set sprint_completed_at = now(), last_activity_at = now() where id = p_project;
  insert into public.notifications (user_id, type, actor_id, project_id, detail)
  select m.user_id, 'sprint_ended', auth.uid(), p_project, 'Sprint ' || n from public.project_members m where m.project_id = p_project and m.user_id <> auth.uid();
end $$;

create or replace function public.release_next_sprint(p_project uuid, p_days int default 14, p_focus text default null) returns void
language plpgsql security definer set search_path = public as $$
declare p public.projects; today date := (now() at time zone 'utc')::date; n int; f text := nullif(btrim(coalesce(p_focus, ''), E' \t\r\n'), '');
begin
  select * into p from public.projects where id = p_project for update;
  if not found or p.owner_id is distinct from auth.uid() then raise exception 'Only the founder can release a sprint'; end if;
  if p.sprint_started_at is null then raise exception 'Start the first sprint first'; end if;
  if p.sprint_completed_at is null then raise exception 'Complete the current sprint before releasing the next one'; end if;
  if p.shipped_at is not null then raise exception 'This project has shipped'; end if;
  if p_days is null or p_days < 7 or p_days > 30 then raise exception 'A sprint can run 7 to 30 days'; end if;
  if char_length(coalesce(f, '')) > 500 then raise exception 'Keep the focus to 500 characters'; end if;
  n := p.sprint_number;
  update public.sprint_reviews set next_focus = f, next_days = p_days where project_id = p_project and number = n;
  update public.projects set sprint_number = n + 1, sprint_started_at = now(), sprint_days = p_days, sprint_ends_on = today + p_days, sprint_completed_at = null, last_activity_at = now() where id = p_project;
  insert into public.notifications (user_id, type, actor_id, project_id, detail)
  select m.user_id, 'sprint_started', auth.uid(), p_project, 'Sprint ' || (n + 1) from public.project_members m where m.project_id = p_project and m.user_id <> auth.uid();
end $$;

-- ═════════ who may call what ═════════
revoke all on function public.start_task(uuid, text), public.submit_task(uuid, text, text, text), public.review_task(uuid, text, text),
                       public.complete_project_sprint(uuid, text), public.release_next_sprint(uuid, int, text) from public, anon;
grant execute on function public.start_task(uuid, text), public.submit_task(uuid, text, text, text), public.review_task(uuid, text, text),
                          public.complete_project_sprint(uuid, text), public.release_next_sprint(uuid, int, text) to authenticated;
-- The old ways around the rules are closed.
revoke execute on function public.set_task_status(uuid, text, text) from authenticated;
revoke execute on function public.start_next_sprint(uuid, text, int, text) from authenticated;
