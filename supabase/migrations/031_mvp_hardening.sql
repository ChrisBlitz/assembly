-- 031: MVP hardening.
--   1. Badge: needs 2+ Pulse Checks, 1+ completed contribution (a description and a link), 7+ days on the team, and not flagged.
--   2. Flagged teammates: the founder can reinstate them (status back to Active, history untouched) or re-open the role.
--   3. GitHub, Figma and Discord are all optional. A sprint needs a teammate, a valid sprint length and nothing else.
--   4. Sprint length is a proposal while recruiting; the clock starts only at "Start sprint", from the server's own time.
--   5. Pulse Check has three kinds of update: Completed, In progress, Blocked. Only Completed counts as a contribution.
--   6. Reports can be reviewed by administrators; people keep seeing their own check-ins after they leave a project.
-- Run 030 first, on its own. Safe to re-run.

do $$ begin
  if not exists (select 1 from pg_enum e join pg_type t on t.oid = e.enumtypid where t.typname = 'notification_type' and e.enumlabel = 'member_reinstated') then
    raise exception 'Run 030_enum_values_6.sql first, on its own, then run this file.'; end if;
end $$;

-- ═════════ 3 + 4. Links are optional and validated; sprint length is a proposal ═════════
alter table public.projects add column if not exists sprint_days int;
do $$ begin
  alter table public.projects add constraint projects_sprint_days check (sprint_days is null or sprint_days between 7 and 30);
exception when duplicate_object then null; end $$;
do $$ begin
  -- NOT VALID: older rows are left alone, every new or changed row must be a real https link.
  alter table public.projects add constraint projects_github_link check (github_url is null or (github_url ~* '^https://' and char_length(github_url) <= 300)) not valid;
exception when duplicate_object then null; end $$;

-- Before the sprint starts, the 30-day cap counts from today (UTC), not from the day the project was posted: a project can recruit for weeks.
create or replace function public.guard_project_blueprint() returns trigger language plpgsql as $$
declare words int; base date; d int;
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
    base := coalesce((new.sprint_started_at at time zone 'utc')::date, (now() at time zone 'utc')::date);
    if new.sprint_ends_on < base then raise exception 'The sprint cannot end before it starts'; end if;
    if new.sprint_ends_on > base + 30 then raise exception 'A sprint can run at most 30 days'; end if;
    if new.sprint_started_at is null then   -- still recruiting: remember the proposed LENGTH, not a countdown
      d := new.sprint_ends_on - base;
      new.sprint_days := case when d between 7 and 30 then d else null end;
    end if;
  end if;
  return new;
end $$;

-- Starting needs a teammate and a valid length. No tool link is required. The end date is counted from the moment of starting.
create or replace function public.start_project_sprint(p_project uuid) returns void
language plpgsql security definer set search_path = public as $$
declare p public.projects; today date := (now() at time zone 'utc')::date; days int; legacy int; new_end date; team int; has_weeks boolean;
begin
  select * into p from public.projects where id = p_project;
  if not found or p.owner_id is distinct from auth.uid() then raise exception 'Only the founder can start the sprint'; end if;
  if p.sprint_started_at is not null then raise exception 'The sprint has already started'; end if;
  if p.shipped_at is not null then raise exception 'This project has already shipped'; end if;
  select count(*) into team from public.project_members where project_id = p_project;
  if team < 2 then raise exception 'Accept at least one teammate before starting the sprint'; end if;

  -- The proposed length stands if it is 7 to 30 days; otherwise the full 30. (Older projects only stored an end date.)
  legacy := case when p.sprint_ends_on is not null then p.sprint_ends_on - (p.created_at at time zone 'utc')::date end;
  days := coalesce(p.sprint_days, case when legacy between 7 and 30 then legacy end, 30);
  new_end := today + days;

  update public.projects set sprint_started_at = now(), sprint_days = days, sprint_ends_on = new_end, last_activity_at = now() where id = p_project;
  select exists (select 1 from public.milestones where project_id = p_project and phase ~ '^Week [1-4]$') into has_weeks;
  if not has_weeks then perform public._seed_sprint_checklist(p_project, today, new_end); end if;
  perform public.mark_progress(p_project);

  insert into public.notifications (user_id, type, actor_id, project_id)
  select m.user_id, 'sprint_started', auth.uid(), p_project from public.project_members m where m.project_id = p_project and m.user_id <> auth.uid();
end $$;

-- ═════════ 5. Pulse Check: Completed / In progress / Blocked ═════════
alter table public.pulse_checkins add column if not exists help_needed text;
do $$ begin
  alter table public.pulse_checkins add constraint pulse_checkins_help_len check (help_needed is null or char_length(help_needed) <= 200);
