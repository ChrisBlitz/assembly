-- 027: The sprint workspace.
--   1. Starting a sprint (needs the GitHub, Figma and Discord links and at least one teammate) seeds a 4-week checklist.
--   2. Checklist items can have an owner, and that owner (or the founder) ticks them.
--   3. The Sunday Pulse Check: every member checks in once per weekly cycle (Sunday 12:00 UTC to the next) with proof, or says they are blocked.
--      Missing one cycle is a warning, two in a row is flagged, and the founder can then re-open that person's role.
--   4. Check-ins count as recorded work for credit, confirmations and vouches.
-- Run 026 first, on its own. Safe to re-run.

-- ═════════ 1. Starting the sprint ═════════
alter table public.projects add column if not exists sprint_started_at timestamptz;

-- The 30-day cap now counts from the day the sprint starts (before that, from the day the project was posted).
create or replace function public.guard_project_blueprint() returns trigger language plpgsql as $$
declare words int; base date;
begin
  if tg_op = 'INSERT' or new.name is distinct from old.name then
    if char_length(btrim(new.name)) > 60 then raise exception 'The title can be up to 60 characters'; end if;
  end if;
  if tg_op = 'INSERT' or new.tagline is distinct from old.tagline then
    if char_length(btrim(new.tagline)) > 140 then raise exception 'The one-line pitch can be up to 140 characters'; end if;
  end if;
  if tg_op = 'INSERT' or new.description is distinct from old.description then
    words := coalesce(array_length(regexp_split_to_array(btrim(new.description, E' \t\r\n'), '\s+'), 1), 0);
    if btrim(new.description, E' \t\r\n') = '' then words := 0; end if;
    if words > 300 then raise exception 'The problem and solution can be up to 300 words'; end if;
  end if;
  if new.sprint_ends_on is not null and (tg_op = 'INSERT' or new.sprint_ends_on is distinct from old.sprint_ends_on) then
    base := coalesce(new.sprint_started_at, new.created_at)::date;
    if new.sprint_ends_on < base then raise exception 'The sprint cannot end before it starts'; end if;
    if new.sprint_ends_on > base + 30 then raise exception 'A sprint can run at most 30 days'; end if;
  end if;
  return new;
end $$;

-- Only start_project_sprint() can set the start time.
create or replace function public.guard_sprint_start() returns trigger language plpgsql as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then new.sprint_started_at := null; else new.sprint_started_at := old.sprint_started_at; end if;
  end if;
  return new;
end $$;
drop trigger if exists a_guard_sprint_start on public.projects;
create trigger a_guard_sprint_start before insert or update on public.projects for each row execute function public.guard_sprint_start();

-- Checklist items: a title, done or not, and an owner.
alter table public.milestones add column if not exists assignee_id uuid references public.profiles (id) on delete set null;

create or replace function public.guard_checklist_owner() returns trigger language plpgsql as $$
begin
  if new.assignee_id is not null and (tg_op = 'INSERT' or new.assignee_id is distinct from old.assignee_id) then
    if not exists (select 1 from public.project_members m where m.project_id = new.project_id and m.user_id = new.assignee_id) then
      raise exception 'Only people on the team can own a checklist item';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists a_guard_checklist_owner on public.milestones;
create trigger a_guard_checklist_owner before insert or update on public.milestones for each row execute function public.guard_checklist_owner();

-- The standard software sprint, as four weekly sections. Each week ends a quarter of the way through the sprint.
create or replace function public._seed_sprint_checklist(p_project uuid, p_start date, p_end date) returns void
language plpgsql security definer set search_path = public as $$
declare span int := greatest(4, p_end - p_start); pos int; w int; t text; items text[][] := array[
  array['1', 'Architecture setup'], array['1', 'Auth'], array['1', 'Wireframes'],
  array['2', 'Core API endpoints'], array['2', 'Key UI views'],
  array['3', 'End-to-end system integration'], array['3', 'Polish'],
  array['4', 'Staging deployment'], array['4', 'QA'], array['4', 'Public launch']];
