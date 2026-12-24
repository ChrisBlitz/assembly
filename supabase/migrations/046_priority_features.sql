-- 046 · Priority features: notification preferences, sprint retrospectives, planned absences, collaboration hours.
-- Not an enum migration: run it like 041–045. Safe to re-run. Nothing here weakens an existing policy.

-- ═════════ 1. Notification preferences ═════════
-- Which kinds of PUSH a person turns off. The in-app inbox always shows everything; only the phone alert is optional.
create or replace function public.notification_group(t text) returns text language sql immutable set search_path = public as $$
  select case
    when t = 'direct_message' then 'messages'
    when t like 'application%' or t = 'intro_scheduled' then 'applications'
    when t in ('mention', 'task_comment', 'update_reply', 'task_assigned', 'task_in_review', 'member_joined', 'member_left', 'member_removed', 'member_reinstated', 'vouch_received') or t like 'contribution%' then 'team'
    when t like 'pulse%' or t like 'sprint%' or t = 'first_update_reminder' then 'sprints'
    when t in ('project_update', 'milestone_done', 'project_shipped', 'badge_earned') then 'updates'
    else 'other' end
$$;
grant execute on function public.notification_group(text) to authenticated;

create table if not exists public.notification_prefs (
  user_id    uuid primary key references public.profiles (id) on delete cascade,
  mute_push  text[] not null default '{}' check (mute_push <@ array['messages','applications','team','sprints','updates']),
  updated_at timestamptz not null default now()
);
alter table public.notification_prefs enable row level security;
drop policy if exists "prefs read own" on public.notification_prefs;
drop policy if exists "prefs insert own" on public.notification_prefs;
drop policy if exists "prefs update own" on public.notification_prefs;
create policy "prefs read own" on public.notification_prefs for select to authenticated using (user_id = auth.uid());
create policy "prefs insert own" on public.notification_prefs for insert to authenticated with check (user_id = auth.uid());
create policy "prefs update own" on public.notification_prefs for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on public.notification_prefs from anon;
revoke delete on public.notification_prefs from authenticated;

-- The push trigger (021) now skips the groups a person muted. The notification itself is always created.
-- Based on the latest definition (037), so no notification loses its wording; the only additions are the mute check and direct messages.
create or replace function public.push_notification() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare title text; body text; actor text; pname text; msgs jsonb;
begin
  begin
    if new.type = 'new_project' then return new; end if;   -- discovery alerts stay in the app; push is for things that need you
    if exists (select 1 from public.notification_prefs p where p.user_id = new.user_id and public.notification_group(new.type::text) = any (p.mute_push)) then return new; end if;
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
      when 'contribution_disputed' then 'A question about your work'
      when 'contribution_clarified' then 'A clarification was added'
      when 'contribution_resolved' then 'Your contribution was reviewed'
      when 'task_in_review' then 'A task is ready for review'
      when 'task_assigned' then 'New task for you'
      when 'mention' then actor || ' mentioned you'
      when 'task_comment' then 'New comment on a task'
      when 'update_reply' then actor || ' replied'
      when 'direct_message' then actor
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
      when 'badge_earned' then 'Verified Builder, for shipping ' || pname || '.'
      when 'project_shipped' then pname || ' is live in the showcase.'
      when 'sprint_started' then actor || ' started the ' || pname || ' sprint. Check the plan.'
      when 'pulse_due' then 'Check in on ' || pname || ' with a link to what you did this week.'
      when 'pulse_missed' then 'You missed last week’s check-in on ' || pname || '. Two in a row and the founder can re-open your role.'
      when 'pulse_flagged' then actor || ' has missed two check-ins on ' || pname || '. You can re-open their role.'
      when 'pulse_blocked' then actor || ' is blocked on ' || pname || coalesce(': ' || new.detail, '')
      when 'member_reinstated' then actor || ' reinstated you on ' || pname || '. Your check-in record starts fresh.'
      when 'contribution_acknowledged' then actor || ' acknowledged your contribution to ' || pname
      when 'contribution_disputed' then actor || ' asked about your contribution to ' || pname || coalesce(': ' || new.detail, '')
      when 'contribution_clarified' then actor || ' answered a question about their contribution on ' || pname
      when 'contribution_resolved' then actor || ' reviewed your contribution on ' || pname
      when 'task_in_review' then actor || ' moved “' || coalesce(new.detail, 'a task') || '” to In Review on ' || pname
      when 'mention' then pname || ': ' || coalesce(new.detail, '')
      when 'task_comment' then actor || ' commented on “' || coalesce(new.detail, 'a task') || '” in ' || pname
      when 'direct_message' then coalesce(new.detail, 'Sent you a message')
      when 'update_reply' then actor || ' replied to your update on ' || pname || coalesce(': ' || new.detail, '')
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