exception when duplicate_object then null; end $$;

-- Replace the old status / proof rules (status was 'active' or 'blocked'; 'active' becomes 'completed').
do $$ declare c record; begin
  for c in select conname from pg_constraint where conrelid = 'public.pulse_checkins'::regclass and contype = 'c'
            and (pg_get_constraintdef(oid) ilike '%status%' or pg_get_constraintdef(oid) ilike '%proof_url%') loop
    execute format('alter table public.pulse_checkins drop constraint %I', c.conname);
  end loop;
end $$;
update public.pulse_checkins set status = 'completed' where status = 'active';
alter table public.pulse_checkins add constraint pulse_checkins_status check (status in ('completed', 'in_progress', 'blocked'));
alter table public.pulse_checkins add constraint pulse_checkins_proof check (proof_url is null or (proof_url ~* '^https://' and char_length(proof_url) <= 300));
alter table public.pulse_checkins add constraint pulse_checkins_completed_proof check (status <> 'completed' or proof_url is not null);

-- People keep access to their own check-ins after they leave (the team can still read everyone's while they are on it).
drop policy if exists "pulse own read" on public.pulse_checkins;
create policy "pulse own read" on public.pulse_checkins for select to authenticated using (user_id = auth.uid());

drop function if exists public.submit_pulse_checkin(uuid, text, text, text);
create or replace function public.submit_pulse_checkin(p_project uuid, p_status text, p_url text, p_summary text, p_help text default null) returns void
language plpgsql security definer set search_path = public as $$
declare p public.projects; cyc timestamptz := public.pulse_cycle_start(); had boolean;
  st text := case when p_status = 'active' then 'completed' else p_status end;   -- 'active' is the old name for Completed
  s text := btrim(coalesce(p_summary, ''), E' \t\r\n'); h text := btrim(coalesce(p_help, ''), E' \t\r\n'); u text := nullif(btrim(coalesce(p_url, '')), '');
begin
  select * into p from public.projects where id = p_project;
  if not found or auth.uid() is null or not public.is_project_member(p_project) then raise exception 'Only people on the team can check in'; end if;
  if p.sprint_started_at is null then raise exception 'The sprint hasn’t started yet'; end if;
  if p.shipped_at is not null then raise exception 'This project has shipped'; end if;
  if st not in ('completed', 'in_progress', 'blocked') then raise exception 'Choose Completed, In progress or Blocked'; end if;
  if s = '' then raise exception 'Add a short description'; end if;
  if char_length(s) > 200 then raise exception 'Keep the description to 200 characters'; end if;
  if u is not null and (u !~* '^https://' or char_length(u) > 300) then raise exception 'Links must start with https://'; end if;
  if st = 'completed' and u is null then raise exception 'Add a link to what you completed (a pull request, Figma frame or staging URL)'; end if;
  if st = 'blocked' then
    if h = '' then raise exception 'Say what help you need'; end if;
    if char_length(h) > 200 then raise exception 'Keep the help request to 200 characters'; end if;
  end if;

  select exists (select 1 from public.pulse_checkins where project_id = p_project and user_id = auth.uid() and cycle_start = cyc) into had;
  insert into public.pulse_checkins (project_id, user_id, cycle_start, status, proof_url, summary, help_needed)
  values (p_project, auth.uid(), cyc, st, u, s, case when st = 'blocked' then h end)
  on conflict (project_id, user_id, cycle_start) do update
    set status = excluded.status, proof_url = excluded.proof_url, summary = excluded.summary, help_needed = excluded.help_needed, updated_at = now();
  if not had then update public.contributions set checkins_count = checkins_count + 1 where project_id = p_project and user_id = auth.uid(); end if;

  update public.projects set last_activity_at = now() where id = p_project;
  if st = 'completed' then perform public.mark_progress(p_project); end if;
  if st = 'blocked' and p.owner_id <> auth.uid() and not exists (
    select 1 from public.notifications n where n.user_id = p.owner_id and n.type = 'pulse_blocked' and n.actor_id = auth.uid() and n.project_id = p_project and n.created_at >= cyc) then
    insert into public.notifications (user_id, type, actor_id, project_id, detail) values (p.owner_id, 'pulse_blocked', auth.uid(), p_project, left(h, 120));
  end if;
end $$;

-- ═════════ 2. Flagged teammates: reinstate or re-open ═════════
alter table public.project_members add column if not exists reinstated_at timestamptz;

-- A cycle only counts against someone who was on the team, with the sprint running, from its start. A reinstated teammate starts fresh.
create or replace function public.pulse_missed_streak(p_project uuid, p_user uuid, p_at timestamptz default now()) returns int
language plpgsql stable security definer set search_path = public as $$
declare base timestamptz; c0 timestamptz := public.pulse_cycle_start(p_at); k int := 1; streak int := 0; cs timestamptz;
begin
  select greatest(p.sprint_started_at, m.joined_at, m.reinstated_at) into base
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

create or replace function public.reinstate_member(p_project uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare p public.projects;
begin
  select * into p from public.projects where id = p_project;
  if not found or p.owner_id is distinct from auth.uid() then raise exception 'Only the founder can reinstate a teammate'; end if;
  if not exists (select 1 from public.project_members where project_id = p_project and user_id = p_user) then raise exception 'They aren’t on this team'; end if;
  if p_user = p.owner_id then raise exception 'The founder can’t be flagged'; end if;
  if p.sprint_started_at is null or public.pulse_missed_streak(p_project, p_user) < 2 then raise exception 'They aren’t flagged'; end if;
  update public.project_members set reinstated_at = now() where project_id = p_project and user_id = p_user;
  update public.projects set last_activity_at = now() where id = p_project;
  insert into public.notifications (user_id, type, actor_id, project_id) values (p_user, 'member_reinstated', auth.uid(), p_project);
end $$;

-- Status rows now also say what help a blocked person needs and how many updates have been completed.
drop function if exists public.pulse_status(uuid);
create or replace function public.pulse_status(p_project uuid) returns table (
  user_id uuid, role_title text, is_owner boolean, joined_at timestamptz,
  last_checkin_at timestamptz, last_status text, last_proof_url text, last_summary text,
  missed_streak int, checked_in_now boolean, health text, last_help text, completed_count int, checkin_count int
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
                else 'active' end,
           l.help_needed,
           (select count(*)::int from public.pulse_checkins c where c.project_id = p_project and c.user_id = m.user_id and c.status = 'completed'),
           (select count(*)::int from public.pulse_checkins c where c.project_id = p_project and c.user_id = m.user_id)
      from public.projects p
      join public.project_members m on m.project_id = p.id
      left join lateral (select c.updated_at, c.status, c.proof_url, c.summary, c.help_needed from public.pulse_checkins c where c.project_id = p.id and c.user_id = m.user_id order by c.cycle_start desc limit 1) l on true
     where p.id = p_project
     order by (m.user_id = p.owner_id) desc, m.joined_at;
end $$;

-- ═════════ 1. Badge eligibility ═════════
create or replace function public._badge_eligible(p_project uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.projects p where p.id = p_project and p.sprint_started_at is not null and p.sprint_started_at <= now() - interval '7 days')
     -- on the team, and has been for at least 7 days
     and exists (select 1 from public.project_members m where m.project_id = p_project and m.user_id = p_user and m.joined_at <= now() - interval '7 days')
     and exists (select 1 from public.contributions c where c.project_id = p_project and c.user_id = p_user and c.left_at is null)
     -- at least 2 weekly Pulse Checks of any kind (one per week is the most that can exist)
     and (select count(*) from public.pulse_checkins k where k.project_id = p_project and k.user_id = p_user) >= 2
     -- at least 1 completed contribution: a description of the work and a link to it. In progress and Blocked never count.
     and exists (select 1 from public.pulse_checkins k where k.project_id = p_project and k.user_id = p_user and k.status = 'completed'
                    and k.proof_url is not null and btrim(k.summary, E' \t\r\n') <> '')
     and public.pulse_missed_streak(p_project, p_user) < 2
$$;
revoke all on function public._badge_eligible(uuid, uuid) from public, anon, authenticated;

-- Shipping needs something people can open (a live link or a code link), not both.
create or replace function public.ship_project(p_project uuid, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare proj public.projects; m record; rc int;
begin
  select * into proj from public.projects where id = p_project;
  if not found or proj.owner_id is distinct from auth.uid() then raise exception 'Only the owner can ship a project'; end if;
  if proj.shipped_at is not null then raise exception 'This project has already shipped'; end if;
  if coalesce(btrim(proj.demo_url), '') = '' and coalesce(btrim(proj.github_url), '') = '' then
    raise exception 'Add a live link or a code repository link first — shipped projects need something people can open';
  end if;

  update public.projects
     set shipped_at = now(), shipped_note = left(coalesce(p_note, ''), 280), stage = 'live', last_activity_at = now()
   where id = p_project;
  update public.contributions set shipped = true where project_id = p_project and left_at is null;
  insert into public.project_updates (project_id, author_id, body, kind)
  values (p_project, auth.uid(), 'We shipped! ' || left(coalesce(p_note, ''), 280), 'shipped');

  for m in select user_id from public.project_members where project_id = p_project loop
    if public._badge_eligible(p_project, m.user_id) then
      insert into public.badges (user_id, project_id, project_name, kind) values (m.user_id, p_project, left(proj.name, 80), 'builder_30') on conflict do nothing;
      get diagnostics rc = row_count;
      if rc > 0 then insert into public.notifications (user_id, type, actor_id, project_id, detail) values (m.user_id, 'badge_earned', auth.uid(), p_project, 'Verified 30-Day Builder'); end if;
    elsif m.user_id <> proj.owner_id then
      insert into public.notifications (user_id, type, actor_id, project_id) values (m.user_id, 'project_shipped', auth.uid(), p_project);
    end if;
  end loop;
end $$;

drop function if exists public.ship_preview(uuid);
create or replace function public.ship_preview(p_project uuid) returns table (
  user_id uuid, role_title text, is_owner boolean, checkins int, missed_streak int, summary text, built text[], badge_eligible boolean, completed int, days_on_team int
) language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_project_member(p_project) then return; end if;
  return query
    select m.user_id, m.role_title, (m.user_id = p.owner_id),
           (select count(*)::int from public.pulse_checkins k where k.project_id = p_project and k.user_id = m.user_id),
           public.pulse_missed_streak(p_project, m.user_id), coalesce(c.summary, ''),
           coalesce((select array_agg(ms.title order by ms.position) from public.milestones ms where ms.project_id = p_project and ms.assignee_id = m.user_id and ms.done), '{}'),
           public._badge_eligible(p_project, m.user_id),
           (select count(*)::int from public.pulse_checkins k where k.project_id = p_project and k.user_id = m.user_id and k.status = 'completed' and k.proof_url is not null),
           greatest(0, floor(extract(epoch from (now() - m.joined_at)) / 86400)::int)
      from public.projects p
      join public.project_members m on m.project_id = p.id
      left join public.contributions c on c.project_id = p.id and c.user_id = m.user_id and c.left_at is null
     where p.id = p_project
     order by (m.user_id = p.owner_id) desc, m.joined_at;
end $$;

-- ═════════ 6. Reports can be reviewed by administrators ═════════
-- Administrators are rows in public.admins, added from the SQL editor:  insert into admins (user_id) values ('<profile id>');
create table if not exists public.admins (
  user_id    uuid primary key references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.admins enable row level security;
revoke all on public.admins from anon, authenticated;   -- no policies: nobody can read or write this from the app

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid())
$$;

alter table public.reports
  add column if not exists reviewed_by uuid references public.profiles (id) on delete set null,
  add column if not exists reviewed_at timestamptz,
  add column if not exists resolution_note text;
do $$ begin
  alter table public.reports add constraint reports_note_len check (resolution_note is null or char_length(resolution_note) <= 500);
exception when duplicate_object then null; end $$;

create or replace function public.admin_list_reports(p_status text default 'open') returns table (
  id uuid, kind text, target_id uuid, target_name text, reason text, detail text, status text, reporter_id uuid, created_at timestamptz, resolution_note text
) language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Administrators only'; end if;
  return query
    select r.id, r.kind, r.target_id,
           case r.kind when 'user' then (select coalesce(nullif(x.name, ''), x.handle) from public.profiles x where x.id = r.target_id)
                       when 'project' then (select x.name from public.projects x where x.id = r.target_id) end,
           r.reason, r.detail, r.status, r.reporter_id, r.created_at, r.resolution_note
      from public.reports r where p_status is null or r.status = p_status order by r.created_at;
end $$;

create or replace function public.admin_resolve_report(p_report uuid, p_status text, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Administrators only'; end if;
  if p_status not in ('reviewed', 'actioned', 'dismissed') then raise exception 'Choose reviewed, actioned or dismissed'; end if;
  update public.reports set status = p_status, reviewed_by = auth.uid(), reviewed_at = now(), resolution_note = left(p_note, 500) where id = p_report;
  if not found then raise exception 'Report not found'; end if;
end $$;

do $$ declare f text; begin
  foreach f in array array['submit_pulse_checkin(uuid, text, text, text, text)', 'reinstate_member(uuid, uuid)', 'pulse_status(uuid)', 'ship_preview(uuid)',
                            'is_admin()', 'admin_list_reports(text)', 'admin_resolve_report(uuid, text, text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- Push wording for the new notification (the rest is unchanged from 029).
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
