-- 021 · Safety (report and block), push notifications, nudges, "new teammate" alerts and a daily cap on task credit.
-- Additive and re-runnable. Run after 020 (which must be run on its own).

do $$ begin
  if not exists (select 1 from pg_enum e join pg_type t on t.oid = e.enumtypid where t.typname = 'notification_type' and e.enumlabel = 'first_update_reminder') then
    raise exception 'Run 020_enum_values_3.sql first, on its own, then run this file.'; end if;
end $$;

-- ═════════ 1. Blocking ═════════
create table if not exists public.user_blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
alter table public.user_blocks enable row level security;
drop policy if exists "blocks read own" on public.user_blocks;   create policy "blocks read own"   on public.user_blocks for select to authenticated using (blocker_id = auth.uid());
drop policy if exists "blocks add own" on public.user_blocks;    create policy "blocks add own"    on public.user_blocks for insert to authenticated with check (blocker_id = auth.uid());
drop policy if exists "blocks remove own" on public.user_blocks; create policy "blocks remove own" on public.user_blocks for delete to authenticated using (blocker_id = auth.uid());
-- Nobody can see who has blocked THEM: only the blocker can read the row.

create or replace function public.is_blocked_between(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_blocks where (blocker_id = a and blocked_id = b) or (blocker_id = b and blocked_id = a))
$$;
revoke all on function public.is_blocked_between(uuid, uuid) from public, anon;
grant execute on function public.is_blocked_between(uuid, uuid) to authenticated;

