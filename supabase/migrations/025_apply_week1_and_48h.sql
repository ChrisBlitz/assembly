-- 025: Applying with a commitment, and a creator who has to answer.
--   * Every new application names the exact thing the person will ship in Week 1 (at most 100 words)
--     and confirms the weekly hours the role asks for ("staked agreement").
--   * A creator who hasn't accepted or declined within 48 hours loses the application: it expires, so momentum doesn't die in an inbox.
--   * Profiles can list a Figma handle beside GitHub.
-- Safe to re-run. Applications made before this migration are left exactly as they are.

alter table public.applications
  add column if not exists week1_proposal      text not null default '',
  add column if not exists stake_agreed_hours  int;
do $$ begin
  alter table public.applications add constraint applications_stake_hours check (stake_agreed_hours is null or stake_agreed_hours between 1 and 80);
exception when duplicate_object then null; end $$;

alter table public.profiles add column if not exists figma text;
do $$ begin
  alter table public.profiles add constraint profiles_figma_len check (figma is null or char_length(figma) <= 100);
exception when duplicate_object then null; end $$;

-- A new application (made through the app, not by the database owner) must carry the proposal and the agreement.
create or replace function public.guard_application() returns trigger language plpgsql as $$
declare r public.project_roles; words int;
begin
  select * into r from public.project_roles x where x.id = new.role_id and x.project_id = new.project_id and not x.filled;
  if not found then raise exception 'That role isn’t open on this project'; end if;
  if exists (select 1 from public.project_members m where m.project_id = new.project_id and m.user_id = new.applicant_id) then
    raise exception 'You’re already on this team';
  end if;
  if exists (select 1 from public.projects p where p.id = new.project_id and public.is_blocked_between(p.owner_id, new.applicant_id)) then
    raise exception 'This project isn’t accepting your application';   -- keeps the block rule from migration 021
  end if;
  if current_user in ('authenticated', 'anon') then
    -- btrim alone only removes spaces, so line breaks and tabs are trimmed explicitly: a proposal of only line breaks is empty
    words := coalesce(array_length(regexp_split_to_array(btrim(new.week1_proposal, E' \t\r\n'), '\s+'), 1), 0);
    if btrim(new.week1_proposal, E' \t\r\n') = '' then words := 0; end if;
    if words < 1 then raise exception 'Say what exactly you will ship in Week 1'; end if;
    if words > 100 then raise exception 'Keep the Week 1 proposal to 100 words'; end if;
    if new.stake_agreed_hours is distinct from r.hours_per_week then raise exception 'Confirm the % hours a week this role needs', r.hours_per_week; end if;
  end if;
  return new;
end $$;

-- Expire what the creator has left waiting for 48 hours. Someone with an interview still ahead of them is not "left waiting".
create or replace function public.expire_stale_applications() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  with e as (
    update public.applications a set status = 'expired'
     where a.status = 'pending'
       and a.created_at < now() - interval '48 hours'
       and not (a.stage = 'interviewing' and a.interview_at is not null and a.interview_at > now())
    returning a.id, a.applicant_id, a.project_id
  ), ins as (
    insert into public.notifications (user_id, type, project_id, application_id)
    select applicant_id, 'application_expired', project_id, id from e returning 1
  ) select count(*) into n from e;
  return n;
end $$;
revoke all on function public.expire_stale_applications() from public, anon;
grant execute on function public.expire_stale_applications() to authenticated;   -- safe for anyone to call: it only applies the same rule to what is already stale

