-- 033: Evidence-based contribution review.
--   * A Completed check-in is a contribution. It carries what was done, a link to the evidence, what kind of evidence it is, and
--     the person's own part in it. All of this is SELF-REPORTED: Assembly does not check external work.
--   * A founder, or a teammate who has been on the team for a day and is not flagged, can Acknowledge it or Dispute it (with a reason).
--     Nobody can review their own. A disputed contribution can be clarified by its owner and resolved by the founder.
--   * Every step is kept in contribution_events, which nobody can edit or delete from the app.
--   * The badge needs at least one Acknowledged contribution. Pending and disputed ones do not count.
-- Run 032 first, on its own. Safe to re-run.

do $$ begin
  if not exists (select 1 from pg_enum e join pg_type t on t.oid = e.enumtypid where t.typname = 'notification_type' and e.enumlabel = 'contribution_resolved') then
    raise exception 'Run 032_enum_values_7.sql first, on its own, then run this file.'; end if;
end $$;

-- ═════════ 1. The contribution record lives on the Completed check-in ═════════
alter table public.pulse_checkins
  add column if not exists evidence_type      text,
  add column if not exists my_part            text,
  add column if not exists review_status      text,
  add column if not exists reviewed_by        uuid references public.profiles (id) on delete set null,
  add column if not exists reviewed_at        timestamptz,
  add column if not exists dispute_reason     text,
  add column if not exists clarification      text,
  add column if not exists clarification_url  text,
  add column if not exists clarified_at       timestamptz,
  add column if not exists resolution         text,
  add column if not exists resolved_by        uuid references public.profiles (id) on delete set null,
  add column if not exists resolved_at        timestamptz,
  add column if not exists resolution_note    text;

-- Completed check-ins that already exist wait for review like any other.
update public.pulse_checkins set review_status = 'pending' where status = 'completed' and review_status is null;