-- ═════════ 2. Sprint retrospectives ═════════
-- One reflection per person per sprint, five short questions; the team's retrospective is every member's answers together.
create table if not exists public.sprint_retros (
  id            uuid primary key default gen_random_uuid(),
  project_id    uuid not null references public.projects (id) on delete cascade,
  sprint_number int  not null check (sprint_number >= 1),
  author_id     uuid not null references public.profiles (id) on delete cascade,
  went_well     text not null default '' check (char_length(went_well) <= 800),
  went_badly    text not null default '' check (char_length(went_badly) <= 800),
  learned       text not null default '' check (char_length(learned) <= 800),
  change        text not null default '' check (char_length(change) <= 800),
  next_priority text not null default '' check (char_length(next_priority) <= 800),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (project_id, sprint_number, author_id)
);
create index if not exists sprint_retros_project on public.sprint_retros (project_id, sprint_number);
create table if not exists public.retro_actions (
  id            uuid primary key default gen_random_uuid(),
  project_id    uuid not null references public.projects (id) on delete cascade,
  sprint_number int  not null check (sprint_number >= 1),
  body          text not null check (char_length(btrim(body)) between 1 and 300),
  owner_id      uuid references public.profiles (id) on delete set null,
  done          boolean not null default false,
  created_by    uuid not null references public.profiles (id) on delete cascade,
  created_at    timestamptz not null default now()
);
create index if not exists retro_actions_project on public.retro_actions (project_id, sprint_number);

-- A retrospective is about a sprint that exists, written by the person it says, never edited into someone else's name.
create or replace function public.guard_retro() returns trigger language plpgsql set search_path = public as $$
declare cur int; started timestamptz;
begin
  if current_user in ('authenticated', 'anon') then
    select sprint_number, sprint_started_at into cur, started from public.projects where id = new.project_id;
    if tg_op = 'INSERT' then
      if started is null or new.sprint_number > cur then raise exception 'That sprint has not started yet'; end if;
      new.created_at := now();
    else
      new.project_id := old.project_id; new.sprint_number := old.sprint_number; new.author_id := old.author_id; new.created_at := old.created_at;
    end if;
    new.updated_at := now();
  end if;
  return new;
end $$;
drop trigger if exists guard_retro on public.sprint_retros;
create trigger guard_retro before insert or update on public.sprint_retros for each row execute function public.guard_retro();

create or replace function public.guard_retro_action() returns trigger language plpgsql set search_path = public as $$
declare cur int; started timestamptz;
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      select sprint_number, sprint_started_at into cur, started from public.projects where id = new.project_id;
      if started is null or new.sprint_number > cur + 1 then raise exception 'That sprint has not started yet'; end if;   -- actions may point at the next sprint
      if new.owner_id is not null and not (exists (select 1 from public.projects where id = new.project_id and owner_id = new.owner_id)
        or exists (select 1 from public.project_members where project_id = new.project_id and user_id = new.owner_id)) then raise exception 'The owner of an action must be on the team'; end if;
      new.created_at := now(); new.done := false;
    else
      new.project_id := old.project_id; new.sprint_number := old.sprint_number; new.created_by := old.created_by; new.created_at := old.created_at; new.body := old.body; new.owner_id := old.owner_id;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists guard_retro_action on public.retro_actions;
create trigger guard_retro_action before insert or update on public.retro_actions for each row execute function public.guard_retro_action();

alter table public.sprint_retros enable row level security;
alter table public.retro_actions enable row level security;
revoke all on public.sprint_retros, public.retro_actions from anon;
-- members are the founder and everyone on project_members (checked inline, so no helper function has to be callable)
drop policy if exists "retro read members" on public.sprint_retros;
drop policy if exists "retro write own" on public.sprint_retros;
drop policy if exists "retro edit own" on public.sprint_retros;
drop policy if exists "retro delete own" on public.sprint_retros;
create policy "retro read members" on public.sprint_retros for select to authenticated using (
  exists (select 1 from public.projects p where p.id = project_id and p.owner_id = auth.uid()) or exists (select 1 from public.project_members m where m.project_id = sprint_retros.project_id and m.user_id = auth.uid()));