-- Deciding on something that has already run out its 48 hours is refused, so a late "accept" can't resurrect it.
create or replace function public.decide_application(app_id uuid, new_status application_status)
returns void language plpgsql security definer set search_path = public as $$
declare a public.applications; p public.projects; r public.project_roles; who text;
begin
  select * into a from public.applications where id = app_id;
  if not found then raise exception 'Application not found'; end if;
  select * into p from public.projects where id = a.project_id;
  if p.owner_id is distinct from auth.uid() then raise exception 'Only the project owner can decide'; end if;
  if new_status not in ('accepted', 'declined') then raise exception 'Invalid status'; end if;
  if a.status <> 'pending' then raise exception 'This application is no longer pending'; end if;
  if a.created_at < now() - interval '48 hours' and not (a.stage = 'interviewing' and a.interview_at is not null and a.interview_at > now()) then
    raise exception 'This application expired after 48 hours';
  end if;

  update public.applications set status = new_status where id = app_id;
  if new_status = 'accepted' then
    update public.project_roles set filled = true where id = a.role_id returning * into r;
    insert into public.project_members (project_id, user_id, role_title) values (a.project_id, a.applicant_id, coalesce(r.title, 'Member')) on conflict do nothing;
    select coalesce(nullif(name, ''), handle) into who from public.profiles where id = a.applicant_id;
    insert into public.messages (project_id, kind, body) values (a.project_id, 'system', '👋 ' || who || ' joined as ' || coalesce(r.title, 'a teammate') || '. Say hi!');
  end if;
  update public.projects set last_activity_at = now() where id = p.id;
end $$;

-- The daily health sweep, without the old fixed 21-day application rule (48 hours now covers it) and without hardware's longer patience.
create or replace function public.sweep_project_health() returns jsonb
language plpgsql security definer set search_path = public as $$
declare dormant_n int := 0; expired_n int := 0; transferred_n int := 0; c record;
begin
  with d as (
    update public.projects set lifecycle = 'dormant', dormant_since = now()
     where lifecycle = 'active' and shipped_at is null and last_activity_at < now() - interval '45 days'
    returning id, owner_id
  ), n as (
    insert into public.notifications (user_id, type, project_id) select owner_id, 'project_dormant', id from d returning 1
  ) select count(*) into dormant_n from d;

  expired_n := public.expire_stale_applications();
  with e as (
    update public.applications a set status = 'expired'
     where a.status = 'pending' and exists (select 1 from public.projects p where p.id = a.project_id and p.lifecycle = 'dormant')
    returning a.id, a.applicant_id, a.project_id
  ), n as (
    insert into public.notifications (user_id, type, project_id, application_id) select applicant_id, 'application_expired', project_id, id from e returning 1
  ) select expired_n + count(*) into expired_n from e;

  for c in
    select oc.project_id, oc.claimant_id from public.ownership_claims oc join public.projects p on p.id = oc.project_id
     where oc.status = 'pending' and oc.created_at < now() - interval '7 days' and p.lifecycle = 'dormant'
  loop
    perform public.do_transfer(c.project_id, c.claimant_id, 'auto');
    transferred_n := transferred_n + 1;
  end loop;
  return jsonb_build_object('dormant', dormant_n, 'expired', expired_n, 'transferred', transferred_n);
end $$;

-- The creator is reminded after 24 hours, with a day left to answer (once per application).
create or replace function public.send_nudges() returns jsonb
language plpgsql security definer set search_path = public as $$
declare waiting_n int := 0; first_n int := 0;
begin
  with w as (
    select a.id as app_id, a.project_id, p.owner_id
    from public.applications a join public.projects p on p.id = a.project_id
    where a.status = 'pending' and a.stage = 'applied' and a.created_at < now() - interval '24 hours' and p.lifecycle = 'active'
      and not exists (select 1 from public.notifications n where n.application_id = a.id and n.type = 'application_waiting')
  ), ins as (
    insert into public.notifications (user_id, type, project_id, application_id) select owner_id, 'application_waiting', project_id, app_id from w returning 1
  ) select count(*) into waiting_n from ins;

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

-- Hourly, so the 48-hour rule is kept within the hour. (Needs pg_cron: Dashboard → Database → Extensions.)
do $$ begin
  create extension if not exists pg_cron;
  perform cron.schedule('assembly-expire-applications', '5 * * * *', 'select public.expire_stale_applications()');
  perform cron.schedule('assembly-nudges', '10 * * * *', 'select public.send_nudges()');
exception when others then
  raise notice 'pg_cron not available — enable it in Dashboard → Database → Extensions, then run: select cron.schedule(''assembly-expire-applications'', ''5 * * * *'', ''select public.expire_stale_applications()''); select cron.schedule(''assembly-nudges'', ''10 * * * *'', ''select public.send_nudges()'');';
end $$;
notify pgrst, 'reload schema';