do $$ begin
  alter table public.pulse_checkins add constraint pulse_evidence_type check (evidence_type is null or evidence_type in ('github_pr', 'commit', 'live_app', 'figma', 'document', 'other'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.pulse_checkins add constraint pulse_review_status check (review_status is null or (status = 'completed' and review_status in ('pending', 'acknowledged', 'disputed')));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.pulse_checkins add constraint pulse_review_lengths check (
    (my_part is null or char_length(my_part) <= 200) and (dispute_reason is null or char_length(dispute_reason) <= 500)
    and (clarification is null or char_length(clarification) <= 500) and (resolution_note is null or char_length(resolution_note) <= 500)
    and (clarification_url is null or (clarification_url ~* '^https://' and char_length(clarification_url) <= 300)));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.pulse_checkins add constraint pulse_resolution check (resolution is null or resolution in ('acknowledged', 'upheld'));
exception when duplicate_object then null; end $$;

-- A Completed check-in written any other way (the database owner, a test) still starts as Pending.
create or replace function public.pulse_default_review() returns trigger language plpgsql as $$
begin
  if new.status = 'completed' and new.review_status is null then new.review_status := 'pending'; end if;
  return new;
end $$;
drop trigger if exists a_pulse_default_review on public.pulse_checkins;
create trigger a_pulse_default_review before insert on public.pulse_checkins for each row execute function public.pulse_default_review();

-- ═════════ 2. The review history: every step, kept ═════════
create table if not exists public.contribution_events (
  id             uuid primary key default gen_random_uuid(),
  seq            bigint generated always as identity,   -- the order things happened in, even within the same instant
  checkin_id     uuid not null references public.pulse_checkins (id) on delete cascade,
  project_id     uuid not null references public.projects (id) on delete cascade,
  contributor_id uuid not null references public.profiles (id) on delete cascade,
  actor_id       uuid references public.profiles (id) on delete set null,
  action         text not null check (action in ('submitted', 'edited', 'acknowledged', 'disputed', 'clarified', 'resolved_acknowledged', 'resolved_upheld')),
  note           text check (note is null or char_length(note) <= 500),
  evidence_url   text check (evidence_url is null or (evidence_url ~* '^https://' and char_length(evidence_url) <= 300)),
  created_at     timestamptz not null default now()
);
create index if not exists contribution_events_checkin_idx on public.contribution_events (checkin_id, seq);
create index if not exists contribution_events_project_idx on public.contribution_events (project_id, created_at desc);
alter table public.contribution_events enable row level security;
revoke all on public.contribution_events from anon, authenticated;
grant select on public.contribution_events to authenticated;
drop policy if exists "events team read" on public.contribution_events;
create policy "events team read" on public.contribution_events for select to authenticated using (public.is_project_member(project_id));
-- People keep reading the history of their own contributions after they leave a project.
drop policy if exists "events own read" on public.contribution_events;
create policy "events own read" on public.contribution_events for select to authenticated using (contributor_id = auth.uid());
-- No insert / update / delete policy and no grant: only the functions below can add a step, and none can change one.

create or replace function public._contrib_event(p_checkin uuid, p_actor uuid, p_action text, p_note text, p_url text) returns void
language sql security definer set search_path = public as $$
  insert into public.contribution_events (checkin_id, project_id, contributor_id, actor_id, action, note, evidence_url)
  select c.id, c.project_id, c.user_id, p_actor, p_action, p_note, p_url from public.pulse_checkins c where c.id = p_checkin
$$;
revoke all on function public._contrib_event(uuid, uuid, text, text, text) from public, anon, authenticated;

-- Who may review: the founder, or a teammate who has been on the team for a day and has not gone quiet (not flagged).
create or replace function public._can_review(p_project uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_user is not null and (
    exists (select 1 from public.projects p where p.id = p_project and p.owner_id = p_user)
    or (exists (select 1 from public.project_members m where m.project_id = p_project and m.user_id = p_user and m.joined_at <= now() - interval '1 day')
        and public.pulse_missed_streak(p_project, p_user) < 2))
$$;
revoke all on function public._can_review(uuid, uuid) from public, anon, authenticated;

-- ═════════ 3. Submitting: a Completed update is a contribution and needs its evidence ═════════
drop function if exists public.submit_pulse_checkin(uuid, text, text, text, text);
create or replace function public.submit_pulse_checkin(p_project uuid, p_status text, p_url text, p_summary text, p_help text default null,
                                                       p_evidence_type text default null, p_my_part text default null) returns void
language plpgsql security definer set search_path = public as $$
declare p public.projects; cyc timestamptz := public.pulse_cycle_start(); ex public.pulse_checkins; had boolean; cid uuid;
  st text := case when p_status = 'active' then 'completed' else p_status end;
  s text := btrim(coalesce(p_summary, ''), E' \t\r\n'); h text := btrim(coalesce(p_help, ''), E' \t\r\n'); u text := nullif(btrim(coalesce(p_url, '')), '');
  et text := nullif(btrim(coalesce(p_evidence_type, '')), ''); part text := btrim(coalesce(p_my_part, ''), E' \t\r\n');
begin
  select * into p from public.projects where id = p_project;
  if not found or auth.uid() is null or not public.is_project_member(p_project) then raise exception 'Only people on the team can check in'; end if;
  if p.sprint_started_at is null then raise exception 'The sprint hasn’t started yet'; end if;
  if p.shipped_at is not null then raise exception 'This project has shipped'; end if;
  if st not in ('completed', 'in_progress', 'blocked') then raise exception 'Choose Completed, In progress or Blocked'; end if;
  if s = '' then raise exception 'Add a short description'; end if;
  if char_length(s) > 200 then raise exception 'Keep the description to 200 characters'; end if;
  if u is not null and (u !~* '^https://' or char_length(u) > 300) then raise exception 'Links must start with https://'; end if;
  if st = 'completed' then
    if u is null then raise exception 'Add a link to what you completed (a pull request, Figma frame, document or live URL)'; end if;
    if et is null or et not in ('github_pr', 'commit', 'live_app', 'figma', 'document', 'other') then raise exception 'Choose what kind of evidence the link is'; end if;
    if part = '' then raise exception 'Say what you personally contributed'; end if;
    if char_length(part) > 200 then raise exception 'Keep your part to 200 characters'; end if;
  end if;
  if st = 'blocked' then
    if h = '' then raise exception 'Say what help you need'; end if;
    if char_length(h) > 200 then raise exception 'Keep the help request to 200 characters'; end if;
  end if;

  select * into ex from public.pulse_checkins where project_id = p_project and user_id = auth.uid() and cycle_start = cyc;
  had := found;
  -- Once teammates have looked at a contribution, it is a record: it can be clarified, not rewritten.
  if had and ex.status = 'completed' and ex.review_status in ('acknowledged', 'disputed') then
    raise exception 'This week’s Completed update has already been reviewed, so it can’t be changed. Add a clarification instead, or share new work next week.'; end if;
  -- One piece of evidence is one contribution: the same link can’t be claimed in two different weeks.
  if st = 'completed' and exists (select 1 from public.pulse_checkins k where k.project_id = p_project and k.user_id = auth.uid() and k.status = 'completed' and k.proof_url = u and k.cycle_start <> cyc) then
    raise exception 'You already submitted that link as a contribution in another week'; end if;

  insert into public.pulse_checkins (project_id, user_id, cycle_start, status, proof_url, summary, help_needed, evidence_type, my_part, review_status)
  values (p_project, auth.uid(), cyc, st, u, s, case when st = 'blocked' then h end, case when st = 'completed' then et end, case when st = 'completed' then part end, case when st = 'completed' then 'pending' end)
  on conflict (project_id, user_id, cycle_start) do update
    set status = excluded.status, proof_url = excluded.proof_url, summary = excluded.summary, help_needed = excluded.help_needed,
        evidence_type = excluded.evidence_type, my_part = excluded.my_part, review_status = excluded.review_status, updated_at = now()
  returning id into cid;
  if not had then update public.contributions set checkins_count = checkins_count + 1 where project_id = p_project and user_id = auth.uid(); end if;

  if st = 'completed' then perform public._contrib_event(cid, auth.uid(), case when had and ex.status = 'completed' then 'edited' else 'submitted' end, null, u);
  elsif had and ex.status = 'completed' then perform public._contrib_event(cid, auth.uid(), 'edited', 'Changed to ' || replace(st, '_', ' ') || ' before it was reviewed', null); end if;

  update public.projects set last_activity_at = now() where id = p_project;
  if st = 'completed' then perform public.mark_progress(p_project); end if;
  if st = 'blocked' and p.owner_id <> auth.uid() and not exists (
    select 1 from public.notifications n where n.user_id = p.owner_id and n.type = 'pulse_blocked' and n.actor_id = auth.uid() and n.project_id = p_project and n.created_at >= cyc) then
    insert into public.notifications (user_id, type, actor_id, project_id, detail) values (p.owner_id, 'pulse_blocked', auth.uid(), p_project, left(h, 120));
  end if;
end $$;

-- ═════════ 4. Reviewing ═════════
create or replace function public._reviewable(p_checkin uuid) returns public.pulse_checkins
language plpgsql stable security definer set search_path = public as $$
declare c public.pulse_checkins;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into c from public.pulse_checkins where id = p_checkin;
  if not found or c.status <> 'completed' then raise exception 'Contribution not found'; end if;
  if c.user_id = auth.uid() then raise exception 'You can’t review your own contribution'; end if;
  if not public._can_review(c.project_id, auth.uid()) then raise exception 'Only the founder, or a teammate who has been on the team for a day, can review contributions'; end if;
  return c;
end $$;
revoke all on function public._reviewable(uuid) from public, anon, authenticated;

create or replace function public.acknowledge_contribution(p_checkin uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c public.pulse_checkins;
begin
  c := public._reviewable(p_checkin);
  if c.review_status is distinct from 'pending' then raise exception 'This contribution has already been reviewed'; end if;
  update public.pulse_checkins set review_status = 'acknowledged', reviewed_by = auth.uid(), reviewed_at = now() where id = p_checkin;
  perform public._contrib_event(p_checkin, auth.uid(), 'acknowledged', null, null);
  insert into public.notifications (user_id, type, actor_id, project_id) values (c.user_id, 'contribution_acknowledged', auth.uid(), c.project_id);
end $$;

create or replace function public.dispute_contribution(p_checkin uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare c public.pulse_checkins; r text := btrim(coalesce(p_reason, ''), E' \t\r\n');
begin
  c := public._reviewable(p_checkin);
  if c.review_status is distinct from 'pending' then raise exception 'This contribution has already been reviewed'; end if;
  if r = '' then raise exception 'Explain what you are disputing'; end if;
  if char_length(r) > 500 then raise exception 'Keep the explanation to 500 characters'; end if;
  update public.pulse_checkins set review_status = 'disputed', reviewed_by = auth.uid(), reviewed_at = now(), dispute_reason = r where id = p_checkin;
  perform public._contrib_event(p_checkin, auth.uid(), 'disputed', r, null);
  insert into public.notifications (user_id, type, actor_id, project_id, detail) values (c.user_id, 'contribution_disputed', auth.uid(), c.project_id, left(r, 120));
end $$;

-- The contributor answers a dispute. They can still do this after leaving the project.
create or replace function public.clarify_contribution(p_checkin uuid, p_note text, p_url text default null) returns void
language plpgsql security definer set search_path = public as $$
declare c public.pulse_checkins; p public.projects; n text := btrim(coalesce(p_note, ''), E' \t\r\n'); u text := nullif(btrim(coalesce(p_url, '')), '');
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into c from public.pulse_checkins where id = p_checkin;
  if not found or c.user_id <> auth.uid() or c.status <> 'completed' then raise exception 'Contribution not found'; end if;
  if c.review_status is distinct from 'disputed' then raise exception 'Only a disputed contribution can be clarified'; end if;
  if c.resolution is not null then raise exception 'This dispute has already been resolved'; end if;
  if n = '' then raise exception 'Explain, or add the missing evidence'; end if;
  if char_length(n) > 500 then raise exception 'Keep the clarification to 500 characters'; end if;
  if u is not null and (u !~* '^https://' or char_length(u) > 300) then raise exception 'Links must start with https://'; end if;
  update public.pulse_checkins set clarification = n, clarification_url = coalesce(u, clarification_url), clarified_at = now() where id = p_checkin;
  perform public._contrib_event(p_checkin, auth.uid(), 'clarified', n, u);
  select * into p from public.projects where id = c.project_id;
  insert into public.notifications (user_id, type, actor_id, project_id, detail)
  select distinct t, 'contribution_clarified'::notification_type, auth.uid(), c.project_id, left(n, 120)
    from unnest(array[p.owner_id, c.reviewed_by]) as t where t is not null and t <> auth.uid();
end $$;

-- The founder decides. If the contribution is the founder's own, another teammate (not the one who disputed it) decides.
create or replace function public.resolve_dispute(p_checkin uuid, p_outcome text, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare c public.pulse_checkins; p public.projects; n text := btrim(coalesce(p_note, ''), E' \t\r\n');
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into c from public.pulse_checkins where id = p_checkin;
  if not found or c.status <> 'completed' then raise exception 'Contribution not found'; end if;
  select * into p from public.projects where id = c.project_id;
  if c.review_status is distinct from 'disputed' then raise exception 'Only a disputed contribution can be resolved'; end if;
  if c.resolution is not null then raise exception 'This dispute has already been resolved'; end if;
  if c.user_id = auth.uid() then raise exception 'You can’t resolve a dispute about your own contribution'; end if;
  if c.user_id = p.owner_id then
    if not public._can_review(c.project_id, auth.uid()) or auth.uid() = c.reviewed_by then raise exception 'A different teammate has to resolve a dispute about the founder’s contribution'; end if;
  elsif p.owner_id is distinct from auth.uid() then raise exception 'Only the founder can resolve a dispute'; end if;
  if p_outcome not in ('acknowledged', 'upheld') then raise exception 'Choose to acknowledge the contribution or uphold the dispute'; end if;
  if n = '' then raise exception 'Say how you decided'; end if;
  if char_length(n) > 500 then raise exception 'Keep the note to 500 characters'; end if;
  update public.pulse_checkins
     set resolution = p_outcome, resolved_by = auth.uid(), resolved_at = now(), resolution_note = n,
         review_status = case when p_outcome = 'acknowledged' then 'acknowledged' else 'disputed' end
   where id = p_checkin;
  perform public._contrib_event(p_checkin, auth.uid(), case when p_outcome = 'acknowledged' then 'resolved_acknowledged' else 'resolved_upheld' end, n, null);
  insert into public.notifications (user_id, type, actor_id, project_id, detail) values (c.user_id, 'contribution_resolved', auth.uid(), c.project_id, p_outcome);
end $$;

-- ═════════ 5. The badge needs an Acknowledged contribution ═════════
create or replace function public._badge_eligible(p_project uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.projects p where p.id = p_project and p.sprint_started_at is not null and p.sprint_started_at <= now() - interval '7 days')
     and exists (select 1 from public.project_members m where m.project_id = p_project and m.user_id = p_user and m.joined_at <= now() - interval '7 days')
     and exists (select 1 from public.contributions c where c.project_id = p_project and c.user_id = p_user and c.left_at is null)
     and (select count(*) from public.pulse_checkins k where k.project_id = p_project and k.user_id = p_user) >= 2
     -- at least 1 contribution that a teammate has Acknowledged. Pending and disputed ones never count, and neither do In progress or Blocked.
     and exists (select 1 from public.pulse_checkins k where k.project_id = p_project and k.user_id = p_user and k.status = 'completed'
                    and k.review_status = 'acknowledged' and k.proof_url is not null and btrim(k.summary, E' \t\r\n') <> '')
     and public.pulse_missed_streak(p_project, p_user) < 2
$$;
revoke all on function public._badge_eligible(uuid, uuid) from public, anon, authenticated;

drop function if exists public.ship_preview(uuid);
create or replace function public.ship_preview(p_project uuid) returns table (
  user_id uuid, role_title text, is_owner boolean, checkins int, missed_streak int, summary text, built text[], badge_eligible boolean,
  completed int, days_on_team int, acknowledged int, pending int, disputed int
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
           greatest(0, floor(extract(epoch from (now() - m.joined_at)) / 86400)::int),
           (select count(*)::int from public.pulse_checkins k where k.project_id = p_project and k.user_id = m.user_id and k.review_status = 'acknowledged'),
           (select count(*)::int from public.pulse_checkins k where k.project_id = p_project and k.user_id = m.user_id and k.review_status = 'pending'),
           (select count(*)::int from public.pulse_checkins k where k.project_id = p_project and k.user_id = m.user_id and k.review_status = 'disputed')
      from public.projects p
      join public.project_members m on m.project_id = p.id
      left join public.contributions c on c.project_id = p.id and c.user_id = m.user_id and c.left_at is null
     where p.id = p_project
     order by (m.user_id = p.owner_id) desc, m.joined_at;
end $$;

-- ═════════ 6. The Pulse Check table shows each person's latest contribution and review state ═════════
drop function if exists public.pulse_status(uuid);
create or replace function public.pulse_status(p_project uuid) returns table (
  user_id uuid, role_title text, is_owner boolean, joined_at timestamptz,
  last_checkin_at timestamptz, last_status text, last_proof_url text, last_summary text,
  missed_streak int, checked_in_now boolean, health text, last_help text, completed_count int, checkin_count int,
  last_checkin_id uuid, last_review_status text, last_evidence_type text, last_my_part text,
  acknowledged_count int, pending_count int, disputed_count int, can_review boolean
) language plpgsql stable security definer set search_path = public as $$
declare cyc timestamptz := public.pulse_cycle_start(); viewer_ok boolean;
begin
  if not public.is_project_member(p_project) then return; end if;
  viewer_ok := public._can_review(p_project, auth.uid());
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
           (select count(*)::int from public.pulse_checkins c where c.project_id = p_project and c.user_id = m.user_id),
           l.id, l.review_status, l.evidence_type, l.my_part,
           (select count(*)::int from public.pulse_checkins c where c.project_id = p_project and c.user_id = m.user_id and c.review_status = 'acknowledged'),
           (select count(*)::int from public.pulse_checkins c where c.project_id = p_project and c.user_id = m.user_id and c.review_status = 'pending'),
           (select count(*)::int from public.pulse_checkins c where c.project_id = p_project and c.user_id = m.user_id and c.review_status = 'disputed'),
           (viewer_ok and m.user_id <> auth.uid())
      from public.projects p
      join public.project_members m on m.project_id = p.id
      left join lateral (select c.id, c.updated_at, c.status, c.proof_url, c.summary, c.help_needed, c.review_status, c.evidence_type, c.my_part
                           from public.pulse_checkins c where c.project_id = p.id and c.user_id = m.user_id order by c.cycle_start desc limit 1) l on true
     where p.id = p_project
     order by (m.user_id = p.owner_id) desc, m.joined_at;
end $$;

do $$ declare f text; begin
  foreach f in array array['submit_pulse_checkin(uuid, text, text, text, text, text, text)', 'acknowledge_contribution(uuid)', 'dispute_contribution(uuid, text)',
                            'clarify_contribution(uuid, text, text)', 'resolve_dispute(uuid, text, text)', 'pulse_status(uuid)', 'ship_preview(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- Push wording for the new notifications (the rest is unchanged from 031).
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