-- Blocked people (either direction) can't message each other, and can't apply to each other's projects.
create or replace function public.can_message(other uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and other <> auth.uid() and not public.is_blocked_between(auth.uid(), other) and (
    exists (select 1 from public.project_members a join public.project_members b on a.project_id = b.project_id
            where a.user_id = auth.uid() and b.user_id = other)
    or exists (select 1 from public.applications ap join public.projects p on p.id = ap.project_id
               where (ap.applicant_id = auth.uid() and p.owner_id = other) or (ap.applicant_id = other and p.owner_id = auth.uid()))
    or (exists (select 1 from public.projects p where p.owner_id = auth.uid() and p.recruiting and p.lifecycle = 'active')
        and not exists (select 1 from public.direct_messages d where d.sender_id = auth.uid() and d.recipient_id = other))
    or exists (select 1 from public.direct_messages d where d.sender_id = other and d.recipient_id = auth.uid())
  );
$$;

create or replace function public.guard_application() returns trigger language plpgsql as $$
begin
  if not exists (select 1 from public.project_roles r where r.id = new.role_id and r.project_id = new.project_id and not r.filled) then
    raise exception 'That role isn’t open on this project'; end if;
  if exists (select 1 from public.project_members m where m.project_id = new.project_id and m.user_id = new.applicant_id) then
    raise exception 'You’re already on this team'; end if;
  if exists (select 1 from public.projects p where p.id = new.project_id and public.is_blocked_between(p.owner_id, new.applicant_id)) then
    raise exception 'This project isn’t accepting your application'; end if;
  return new;
end $$;

-- ═════════ 2. Reports ═════════
create table if not exists public.reports (
  id          uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  kind        text not null check (kind in ('user', 'project', 'message', 'update')),
  target_id   uuid not null,
  reason      text not null check (reason in ('spam', 'harassment', 'inappropriate', 'impersonation', 'scam', 'other')),
  detail      text not null default '' check (char_length(detail) <= 500),
  status      text not null default 'open' check (status in ('open', 'reviewed', 'actioned', 'dismissed')),
  created_at  timestamptz not null default now(),
  unique (reporter_id, kind, target_id)
);
create index if not exists reports_open_idx on public.reports (status, created_at desc);
alter table public.reports enable row level security;
drop policy if exists "reports add own" on public.reports;  create policy "reports add own"  on public.reports for insert to authenticated with check (reporter_id = auth.uid());
drop policy if exists "reports read own" on public.reports; create policy "reports read own" on public.reports for select to authenticated using (reporter_id = auth.uid());
-- No update/delete policy: you can't retract a report to hide evidence. Moderators work from the SQL editor:
--   select * from reports where status = 'open' order by created_at;     update reports set status = 'actioned' where id = '…';

create or replace function public.limit_reports() returns trigger language plpgsql as $$
begin
  if (select count(*) from public.reports where reporter_id = new.reporter_id and created_at > now() - interval '1 day') >= 20 then
    raise exception 'You’ve sent a lot of reports today. Please try again tomorrow.'; end if;
  return new;
end $$;
drop trigger if exists a_limit_reports on public.reports;
create trigger a_limit_reports before insert on public.reports for each row execute function public.limit_reports();

-- ═════════ 3. Push notifications ═════════
-- Tokens are registered through a function so a phone that changes hands moves to the new signed-in user.
create table if not exists public.push_tokens (
  token      text primary key check (char_length(token) <= 200),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  platform   text not null default '' check (char_length(platform) <= 20),
  updated_at timestamptz not null default now()
);
create index if not exists push_tokens_user_idx on public.push_tokens (user_id);
alter table public.push_tokens enable row level security;
drop policy if exists "push tokens own" on public.push_tokens;
create policy "push tokens own" on public.push_tokens for select to authenticated using (user_id = auth.uid());

create or replace function public.register_push_token(p_token text, p_platform text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if p_token !~ '^Expo(nent)?PushToken\[[^\]]{10,150}\]$' then raise exception 'That doesn’t look like a push token'; end if;
  insert into public.push_tokens (token, user_id, platform) values (p_token, auth.uid(), left(coalesce(p_platform, ''), 20))
  on conflict (token) do update set user_id = auth.uid(), platform = excluded.platform, updated_at = now();
end $$;
create or replace function public.unregister_push_token(p_token text) returns void
language sql security definer set search_path = public as $$
  delete from public.push_tokens where token = p_token and user_id = auth.uid()
$$;

do $$ begin create extension if not exists pg_net; exception when others then raise notice 'pg_net not available yet — enable it in Dashboard → Database → Extensions to send push notifications.'; end $$;

-- Sends a push for every new notification. It can NEVER block or fail the notification itself: any problem is swallowed.
create or replace function public.push_notification() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare title text; body text; actor text; pname text; n int; msgs jsonb;
begin
  begin
    if new.type = 'new_project' then return new; end if;   -- discovery alerts stay in the app; push is for things that need you
    select name into actor from public.profiles where id = new.actor_id;
    select name into pname from public.projects where id = new.project_id;
    actor := coalesce(actor, 'Someone'); pname := coalesce(pname, 'a project');
    title := case new.type::text
      when 'application_received' then 'New application'
      when 'application_accepted' then 'You’re in!'
      when 'application_declined' then 'Application update'
      when 'application_waiting' then 'Someone is waiting to hear from you'
      when 'first_update_reminder' then 'Share your first update'
      when 'member_joined' then pname
      when 'direct_message' then actor
      when 'vouch_received' then 'You got a vouch'
      when 'task_assigned' then 'New task'
      else pname end;
    body := case new.type::text
      when 'application_received' then actor || ' applied to ' || pname
      when 'application_accepted' then pname || ' accepted you. Say hi to the team.'
      when 'application_declined' then 'There’s an update on your ' || pname || ' application.'
      when 'application_waiting' then 'An application to ' || pname || ' has been waiting for 2 days.'
      when 'first_update_reminder' then 'Teams that post an early update stay active. Tell ' || pname || ' what you’ve done so far.'
      when 'member_joined' then actor || ' joined the team'
      when 'direct_message' then coalesce(new.detail, 'Sent you a message')
      when 'project_update' then actor || ' posted an update'
      when 'milestone_done' then 'Milestone reached' || coalesce(': ' || new.detail, '')
      when 'task_assigned' then actor || ' assigned you: ' || coalesce(new.detail, 'a task')
      when 'vouch_received' then actor || ' vouched for your work on ' || pname
      when 'member_left' then actor || ' left ' || pname
      when 'member_removed' then 'You were removed from ' || pname
      else 'You have a new notification' end;
    select jsonb_agg(jsonb_build_object('to', t.token, 'title', title, 'body', left(body, 180), 'sound', 'default', 'data', jsonb_build_object('notificationId', new.id, 'type', new.type)))
      into msgs from public.push_tokens t where t.user_id = new.user_id;
    if msgs is not null then
      perform net.http_post(url := 'https://exp.host/--/api/v2/push/send', body := msgs, headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb);
    end if;
  exception when others then
    null;   -- pg_net missing, Expo unreachable, anything: the in-app notification is unaffected
  end;
  return new;
end $$;
revoke all on function public.push_notification() from public, anon, authenticated;
drop trigger if exists z_push_notification on public.notifications;
create trigger z_push_notification after insert on public.notifications for each row execute function public.push_notification();

-- ═════════ 4. "A new teammate joined" ═════════
create or replace function public.notify_member_joined() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.notifications (user_id, type, actor_id, project_id)
  select m.user_id, 'member_joined', new.user_id, new.project_id
  from public.project_members m
  where m.project_id = new.project_id and m.user_id <> new.user_id and m.user_id is distinct from auth.uid();   -- not the person who just accepted them
  return new;
end $$;
drop trigger if exists on_member_joined_notify on public.project_members;
create trigger on_member_joined_notify after insert on public.project_members for each row execute function public.notify_member_joined();

-- ═════════ 5. Nudges (once each, so they stay helpful rather than noisy) ═════════
create or replace function public.send_nudges() returns jsonb
language plpgsql security definer set search_path = public as $$
declare waiting_n int := 0; first_n int := 0;
begin
  -- An application nobody has looked at for 2 days → remind the owner, once per application.
  with w as (
    select a.id as app_id, a.project_id, p.owner_id
    from public.applications a join public.projects p on p.id = a.project_id
    where a.status = 'pending' and a.stage = 'applied' and a.created_at < now() - interval '48 hours' and p.lifecycle = 'active'
      and not exists (select 1 from public.notifications n where n.application_id = a.id and n.type = 'application_waiting')
  ), ins as (
    insert into public.notifications (user_id, type, project_id, application_id) select owner_id, 'application_waiting', project_id, app_id from w returning 1
  ) select count(*) into waiting_n from ins;

  -- A team of two or more, together for a week, with no update ever → nudge the owner to post one, once per project.
  with q as (
    select p.id, p.owner_id from public.projects p
    where p.lifecycle = 'active' and p.shipped_at is null
      and not exists (select 1 from public.project_updates u where u.project_id = p.id)
      and exists (select 1 from public.project_members m where m.project_id = p.id and m.user_id <> p.owner_id and m.joined_at < now() - interval '7 days')
      and not exists (select 1 from public.notifications n where n.project_id = p.id and n.type = 'first_update_reminder')
  ), ins as (
    insert into public.notifications (user_id, type, project_id) select owner_id, 'first_update_reminder', id from q returning 1
  ) select count(*) into first_n from ins;

  return jsonb_build_object('applications_waiting', waiting_n, 'first_update_reminders', first_n);
end $$;
revoke all on function public.send_nudges() from public, anon, authenticated;

do $$ begin
  create extension if not exists pg_cron;
  perform cron.schedule('assembly-nudges', '0 15 * * *', 'select public.send_nudges()');   -- daily, 15:00 UTC
exception when others then
  raise notice 'pg_cron not available — enable it in Dashboard → Database → Extensions, then run: select cron.schedule(''assembly-nudges'', ''0 15 * * *'', ''select public.send_nudges()'');';
end $$;

-- ═════════ 6. Task credit: at most 3 credited tasks per person per project per day ═════════
create or replace function public.task_credit_decide() returns trigger language plpgsql as $$
declare recent int;
begin
  new.credited := new.status = 'done' and new.assignee_id is not null
                  and new.completed_at is not null and new.completed_at - new.created_at >= interval '1 hour';
  if new.credited and (tg_op = 'INSERT' or not old.credited) then
    select count(*) into recent from public.tasks t
     where t.project_id = new.project_id and t.assignee_id = new.assignee_id and t.credited and t.id <> new.id and t.completed_at > now() - interval '24 hours';
    if recent >= 3 then new.credited := false; end if;
  end if;
  return new;
end $$;

-- Safety grants: signed-in users only.
do $$ declare f text; begin
  foreach f in array array['register_push_token(text, text)', 'unregister_push_token(text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
notify pgrst, 'reload schema';
