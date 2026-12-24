-- 035: The roadmap, its milestones and tasks, and consecutive sprints.
--   1. A project has a roadmap of any length (in weeks). It is worked through in sprints of at most 30 days each, one after another.
--      At the end of a sprint the founder writes a short review and starts the next one.
--   2. Milestones are the roadmap's big steps: a title, what it means, which weeks it covers, a deadline and an owner. The founder
--      approves them when posting (Assembly suggests a starting set) and can edit, reorder, add or remove them later.
--   3. Tasks live inside milestones: To Do → In Progress → In Review → Done. The founder creates and assigns them; the person assigned
--      moves their own task up to In Review; the founder (or an established teammate) marks it Done. A milestone is done when all its tasks are.
-- Run 034 first, on its own. Safe to re-run.

do $$ begin
  if not exists (select 1 from pg_enum e join pg_type t on t.oid = e.enumtypid where t.typname = 'notification_type' and e.enumlabel = 'task_in_review') then
    raise exception 'Run 034_enum_values_8.sql first, on its own, then run this file.'; end if;
end $$;

-- ═════════ 1. The roadmap and its sprints ═════════
alter table public.projects
  add column if not exists roadmap_weeks      int,
  add column if not exists roadmap_started_at timestamptz,
  add column if not exists sprint_number      int not null default 0;
do $$ begin
  alter table public.projects add constraint projects_roadmap_weeks check (roadmap_weeks is null or roadmap_weeks between 1 and 104);
exception when duplicate_object then null; end $$;

-- Only the sprint functions can set when the roadmap and the current sprint started, or which sprint it is.
create or replace function public.guard_sprint_start() returns trigger language plpgsql as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then new.sprint_started_at := null; new.roadmap_started_at := null; new.sprint_number := 0;
    else new.sprint_started_at := old.sprint_started_at; new.roadmap_started_at := old.roadmap_started_at; new.sprint_number := old.sprint_number; end if;
  end if;
  return new;
end $$;

create table if not exists public.sprint_reviews (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects (id) on delete cascade,
  number      int not null check (number >= 1),
  started_at  timestamptz not null,
  ended_at    timestamptz not null default now(),
  planned_end date,
  review      text not null check (char_length(btrim(review)) between 1 and 1000),
  next_focus  text check (next_focus is null or char_length(next_focus) <= 500),
  next_days   int check (next_days is null or next_days between 7 and 30),
  created_by  uuid references public.profiles (id) on delete set null,
  unique (project_id, number)
);
alter table public.sprint_reviews enable row level security;
revoke all on public.sprint_reviews from anon, authenticated;
grant select on public.sprint_reviews to authenticated;
drop policy if exists "sprint reviews team read" on public.sprint_reviews;
create policy "sprint reviews team read" on public.sprint_reviews for select to authenticated using (public.is_project_member(project_id));

-- ═════════ 2. Milestones: what, when, who ═════════
alter table public.milestones
  add column if not exists details    text,
  add column if not exists start_week int,
  add column if not exists end_week   int;
do $$ begin
  alter table public.milestones add constraint milestones_roadmap_fields check (
    (details is null or char_length(details) <= 300)
    and (start_week is null or start_week between 1 and 104) and (end_week is null or end_week between 1 and 104)
    and (start_week is null or end_week is null or start_week <= end_week));
exception when duplicate_object then null; end $$;