begin
  select coalesce(max(position), -1) + 1 into pos from public.milestones where project_id = p_project;
  for i in 1 .. array_length(items, 1) loop
    w := items[i][1]::int; t := items[i][2];
    insert into public.milestones (project_id, title, target, done, position, phase, target_on)
    values (p_project, t, 'Week ' || w, false, pos, 'Week ' || w, p_start + round(span * w / 4.0)::int);
    pos := pos + 1;
  end loop;
end $$;
revoke all on function public._seed_sprint_checklist(uuid, date, date) from public, anon, authenticated;

create or replace function public.start_project_sprint(p_project uuid) returns void
language plpgsql security definer set search_path = public as $$
declare p public.projects; today date := current_date; new_end date; team int; has_weeks boolean;
begin
  select * into p from public.projects where id = p_project;
  if not found or p.owner_id is distinct from auth.uid() then raise exception 'Only the founder can start the sprint'; end if;
  if p.sprint_started_at is not null then raise exception 'The sprint has already started'; end if;
  if p.shipped_at is not null then raise exception 'This project has already shipped'; end if;
  if coalesce(btrim(p.github_url), '') = '' or coalesce(btrim(p.figma_url), '') = '' or coalesce(btrim(p.discord_url), '') = '' then
    raise exception 'Add the GitHub, Figma and Discord links before starting the sprint';
  end if;
  select count(*) into team from public.project_members where project_id = p_project;
  if team < 2 then raise exception 'Accept at least one teammate before starting the sprint'; end if;

  -- The founder's end date stands if it still leaves a week or more and is within 30 days; otherwise the full 30 days.
  new_end := coalesce(p.sprint_ends_on, today + 30);
  if new_end < today + 7 or new_end > today + 30 then new_end := today + 30; end if;

  update public.projects set sprint_started_at = now(), sprint_ends_on = new_end, last_activity_at = now() where id = p_project;
  select exists (select 1 from public.milestones where project_id = p_project and phase ~ '^Week [1-4]$') into has_weeks;
  if not has_weeks then perform public._seed_sprint_checklist(p_project, today, new_end); end if;
  perform public.mark_progress(p_project);

  insert into public.notifications (user_id, type, actor_id, project_id)
  select m.user_id, 'sprint_started', auth.uid(), p_project from public.project_members m where m.project_id = p_project and m.user_id <> auth.uid();
end $$;

-- Scheduling an intro chat now tells the applicant with a notification (there are no direct messages any more).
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
  if p_at is not null then
    insert into public.notifications (user_id, type, actor_id, project_id, application_id, detail)
    values (a.applicant_id, 'intro_scheduled', auth.uid(), a.project_id, p_app, p_at::text);
  end if;
end $$;

-- ═════════ 2. Ticking checklist items ═════════
-- The founder ticks anything. Someone else can tick only the items they own. (Direct edits stay founder-only.)
create or replace function public.set_checklist_item(p_id uuid, p_done boolean) returns void
language plpgsql security definer set search_path = public as $$
declare m public.milestones;
begin
  select * into m from public.milestones where id = p_id;
  if not found then raise exception 'Checklist item not found'; end if;
  -- coalesce: an item nobody owns has assignee_id NULL, and NULL = x is NULL (not false), which would let the check slip through
  if not (public.owns_project(m.project_id) or (coalesce(m.assignee_id = auth.uid(), false) and public.is_project_member(m.project_id))) then
    raise exception 'Only the founder, or whoever owns this item, can tick it';
  end if;
  update public.milestones set done = coalesce(p_done, false) where id = p_id;
end $$;

-- ═════════ 3. The Pulse Check ═════════
-- A cycle runs from one Sunday 12:00 UTC to the next. The anchor is a known Sunday at noon UTC.
create or replace function public.pulse_cycle_start(p_at timestamptz default now()) returns timestamptz
language sql immutable as $$
  select timestamptz '2024-01-07 12:00:00+00' + interval '7 days' * floor(extract(epoch from (p_at - timestamptz '2024-01-07 12:00:00+00')) / 604800)