create policy "retro write own" on public.sprint_retros for insert to authenticated with check (author_id = auth.uid() and (
  exists (select 1 from public.projects p where p.id = project_id and p.owner_id = auth.uid()) or exists (select 1 from public.project_members m where m.project_id = sprint_retros.project_id and m.user_id = auth.uid())));
create policy "retro edit own" on public.sprint_retros for update to authenticated using (author_id = auth.uid()) with check (author_id = auth.uid());
create policy "retro delete own" on public.sprint_retros for delete to authenticated using (author_id = auth.uid());

drop policy if exists "action read members" on public.retro_actions;
drop policy if exists "action add members" on public.retro_actions;
drop policy if exists "action tick" on public.retro_actions;
drop policy if exists "action remove" on public.retro_actions;
create policy "action read members" on public.retro_actions for select to authenticated using (
  exists (select 1 from public.projects p where p.id = project_id and p.owner_id = auth.uid()) or exists (select 1 from public.project_members m where m.project_id = retro_actions.project_id and m.user_id = auth.uid()));
create policy "action add members" on public.retro_actions for insert to authenticated with check (created_by = auth.uid() and (
  exists (select 1 from public.projects p where p.id = project_id and p.owner_id = auth.uid()) or exists (select 1 from public.project_members m where m.project_id = retro_actions.project_id and m.user_id = auth.uid())));
-- the person it's assigned to, whoever wrote it, or the founder can tick it off
create policy "action tick" on public.retro_actions for update to authenticated using (
  owner_id = auth.uid() or created_by = auth.uid() or exists (select 1 from public.projects p where p.id = project_id and p.owner_id = auth.uid()))
  with check (owner_id = auth.uid() or created_by = auth.uid() or exists (select 1 from public.projects p where p.id = project_id and p.owner_id = auth.uid()));
create policy "action remove" on public.retro_actions for delete to authenticated using (
  created_by = auth.uid() or exists (select 1 from public.projects p where p.id = project_id and p.owner_id = auth.uid()));

-- ═════════ 3. Planned absences and collaboration hours ═════════
alter table public.profiles add column if not exists collab_from smallint check (collab_from between 0 and 23);
alter table public.profiles add column if not exists collab_to   smallint check (collab_to between 1 and 24);

-- Do two people share a project (as founder or member)? Used so teammates, and only teammates, can see each other's planned absences.
create or replace function public.shares_project(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  with ta as (select project_id from public.project_members where user_id = a union select id from public.projects where owner_id = a),
       tb as (select project_id from public.project_members where user_id = b union select id from public.projects where owner_id = b)
  select exists (select 1 from ta join tb using (project_id))
$$;
revoke all on function public.shares_project(uuid, uuid) from public, anon;
grant execute on function public.shares_project(uuid, uuid) to authenticated;

create table if not exists public.planned_absences (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  starts_on  date not null,
  ends_on    date not null,
  note       text not null default '' check (char_length(note) <= 200),
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on and ends_on - starts_on <= 90)
);
create index if not exists planned_absences_user on public.planned_absences (user_id, ends_on);
alter table public.planned_absences enable row level security;
revoke all on public.planned_absences from anon;
drop policy if exists "absence read self or team" on public.planned_absences;
drop policy if exists "absence write own" on public.planned_absences;
drop policy if exists "absence edit own" on public.planned_absences;
drop policy if exists "absence delete own" on public.planned_absences;
create policy "absence read self or team" on public.planned_absences for select to authenticated using (user_id = auth.uid() or public.shares_project(auth.uid(), user_id));
create policy "absence write own" on public.planned_absences for insert to authenticated with check (user_id = auth.uid());
create policy "absence edit own" on public.planned_absences for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "absence delete own" on public.planned_absences for delete to authenticated using (user_id = auth.uid());

-- Realtime for the team pages.
do $$ begin
  begin alter publication supabase_realtime add table public.retro_actions; exception when others then null; end;
  begin alter publication supabase_realtime add table public.sprint_retros; exception when others then null; end;
end $$;
