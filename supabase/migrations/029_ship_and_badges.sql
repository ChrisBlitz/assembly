-- 029: Shipping, and the badge for finishing what you started.
--   * Shipping a sprint project needs a live product link AND a public code repository link.
--   * Everyone on the team who actually took part gets the "Verified 30-Day Builder" badge. Taking part means: still on the team,
--     at least one check-in, and not flagged (two missed check-ins in a row). The sprint also has to have run for at least a week.
--   * ship_preview() lets the founder see who will get it before pressing the button.
-- Badges are written only by ship_project(), never by hand. Run 028 first, on its own. Safe to re-run.

create table if not exists public.badges (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.profiles (id) on delete cascade,
  project_id   uuid references public.projects (id) on delete set null,
  project_name text not null check (char_length(project_name) <= 80),
  kind         text not null check (kind in ('builder_30')),
  awarded_at   timestamptz not null default now()
);
create unique index if not exists badges_once_per_project on public.badges (user_id, project_id, kind) where project_id is not null;
create index if not exists badges_user_idx on public.badges (user_id, awarded_at desc);
alter table public.badges enable row level security;
revoke all on public.badges from anon, authenticated;
grant select on public.badges to authenticated;
drop policy if exists "badges readable" on public.badges;
create policy "badges readable" on public.badges for select to authenticated using (true);   -- they exist to be seen on profiles
-- No insert / update / delete policies on purpose: only ship_project() can award one.

create or replace function public._badge_eligible(p_project uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.projects p where p.id = p_project and p.sprint_started_at is not null and p.sprint_started_at <= now() - interval '7 days')
     and exists (select 1 from public.project_members m where m.project_id = p_project and m.user_id = p_user)
     and exists (select 1 from public.contributions c where c.project_id = p_project and c.user_id = p_user and c.left_at is null and c.checkins_count >= 1)
     and public.pulse_missed_streak(p_project, p_user) < 2
$$;
revoke all on function public._badge_eligible(uuid, uuid) from public, anon, authenticated;

create or replace function public.ship_project(p_project uuid, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare proj public.projects; m record; earned int := 0;
begin
  select * into proj from public.projects where id = p_project;
  if not found or proj.owner_id is distinct from auth.uid() then raise exception 'Only the owner can ship a project'; end if;
  if proj.shipped_at is not null then raise exception 'This project has already shipped'; end if;
  if proj.sprint_started_at is not null then
    if coalesce(btrim(proj.demo_url), '') = '' then raise exception 'Add the live product link before shipping'; end if;
    if coalesce(btrim(proj.github_url), '') = '' then raise exception 'Add the public code repository link before shipping'; end if;
  elsif proj.github_url is null and proj.demo_url is null then
    raise exception 'Add a GitHub or demo link first — shipped projects need something people can open';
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
      insert into public.notifications (user_id, type, actor_id, project_id, detail) values (m.user_id, 'badge_earned', auth.uid(), p_project, 'Verified 30-Day Builder');
      earned := earned + 1;
    elsif m.user_id <> proj.owner_id then
      insert into public.notifications (user_id, type, actor_id, project_id) values (m.user_id, 'project_shipped', auth.uid(), p_project);
    end if;
  end loop;
end $$;

-- Who will get the badge, and what each person has said they built. Anyone on the team can look.
drop function if exists public.ship_preview(uuid);   -- its columns changed in 031, so a re-run must replace it
create or replace function public.ship_preview(p_project uuid) returns table (
  user_id uuid, role_title text, is_owner boolean, checkins int, missed_streak int, summary text, built text[], badge_eligible boolean
) language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_project_member(p_project) then return; end if;
  return query
    select m.user_id, m.role_title, (m.user_id = p.owner_id), coalesce(c.checkins_count, 0), public.pulse_missed_streak(p_project, m.user_id), coalesce(c.summary, ''),
           coalesce((select array_agg(ms.title order by ms.position) from public.milestones ms where ms.project_id = p_project and ms.assignee_id = m.user_id and ms.done), '{}'),
           public._badge_eligible(p_project, m.user_id)
      from public.projects p
      join public.project_members m on m.project_id = p.id
      left join public.contributions c on c.project_id = p.id and c.user_id = m.user_id and c.left_at is null
     where p.id = p_project
     order by (m.user_id = p.owner_id) desc, m.joined_at;
end $$;

-- Push wording for the two new notifications (the rest is unchanged from 027).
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
  foreach f in array array['ship_project(uuid, text)', 'ship_preview(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
notify pgrst, 'reload schema';