$$;

create table if not exists public.pulse_checkins (
  id           uuid primary key default gen_random_uuid(),
  project_id   uuid not null references public.projects (id) on delete cascade,
  user_id      uuid not null references public.profiles (id) on delete cascade,
  cycle_start  timestamptz not null,
  status       text not null check (status in ('active', 'blocked')),
  proof_url    text check (proof_url is null or (proof_url ~* '^https://' and char_length(proof_url) <= 300)),
  summary      text not null check (char_length(btrim(summary, E' \t\r\n')) between 1 and 200),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (project_id, user_id, cycle_start),
  check (status = 'blocked' or proof_url is not null)
);
create index if not exists pulse_checkins_project_idx on public.pulse_checkins (project_id, cycle_start desc);
alter table public.pulse_checkins enable row level security;
revoke all on public.pulse_checkins from anon, authenticated;
grant select on public.pulse_checkins to authenticated;
drop policy if exists "pulse team read" on public.pulse_checkins;
create policy "pulse team read" on public.pulse_checkins for select to authenticated using (public.is_project_member(project_id));

alter table public.contributions add column if not exists checkins_count int not null default 0;

create or replace function public.submit_pulse_checkin(p_project uuid, p_status text, p_url text, p_summary text) returns void
language plpgsql security definer set search_path = public as $$
declare p public.projects; cyc timestamptz := public.pulse_cycle_start(); s text := btrim(coalesce(p_summary, ''), E' \t\r\n'); had boolean; who text;
begin
  select * into p from public.projects where id = p_project;
  if not found or auth.uid() is null or not public.is_project_member(p_project) then raise exception 'Only people on the team can check in'; end if;
  if p.sprint_started_at is null then raise exception 'The sprint hasn’t started yet'; end if;
  if p.shipped_at is not null then raise exception 'This project has shipped'; end if;
  if p_status not in ('active', 'blocked') then raise exception 'Choose Active or Blocked'; end if;
  if s = '' then raise exception 'Add a one-sentence summary'; end if;
  if char_length(s) > 200 then raise exception 'Keep the summary to 200 characters'; end if;
  if p_status = 'active' and (p_url is null or p_url !~* '^https://' or char_length(p_url) > 300) then
    raise exception 'Add a link that starts with https:// (a pull request, Figma frame or staging URL)'; end if;

  select exists (select 1 from public.pulse_checkins where project_id = p_project and user_id = auth.uid() and cycle_start = cyc) into had;
  insert into public.pulse_checkins (project_id, user_id, cycle_start, status, proof_url, summary)
  values (p_project, auth.uid(), cyc, p_status, case when p_status = 'active' then p_url end, s)
  on conflict (project_id, user_id, cycle_start) do update
    set status = excluded.status, proof_url = excluded.proof_url, summary = excluded.summary, updated_at = now();
  if not had then update public.contributions set checkins_count = checkins_count + 1 where project_id = p_project and user_id = auth.uid(); end if;

  update public.projects set last_activity_at = now() where id = p_project;
  if p_status = 'active' then perform public.mark_progress(p_project); end if;
  if p_status = 'blocked' and p.owner_id <> auth.uid() and not exists (
    select 1 from public.notifications n where n.user_id = p.owner_id and n.type = 'pulse_blocked' and n.actor_id = auth.uid() and n.project_id = p_project and n.created_at >= cyc) then
    insert into public.notifications (user_id, type, actor_id, project_id, detail) values (p.owner_id, 'pulse_blocked', auth.uid(), p_project, left(s, 120));
  end if;
end $$;