-- ═════════ 3. Tasks: To Do → In Progress → In Review → Done ═════════
alter table public.tasks add column if not exists status_changed_at timestamptz;
do $$ declare c record; begin
  for c in select conname from pg_constraint where conrelid = 'public.tasks'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%todo%' loop
    execute format('alter table public.tasks drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.tasks add constraint tasks_status check (status in ('todo', 'doing', 'review', 'done'));
update public.tasks set status_changed_at = coalesce(completed_at, created_at) where status_changed_at is null;

create or replace function public.task_completed_stamp() returns trigger language plpgsql as $$
begin
  if new.status = 'done' and (tg_op = 'INSERT' or old.status <> 'done') then new.completed_at := now();
  elsif new.status <> 'done' then new.completed_at := null; end if;
  if tg_op = 'INSERT' or new.status is distinct from old.status then new.status_changed_at := now(); end if;
  return new;
end $$;

-- A task belongs to its project's milestones only, and to people on the team only.
create or replace function public.guard_task() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' then
    new.project_id := old.project_id;
    new.created_by := old.created_by;
  end if;
  if new.assignee_id is not null and (tg_op = 'INSERT' or new.assignee_id is distinct from old.assignee_id) then
    if not exists (select 1 from public.project_members m where m.project_id = new.project_id and m.user_id = new.assignee_id) then
      raise exception 'Tasks can only be assigned to people on the team';
    end if;
  end if;
  if new.milestone_id is not null and (tg_op = 'INSERT' or new.milestone_id is distinct from old.milestone_id) then
    if not exists (select 1 from public.milestones ms where ms.id = new.milestone_id and ms.project_id = new.project_id) then
      raise exception 'That milestone isn’t part of this project';
    end if;
  end if;
  return new;
end $$;

-- The founder creates, edits, assigns and deletes tasks. Everyone else moves their own task through set_task_status().
drop policy if exists "tasks members create" on public.tasks;
drop policy if exists "tasks members update" on public.tasks;
drop policy if exists "tasks delete" on public.tasks;
drop policy if exists "tasks owner insert" on public.tasks;
drop policy if exists "tasks owner update" on public.tasks;
drop policy if exists "tasks owner delete" on public.tasks;
create policy "tasks owner insert" on public.tasks for insert to authenticated with check (public.owns_project(project_id) and created_by = auth.uid());
create policy "tasks owner update" on public.tasks for update to authenticated using (public.owns_project(project_id)) with check (public.owns_project(project_id));
create policy "tasks owner delete" on public.tasks for delete to authenticated using (public.owns_project(project_id));

create or replace function public.set_task_status(p_task uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
declare t public.tasks; p public.projects; is_owner boolean;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into t from public.tasks where id = p_task;
  if not found or not public.is_project_member(t.project_id) then raise exception 'Task not found'; end if;
  select * into p from public.projects where id = t.project_id;
  if p.shipped_at is not null then raise exception 'This project has shipped'; end if;
  if p_status not in ('todo', 'doing', 'review', 'done') then raise exception 'Choose To Do, In Progress, In Review or Done'; end if;
  if p_status = t.status then return; end if;
  is_owner := p.owner_id = auth.uid();
  if not is_owner then
    if t.assignee_id = auth.uid() then
      if p_status = 'done' then raise exception 'Move it to In Review: the founder or a teammate marks it done'; end if;
    elsif t.status = 'review' and p_status in ('done', 'doing') and public._can_review(t.project_id, auth.uid()) then
      null;   -- an established teammate approves it, or sends it back
    else
      raise exception 'Only the person it’s assigned to, or the founder, can move this task';
    end if;
  end if;
  update public.tasks set status = p_status, blocked = case when p_status = 'done' then false else blocked end,
                          blocked_reason = case when p_status = 'done' then '' else blocked_reason end where id = p_task;
  if p_status = 'review' and p.owner_id <> auth.uid() then
    insert into public.notifications (user_id, type, actor_id, project_id, detail) values (p.owner_id, 'task_in_review', auth.uid(), t.project_id, left(t.title, 120));
  end if;
  update public.projects set last_activity_at = now() where id = t.project_id;
end $$;

create or replace function public.set_task_blocked(p_task uuid, p_blocked boolean, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare t public.tasks; r text := btrim(coalesce(p_reason, ''), E' \t\r\n');
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into t from public.tasks where id = p_task;
  if not found or not (t.assignee_id = auth.uid() or public.owns_project(t.project_id)) then raise exception 'Only the person it’s assigned to, or the founder, can mark this task blocked'; end if;
  if t.status = 'done' and coalesce(p_blocked, false) then raise exception 'A finished task can’t be blocked'; end if;
  if coalesce(p_blocked, false) and r = '' then raise exception 'Say what is blocking it'; end if;
  if char_length(r) > 200 then raise exception 'Keep it to 200 characters'; end if;
  update public.tasks set blocked = coalesce(p_blocked, false), blocked_reason = case when coalesce(p_blocked, false) then r else '' end where id = p_task;
end $$;

-- A milestone with tasks is done exactly when all of its tasks are. (A milestone without tasks is ticked by hand.)
create or replace function public.milestone_from_tasks() returns trigger
language plpgsql security definer set search_path = public as $$
declare ids uuid[] := array[]::uuid[]; m uuid;
begin
  if tg_op in ('INSERT', 'UPDATE') and new.milestone_id is not null then ids := ids || new.milestone_id; end if;
  if tg_op in ('UPDATE', 'DELETE') and old.milestone_id is not null then ids := ids || old.milestone_id; end if;
  foreach m in array ids loop
    update public.milestones ms set done = x.all_done
      from (select bool_and(status = 'done') as all_done from public.tasks where milestone_id = m) x
     where ms.id = m and x.all_done is not null and ms.done is distinct from x.all_done;
  end loop;
  return null;
end $$;
drop trigger if exists z_milestone_from_tasks on public.tasks;
create trigger z_milestone_from_tasks after insert or update or delete on public.tasks for each row execute function public.milestone_from_tasks();

-- ═════════ 4. Starting the roadmap (Sprint 1) ═════════
-- Older projects that never approved a roadmap get a plain four-step one, with starter tasks, spread across their timeline.
create or replace function public._seed_roadmap(p_project uuid, p_start date, p_weeks int) returns void
language plpgsql security definer set search_path = public as $$
declare w int := greatest(1, p_weeks); pos int; mid uuid; i int; s int; e int;
  titles text[] := array['Planning & Design', 'Core Development', 'Integration & Testing', 'Launch'];
  details text[] := array['Define features, user flows, UI/UX and architecture.', 'Build the frontend, backend and database.',
                          'Connect the pieces, fix bugs and test it end to end.', 'Deploy it and prepare the final showcase.'];
  tasks text[][] := array[array['Agree the feature list', 'Sketch the main user flows'], array['Set up the project and authentication', 'Build the main screens'],
                          array['Connect the frontend to the backend', 'Test the main flows and fix bugs'], array['Deploy to production', 'Prepare the demo and showcase']];
begin
  select coalesce(max(position), -1) + 1 into pos from public.milestones where project_id = p_project;
  for i in 1 .. 4 loop
    s := least(w, floor(w * (i - 1) / 4.0)::int + 1); e := least(w, greatest(s, ceil(w * i / 4.0)::int));   -- 8 weeks: 1–2, 3–4, 5–6, 7–8
    insert into public.milestones (project_id, title, details, target, done, position, start_week, end_week, target_on)
    values (p_project, titles[i], details[i], case when s = e then 'Week ' || s else 'Weeks ' || s || '–' || e end, false, pos, s, e, p_start + e * 7 - 1)
    returning id into mid;
    insert into public.tasks (project_id, title, milestone_id, created_by) select p_project, x, mid, null from unnest(tasks[i:i]) x;
    pos := pos + 1;
  end loop;
end $$;
revoke all on function public._seed_roadmap(uuid, date, int) from public, anon, authenticated;

create or replace function public.start_project_sprint(p_project uuid) returns void
language plpgsql security definer set search_path = public as $$
declare p public.projects; today date := (now() at time zone 'utc')::date; days int; legacy int; new_end date; team int;
begin
  select * into p from public.projects where id = p_project;
  if not found or p.owner_id is distinct from auth.uid() then raise exception 'Only the founder can start the sprint'; end if;
  if p.sprint_started_at is not null then raise exception 'The sprint has already started'; end if;
  if p.shipped_at is not null then raise exception 'This project has already shipped'; end if;
  select count(*) into team from public.project_members where project_id = p_project;
  if team < 2 then raise exception 'Accept at least one teammate before starting the sprint'; end if;

  legacy := case when p.sprint_ends_on is not null then p.sprint_ends_on - (p.created_at at time zone 'utc')::date end;
  days := coalesce(p.sprint_days, case when legacy between 7 and 30 then legacy end, 30);
  new_end := today + days;

  update public.projects set sprint_started_at = now(), roadmap_started_at = coalesce(roadmap_started_at, now()), sprint_number = 1,
                             sprint_days = days, sprint_ends_on = new_end, last_activity_at = now() where id = p_project;
  if not exists (select 1 from public.milestones where project_id = p_project) then
    perform public._seed_roadmap(p_project, today, coalesce(p.roadmap_weeks, ceil(days / 7.0)::int));
  end if;
  -- Milestones planned in weeks get real deadlines now that week 1 has a date.
  update public.milestones set target_on = today + end_week * 7 - 1 where project_id = p_project and target_on is null and end_week is not null;
  perform public.mark_progress(p_project);

  insert into public.notifications (user_id, type, actor_id, project_id, detail)
  select m.user_id, 'sprint_started', auth.uid(), p_project, 'Sprint 1' from public.project_members m where m.project_id = p_project and m.user_id <> auth.uid();
end $$;

-- ═════════ 5. The next sprint: review this one, then go again ═════════
create or replace function public.start_next_sprint(p_project uuid, p_review text, p_days int, p_focus text default null) returns void
language plpgsql security definer set search_path = public as $$
declare p public.projects; today date := (now() at time zone 'utc')::date; r text := btrim(coalesce(p_review, ''), E' \t\r\n'); f text := nullif(btrim(coalesce(p_focus, ''), E' \t\r\n'), ''); n int;
begin
  select * into p from public.projects where id = p_project;
  if not found or p.owner_id is distinct from auth.uid() then raise exception 'Only the founder can start the next sprint'; end if;
  if p.sprint_started_at is null then raise exception 'Start the first sprint first'; end if;
  if p.shipped_at is not null then raise exception 'This project has already shipped'; end if;
  if r = '' then raise exception 'Write a short review of this sprint first'; end if;
  if char_length(r) > 1000 then raise exception 'Keep the review to 1000 characters'; end if;
  if f is not null and char_length(f) > 500 then raise exception 'Keep the focus to 500 characters'; end if;
  if p_days is null or p_days < 7 or p_days > 30 then raise exception 'A sprint can run 7 to 30 days'; end if;
  n := greatest(1, p.sprint_number);
  insert into public.sprint_reviews (project_id, number, started_at, planned_end, review, next_focus, next_days, created_by)
  values (p_project, n, p.sprint_started_at, p.sprint_ends_on, r, f, p_days, auth.uid());
  update public.projects set sprint_started_at = now(), sprint_days = p_days, sprint_ends_on = today + p_days, sprint_number = n + 1, last_activity_at = now()
   where id = p_project;
  insert into public.notifications (user_id, type, actor_id, project_id, detail)
  select m.user_id, 'sprint_started', auth.uid(), p_project, 'Sprint ' || (n + 1) from public.project_members m where m.project_id = p_project and m.user_id <> auth.uid();
end $$;

-- ═════════ 6. Check-ins and the badge count from the roadmap's start, not each sprint's ═════════
create or replace function public.pulse_missed_streak(p_project uuid, p_user uuid, p_at timestamptz default now()) returns int
language plpgsql stable security definer set search_path = public as $$
declare base timestamptz; c0 timestamptz := public.pulse_cycle_start(p_at); k int := 1; streak int := 0; cs timestamptz;
begin
  select greatest(coalesce(p.roadmap_started_at, p.sprint_started_at), m.joined_at, m.reinstated_at) into base
    from public.projects p join public.project_members m on m.project_id = p.id and m.user_id = p_user where p.id = p_project and p.sprint_started_at is not null;
  if base is null then return 0; end if;
  while k <= 12 loop
    cs := c0 - interval '7 days' * k;
    exit when cs < base;
    exit when exists (select 1 from public.pulse_checkins where project_id = p_project and user_id = p_user and cycle_start = cs);
    streak := streak + 1; k := k + 1;
  end loop;
  return streak;
end $$;
revoke all on function public.pulse_missed_streak(uuid, uuid, timestamptz) from public, anon, authenticated;

create or replace function public._badge_eligible(p_project uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.projects p where p.id = p_project and p.sprint_started_at is not null and coalesce(p.roadmap_started_at, p.sprint_started_at) <= now() - interval '7 days')
     and exists (select 1 from public.project_members m where m.project_id = p_project and m.user_id = p_user and m.joined_at <= now() - interval '7 days')
     and exists (select 1 from public.contributions c where c.project_id = p_project and c.user_id = p_user and c.left_at is null)
     and (select count(*) from public.pulse_checkins k where k.project_id = p_project and k.user_id = p_user) >= 2
     and exists (select 1 from public.pulse_checkins k where k.project_id = p_project and k.user_id = p_user and k.status = 'completed'
                    and k.review_status = 'acknowledged' and k.proof_url is not null and btrim(k.summary, E' \t\r\n') <> '')
     and public.pulse_missed_streak(p_project, p_user) < 2
$$;
revoke all on function public._badge_eligible(uuid, uuid) from public, anon, authenticated;

do $$ declare f text; begin
  foreach f in array array['set_task_status(uuid, text)', 'set_task_blocked(uuid, boolean, text)', 'start_next_sprint(uuid, text, integer, text)', 'start_project_sprint(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- Push wording for the new notification (the rest is unchanged from 033).
create or replace function public.push_notification() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare title text; body text; actor text; pname text; msgs jsonb;
begin
  begin
    if new.type = 'new_project' then return new; end if;
    select name into actor from public.profiles where id = new.actor_id;
    select name into pname from public.projects where id = new.project_id;
    actor := coalesce(actor, 'Someone'); pname := coalesce(pname, 'a project');
    title := case new.type::text
      when 'application_received' then 'New application'
      when 'application_accepted' then 'You’re in!'
      when 'application_declined' then 'Application update'
      when 'application_waiting' then 'An application is about to expire'
      when 'application_expired' then 'Application expired'
      when 'first_update_reminder' then 'Share your first update'
      when 'member_joined' then pname
      when 'vouch_received' then 'You got a vouch'
      when 'sprint_started' then 'The sprint has started'
      when 'badge_earned' then 'You earned a badge'
      when 'project_shipped' then pname || ' shipped'
      when 'intro_scheduled' then 'Intro chat scheduled'
      when 'pulse_due' then 'Weekly check-in is open'
      when 'pulse_missed' then 'You missed a check-in'
      when 'pulse_flagged' then 'A teammate has gone quiet'
      when 'pulse_blocked' then 'A teammate is blocked'
      when 'member_reinstated' then 'You’re back on the team'
      when 'contribution_acknowledged' then 'A teammate acknowledged your work'
      when 'contribution_disputed' then 'A contribution was questioned'
      when 'contribution_clarified' then 'A clarification was added'
      when 'contribution_resolved' then 'Your dispute was resolved'
      when 'task_in_review' then 'A task is ready for review'
      when 'task_assigned' then 'New task for you'
      else pname end;
    body := case new.type::text
      when 'application_received' then actor || ' applied to ' || pname
      when 'application_accepted' then pname || ' accepted you. Open the workspace.'
      when 'application_declined' then 'There’s an update on your ' || pname || ' application.'
      when 'application_waiting' then 'An application to ' || pname || ' expires within a day. Accept or decline it.'
      when 'application_expired' then 'Your ' || pname || ' application expired after 48 hours. You can apply again.'
      when 'first_update_reminder' then 'Teams that post an early update stay active. Tell ' || pname || ' what you’ve done so far.'
      when 'member_joined' then actor || ' joined the team'
      when 'project_update' then actor || ' posted an update'
      when 'milestone_done' then 'Milestone reached' || coalesce(': ' || new.detail, '')
      when 'vouch_received' then actor || ' vouched for your work on ' || pname
      when 'member_left' then actor || ' left ' || pname
      when 'member_removed' then 'You were removed from ' || pname
      when 'intro_scheduled' then actor || ' would like a quick intro chat about ' || pname
      when 'badge_earned' then 'Verified 30-Day Builder, for shipping ' || pname || '.'
      when 'project_shipped' then 'The sprint is done and ' || pname || ' is live in the showcase.'
      when 'sprint_started' then actor || ' started the ' || pname || ' sprint. Check the plan.'
      when 'pulse_due' then 'Check in on ' || pname || ' with a link to what you did this week.'
      when 'pulse_missed' then 'You missed last week’s check-in on ' || pname || '. Two in a row and the founder can re-open your role.'
      when 'pulse_flagged' then actor || ' has missed two check-ins on ' || pname || '. You can re-open their role.'
      when 'pulse_blocked' then actor || ' is blocked on ' || pname || coalesce(': ' || new.detail, '')
      when 'member_reinstated' then actor || ' reinstated you on ' || pname || '. Your check-in record starts fresh.'
      when 'contribution_acknowledged' then actor || ' acknowledged your contribution to ' || pname
      when 'contribution_disputed' then actor || ' questioned a contribution on ' || pname || coalesce(': ' || new.detail, '')
      when 'contribution_clarified' then actor || ' answered a question about their contribution on ' || pname
      when 'contribution_resolved' then actor || ' resolved the question about your contribution on ' || pname
      when 'task_in_review' then actor || ' moved “' || coalesce(new.detail, 'a task') || '” to In Review on ' || pname
      else 'You have a new notification' end;
    select jsonb_agg(jsonb_build_object('to', t.token, 'title', title, 'body', left(body, 180), 'sound', 'default', 'data', jsonb_build_object('notificationId', new.id, 'type', new.type)))
      into msgs from public.push_tokens t where t.user_id = new.user_id;
    if msgs is not null then
      perform net.http_post(url := 'https://exp.host/--/api/v2/push/send', body := msgs, headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb);
    end if;
  exception when others then
    null;
  end;
  return new;
end $$;
revoke all on function public.push_notification() from public, anon, authenticated;

notify pgrst, 'reload schema';