-- How many completed cycles in a row has this person missed? A cycle only counts against someone who was on the team,
-- with the sprint running, from its very start. Looking back at most 12 cycles.
create or replace function public.pulse_missed_streak(p_project uuid, p_user uuid, p_at timestamptz default now()) returns int
language plpgsql stable security definer set search_path = public as $$
declare base timestamptz; c0 timestamptz := public.pulse_cycle_start(p_at); k int := 1; streak int := 0; cs timestamptz;
begin
  select greatest(p.sprint_started_at, m.joined_at) into base
    from public.projects p join public.project_members m on m.project_id = p.id and m.user_id = p_user where p.id = p_project;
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

drop function if exists public.pulse_status(uuid);   -- its columns changed in 031, so a re-run must replace it
create or replace function public.pulse_status(p_project uuid) returns table (
  user_id uuid, role_title text, is_owner boolean, joined_at timestamptz,
  last_checkin_at timestamptz, last_status text, last_proof_url text, last_summary text,
  missed_streak int, checked_in_now boolean, health text
) language plpgsql stable security definer set search_path = public as $$
declare cyc timestamptz := public.pulse_cycle_start();
begin
  if not public.is_project_member(p_project) then return; end if;
  return query
    select m.user_id, m.role_title, (m.user_id = p.owner_id), m.joined_at,
           l.updated_at, l.status, l.proof_url, l.summary,
           public.pulse_missed_streak(p_project, m.user_id),
           exists (select 1 from public.pulse_checkins c where c.project_id = p_project and c.user_id = m.user_id and c.cycle_start = cyc),
           case when p.sprint_started_at is null then 'active'
                when public.pulse_missed_streak(p_project, m.user_id) >= 2 then 'flagged'
                when public.pulse_missed_streak(p_project, m.user_id) = 1 then 'warning'
                else 'active' end
      from public.projects p
      join public.project_members m on m.project_id = p.id
      left join lateral (select c.updated_at, c.status, c.proof_url, c.summary from public.pulse_checkins c where c.project_id = p.id and c.user_id = m.user_id order by c.cycle_start desc limit 1) l on true
     where p.id = p_project
     order by (m.user_id = p.owner_id) desc, m.joined_at;
end $$;

-- Re-open a role: only for a teammate who has missed two check-ins in a row. They are removed, the role card goes back to the
-- public discovery feed, and the project is marked as recruiting again.
create or replace function public.reopen_role(p_project uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare p public.projects; mem public.project_members; before_open int; after_open int;
begin
  select * into p from public.projects where id = p_project;
  if not found or p.owner_id is distinct from auth.uid() then raise exception 'Only the founder can re-open a role'; end if;
  if p_user = p.owner_id then raise exception 'You can’t re-open your own role'; end if;
  select * into mem from public.project_members where project_id = p_project and user_id = p_user;
  if not found then raise exception 'They aren’t on this team'; end if;
  if p.sprint_started_at is null or public.pulse_missed_streak(p_project, p_user) < 2 then
    raise exception 'A role can be re-opened once someone has missed two check-ins in a row'; end if;

  select count(*) into before_open from public.project_roles where project_id = p_project and not filled;
  perform public.remove_member(p_project, p_user);   -- also re-opens the role they were accepted into, and tells them
  select count(*) into after_open from public.project_roles where project_id = p_project and not filled;
  if after_open = before_open then   -- they joined some other way: re-open the role with the same title
    update public.project_roles set filled = false where id = (select id from public.project_roles where project_id = p_project and filled and title = mem.role_title limit 1);
  end if;
  update public.projects set recruiting = true, last_activity_at = now() where id = p_project;
end $$;

-- Every Sunday 12:00 UTC: tell the founder who is flagged, tell people who missed a check-in, and open the new cycle for everyone.
create or replace function public.send_pulse_prompts() returns jsonb
language plpgsql security definer set search_path = public as $$
declare cyc timestamptz := public.pulse_cycle_start(); due_n int := 0; miss_n int := 0; flag_n int := 0; r record;
begin
  for r in
    select p.id as project_id, p.owner_id, m.user_id, public.pulse_missed_streak(p.id, m.user_id) as streak
      from public.projects p join public.project_members m on m.project_id = p.id
     where p.sprint_started_at is not null and p.shipped_at is null and p.lifecycle = 'active' and p.sprint_ends_on >= current_date - 7
  loop
    if r.streak >= 2 and r.user_id <> r.owner_id and not exists (
        select 1 from public.notifications n where n.user_id = r.owner_id and n.type = 'pulse_flagged' and n.actor_id = r.user_id and n.project_id = r.project_id and n.created_at >= cyc) then
      insert into public.notifications (user_id, type, actor_id, project_id) values (r.owner_id, 'pulse_flagged', r.user_id, r.project_id); flag_n := flag_n + 1;
    end if;
    if r.streak >= 1 and not exists (
        select 1 from public.notifications n where n.user_id = r.user_id and n.type = 'pulse_missed' and n.project_id = r.project_id and n.created_at >= cyc) then
      insert into public.notifications (user_id, type, project_id) values (r.user_id, 'pulse_missed', r.project_id); miss_n := miss_n + 1;
    end if;
    if not exists (select 1 from public.notifications n where n.user_id = r.user_id and n.type = 'pulse_due' and n.project_id = r.project_id and n.created_at >= cyc) then
      insert into public.notifications (user_id, type, project_id) values (r.user_id, 'pulse_due', r.project_id); due_n := due_n + 1;
    end if;
  end loop;
  return jsonb_build_object('prompted', due_n, 'missed', miss_n, 'flagged', flag_n);
end $$;
revoke all on function public.send_pulse_prompts() from public, anon, authenticated;

-- ═════════ 4. Check-ins are recorded work ═════════
create or replace function public.confirm_contribution(p_contribution uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c public.contributions;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into c from public.contributions where id = p_contribution;
  if not found or c.project_id is null then raise exception 'Contribution not found'; end if;
  if c.user_id = auth.uid() then raise exception 'You can’t confirm your own contribution'; end if;
  if not (public.owns_project(c.project_id) or exists (
    select 1 from public.contributions m where m.project_id = c.project_id and m.user_id = auth.uid() and m.joined_at < now() - interval '1 day'
  )) then raise exception 'Only people who worked on this project can confirm contributions'; end if;
  if c.joined_at > now() - interval '1 day' then raise exception 'Too early — they only just joined'; end if;
  if c.updates_count + c.tasks_done + c.checkins_count = 0 then
    raise exception 'Nothing recorded yet — they haven’t checked in, posted an update or finished a task'; end if;
  insert into public.contribution_confirmations (contribution_id, confirmer_id) values (p_contribution, auth.uid()) on conflict do nothing;
end $$;

create or replace function public.vouch_for(p_project uuid, p_vouchee uuid, p_skills text[], p_comment text)
returns void language plpgsql security definer set search_path = public as $$
declare proj public.projects; done_count int; theirs public.contributions;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if p_vouchee = auth.uid() then raise exception 'You can’t vouch for yourself'; end if;
  select * into proj from public.projects where id = p_project;
  if not found then raise exception 'Project not found'; end if;
  if not exists (select 1 from public.contributions where project_id = p_project and user_id = auth.uid() and joined_at < now() - interval '1 day') then
    raise exception 'Only people who have worked on this project can vouch'; end if;
  select * into theirs from public.contributions where project_id = p_project and user_id = p_vouchee and joined_at < now() - interval '1 day';
  if not found then raise exception 'They haven’t worked on this project yet'; end if;
  if proj.owner_id <> p_vouchee and theirs.updates_count + theirs.tasks_done + theirs.checkins_count = 0 then
    raise exception 'Nothing recorded for them yet — vouches follow real work (a check-in, an update or a finished task)'; end if;
  select count(*) into done_count from public.milestones where project_id = p_project and done;
  if done_count = 0 and proj.shipped_at is null then raise exception 'Vouching opens once the project completes a milestone'; end if;
  insert into public.vouches (project_id, project_name, voucher_id, vouchee_id, skills, comment)
  values (p_project, proj.name, auth.uid(), p_vouchee, coalesce(p_skills, '{}'), left(coalesce(p_comment, ''), 240))
  on conflict (project_id, voucher_id, vouchee_id) do update set skills = excluded.skills, comment = excluded.comment;
  insert into public.notifications (user_id, type, actor_id, project_id) values (p_vouchee, 'vouch_received', auth.uid(), p_project);
end $$;

-- "Active in the last 14 days" now includes check-ins.
create or replace function public.project_pulse(p_project uuid) returns table (
  tasks_done_30d int, tasks_open int, tasks_overdue int, tasks_blocked int, last_task_done_at timestamptz,
  members_total int, members_active_14d int
) language sql stable security definer set search_path = public as $$
  select
    (select count(*)::int from public.tasks t where t.project_id = p_project and t.status = 'done' and t.completed_at > now() - interval '30 days' and t.completed_at - t.created_at >= interval '1 hour'),
    (select count(*)::int from public.tasks t where t.project_id = p_project and t.status <> 'done'),
    (select count(*)::int from public.tasks t where t.project_id = p_project and t.status <> 'done' and t.due_on < current_date),
    (select count(*)::int from public.tasks t where t.project_id = p_project and t.status <> 'done' and t.blocked),
    (select max(t.completed_at) from public.tasks t where t.project_id = p_project and t.status = 'done' and t.completed_at - t.created_at >= interval '1 hour'),
    (select count(*)::int from public.project_members m where m.project_id = p_project),
    (select count(*)::int from public.project_members m where m.project_id = p_project and (
       exists (select 1 from public.project_updates u where u.project_id = p_project and u.author_id = m.user_id and u.created_at > now() - interval '14 days')
    or exists (select 1 from public.pulse_checkins c where c.project_id = p_project and c.user_id = m.user_id and c.updated_at > now() - interval '14 days')
    or exists (select 1 from public.tasks t where t.project_id = p_project and t.assignee_id = m.user_id and t.status = 'done' and t.completed_at > now() - interval '14 days' and t.completed_at - t.created_at >= interval '1 hour')))
$$;

-- Push wording for the new notifications (the rest is unchanged from 021).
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
      when 'intro_scheduled' then 'Intro chat scheduled'
      when 'pulse_due' then 'Weekly check-in is open'
      when 'pulse_missed' then 'You missed a check-in'
      when 'pulse_flagged' then 'A teammate has gone quiet'
      when 'pulse_blocked' then 'A teammate is blocked'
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
      when 'sprint_started' then actor || ' started the ' || pname || ' sprint. Check the plan.'
      when 'pulse_due' then 'Check in on ' || pname || ' with a link to what you did this week.'
      when 'pulse_missed' then 'You missed last week’s check-in on ' || pname || '. Two in a row and the founder can re-open your role.'
      when 'pulse_flagged' then actor || ' has missed two check-ins on ' || pname || '. You can re-open their role.'
      when 'pulse_blocked' then actor || ' is blocked on ' || pname || coalesce(': ' || new.detail, '')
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

do $$ declare f text; begin
  foreach f in array array['start_project_sprint(uuid)', 'set_checklist_item(uuid, boolean)', 'submit_pulse_checkin(uuid, text, text, text)', 'pulse_status(uuid)', 'reopen_role(uuid, uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- Sunday 12:00 UTC. (Needs pg_cron: Dashboard → Database → Extensions.)
do $$ begin
  create extension if not exists pg_cron;
  perform cron.schedule('assembly-pulse-prompts', '0 12 * * 0', 'select public.send_pulse_prompts()');
exception when others then
  raise notice 'pg_cron not available — enable it in Dashboard → Database → Extensions, then run: select cron.schedule(''assembly-pulse-prompts'', ''0 12 * * 0'', ''select public.send_pulse_prompts()'');';
end $$;
notify pgrst, 'reload schema';
