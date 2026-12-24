-- 061: the "trust and care" batch (24 Dec 2026). Needs 056 (archive), 057 (invitations), 058 (public pages) and 061a (notification kinds) first.
-- Everything is additive and safe to re-run. Nothing here changes what any existing screen does until the new screens use it.
--
--  1  Moderation: an administrator can warn, temporarily restrict an account, archive/restore a project, always with a written
--     reason; the person is told, and can appeal once per decision; an administrator decides the appeal.
--     A restricted account can still read everything and appeal, but cannot post projects, apply, message or post updates until it ends.
--  2  Handover: leave a project with a note (open tasks are un-assigned and the team is told); a quiet-founder alert to the team;
--     continuity_check() lists what would be left behind before a project is archived.
--  3  Project health alerts: a daily check tells the founder ONCE when a risk first appears (overdue milestone, overdue or blocked task).
--  4  Case study text on a project, shown on its public showcase.
--  5  Team notes: decision log and documentation pages (team only).
--  6  Peer feedback after shipping: private; the receiver sees it without the author's name; never public.
--  7  Skill evidence: "used in N projects" counts (never "proficient").
--  8  Saved builders: named shortlists, private to their owner.
--  9  This-week digest for the signed-in person.
-- 10  Slack / Discord: a founder can send three kinds of team events to a webhook they paste; only hooks.slack.com and discord.com are accepted.
-- 11  Passport visibility: a person can hide their Verified Builder badge from other people and from their public page.
-- 12  Administrator view of Copilot usage; unfinished (never-started) account preview and deletion by an administrator.
-- Roll back: see the drop statements at the end of this file (commented).

-- ═════════ 1. Moderation ═════════
create table if not exists public.moderation_actions (
  id          uuid primary key default gen_random_uuid(),
  admin_id    uuid references public.profiles (id) on delete set null,
  target_kind text not null check (target_kind in ('user', 'project')),
  target_id   uuid not null,
  owner_id    uuid references public.profiles (id) on delete cascade,     -- the person the decision is about (the account, or the project's founder)
  action      text not null check (action in ('warn', 'restrict', 'lift', 'archive_project', 'restore_project')),
  reason      text not null check (char_length(btrim(reason)) between 5 and 500),
  report_id   uuid references public.reports (id) on delete set null,
  expires_at  timestamptz,                                                 -- only for 'restrict'
  reversed_at timestamptz,                                                 -- set when an appeal succeeded
  created_at  timestamptz not null default now()
);
create index if not exists moderation_actions_owner on public.moderation_actions (owner_id, created_at desc);
alter table public.moderation_actions enable row level security;
revoke all on public.moderation_actions from anon, authenticated;

create table if not exists public.moderation_appeals (
  id         uuid primary key default gen_random_uuid(),
  action_id  uuid not null unique references public.moderation_actions (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  message    text not null check (char_length(btrim(message)) between 10 and 1000),
  status     text not null default 'open' check (status in ('open', 'upheld', 'reversed')),
  response   text check (response is null or char_length(response) <= 500),
  decided_by uuid references public.profiles (id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.moderation_appeals enable row level security;
revoke all on public.moderation_appeals from anon, authenticated;

create table if not exists public.account_restrictions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  action_id  uuid references public.moderation_actions (id) on delete cascade,
  expires_at timestamptz not null,
  lifted_at  timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists account_restrictions_user on public.account_restrictions (user_id, expires_at desc);
alter table public.account_restrictions enable row level security;
revoke all on public.account_restrictions from anon, authenticated;

create or replace function public.restricted_until(p_user uuid) returns timestamptz
language sql stable security definer set search_path = public as $$
  select max(expires_at) from public.account_restrictions
   where user_id = p_user and lifted_at is null and expires_at > now() and (p_user = auth.uid() or public.is_admin())   -- you can ask about yourself only
$$;
revoke all on function public.restricted_until(uuid) from public, anon;
grant execute on function public.restricted_until(uuid) to authenticated;

create or replace function public.block_if_restricted() returns trigger
language plpgsql set search_path = public as $$
declare who uuid; until timestamptz;
begin
  if current_user not in ('authenticated', 'anon') then return new; end if;     -- the server's own jobs are never blocked
  execute format('select ($1).%I', tg_argv[0]) into who using new;
  if who is null then return new; end if;
  until := public.restricted_until(who);
  if until is not null then
    raise exception 'Your account is limited until % because of a moderation decision. You can still read everything, and you can appeal in Settings.', to_char(until, 'DD Mon YYYY');
  end if;
  return new;
end $$;
revoke all on function public.block_if_restricted() from public, anon, authenticated;
drop trigger if exists a_restricted on public.projects;            create trigger a_restricted before insert on public.projects            for each row execute function public.block_if_restricted('owner_id');
drop trigger if exists a_restricted on public.applications;        create trigger a_restricted before insert on public.applications        for each row execute function public.block_if_restricted('applicant_id');
drop trigger if exists a_restricted on public.messages;            create trigger a_restricted before insert on public.messages            for each row execute function public.block_if_restricted('sender_id');
drop trigger if exists a_restricted on public.direct_messages;     create trigger a_restricted before insert on public.direct_messages     for each row execute function public.block_if_restricted('sender_id');
drop trigger if exists a_restricted on public.project_updates;     create trigger a_restricted before insert on public.project_updates     for each row execute function public.block_if_restricted('author_id');

-- An administrator's decision. Always has a reason; the person is told; a report (if given) is marked actioned.
create or replace function public.admin_take_action(p_kind text, p_target uuid, p_action text, p_reason text, p_days int default null, p_report uuid default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_owner uuid; v_id uuid; v_exp timestamptz; v_reason text := btrim(coalesce(p_reason, ''));
begin
  if not public.is_admin() then raise exception 'Administrators only'; end if;
  if char_length(v_reason) < 5 then raise exception 'Write the reason: the person will see it'; end if;
  if p_kind = 'user' and p_action not in ('warn', 'restrict', 'lift') then raise exception 'For an account: warn, restrict or lift'; end if;
  if p_kind = 'project' and p_action not in ('archive_project', 'restore_project') then raise exception 'For a project: archive or restore'; end if;
  if p_kind not in ('user', 'project') then raise exception 'Choose an account or a project'; end if;
  if p_kind = 'user' then
    select id into v_owner from public.profiles where id = p_target;
    if v_owner is null then raise exception 'Account not found'; end if;
    if exists (select 1 from public.admins where user_id = p_target) then raise exception 'You can’t act on an administrator account here'; end if;
  else
    select owner_id into v_owner from public.projects where id = p_target;
    if v_owner is null then raise exception 'Project not found'; end if;
  end if;
  if p_action = 'restrict' then
    if p_days is null or p_days < 1 or p_days > 90 then raise exception 'A restriction lasts 1 to 90 days'; end if;
    v_exp := now() + make_interval(days => p_days);
  end if;
  insert into public.moderation_actions (admin_id, target_kind, target_id, owner_id, action, reason, report_id, expires_at)
  values (auth.uid(), p_kind, p_target, v_owner, p_action, left(v_reason, 500), p_report, v_exp) returning id into v_id;
  if p_action = 'restrict' then
    insert into public.account_restrictions (user_id, action_id, expires_at) values (p_target, v_id, v_exp);
  elsif p_action = 'lift' then
    update public.account_restrictions set lifted_at = now() where user_id = p_target and lifted_at is null;
  elsif p_action = 'archive_project' then
    update public.projects set archived_at = coalesce(archived_at, now()) where id = p_target;
  elsif p_action = 'restore_project' then
    update public.projects set archived_at = null where id = p_target;
  end if;
  if p_report is not null then
    update public.reports set status = 'actioned', reviewed_by = auth.uid(), reviewed_at = now(), resolution_note = left(v_reason, 500) where id = p_report;
  end if;
  insert into public.notifications (user_id, type, actor_id, project_id)
  values (v_owner, 'moderation_action', null, case when p_kind = 'project' then p_target end);
  return v_id;
end $$;

create or replace function public.admin_list_actions(p_limit int default 50) returns table (
  id uuid, target_kind text, target_id uuid, target_name text, action text, reason text, expires_at timestamptz, reversed_at timestamptz, created_at timestamptz, appeal_status text
) language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Administrators only'; end if;
  return query
    select a.id, a.target_kind, a.target_id,
           case a.target_kind when 'user' then (select coalesce(nullif(x.name, ''), x.handle) from public.profiles x where x.id = a.target_id)
                              else (select x.name from public.projects x where x.id = a.target_id) end,
           a.action, a.reason, a.expires_at, a.reversed_at, a.created_at, (select ap.status from public.moderation_appeals ap where ap.action_id = a.id)
      from public.moderation_actions a order by a.created_at desc limit least(greatest(coalesce(p_limit, 50), 1), 200);
end $$;

create or replace function public.admin_list_appeals(p_status text default 'open') returns table (
  id uuid, action_id uuid, user_id uuid, user_name text, action text, action_reason text, message text, status text, response text, created_at timestamptz
) language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Administrators only'; end if;
  return query
    select ap.id, ap.action_id, ap.user_id, (select coalesce(nullif(x.name, ''), x.handle) from public.profiles x where x.id = ap.user_id),
           a.action, a.reason, ap.message, ap.status, ap.response, ap.created_at
      from public.moderation_appeals ap join public.moderation_actions a on a.id = ap.action_id
     where p_status is null or ap.status = p_status order by ap.created_at;
end $$;

create or replace function public.admin_decide_appeal(p_appeal uuid, p_outcome text, p_response text) returns void
language plpgsql security definer set search_path = public as $$
declare ap public.moderation_appeals; a public.moderation_actions;
begin
  if not public.is_admin() then raise exception 'Administrators only'; end if;
  if p_outcome not in ('upheld', 'reversed') then raise exception 'Choose: keep the decision, or reverse it'; end if;
  select * into ap from public.moderation_appeals where id = p_appeal for update;
  if not found then raise exception 'Appeal not found'; end if;
  if ap.status <> 'open' then raise exception 'This appeal was already decided'; end if;
  select * into a from public.moderation_actions where id = ap.action_id;
  update public.moderation_appeals set status = p_outcome, response = left(btrim(coalesce(p_response, '')), 500), decided_by = auth.uid(), decided_at = now() where id = p_appeal;
  if p_outcome = 'reversed' then
    update public.moderation_actions set reversed_at = now() where id = a.id;
    if a.action = 'restrict' then update public.account_restrictions set lifted_at = now() where action_id = a.id and lifted_at is null;
    elsif a.action = 'archive_project' then update public.projects set archived_at = null where id = a.target_id; end if;
  end if;
  insert into public.notifications (user_id, type, project_id) values (ap.user_id, 'appeal_decided', case when a.target_kind = 'project' then a.target_id end);
end $$;

-- What the signed-in person can see about decisions on them, and whether they have appealed.
create or replace function public.my_moderation() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'restricted_until', public.restricted_until(auth.uid()),
    'actions', coalesce((select jsonb_agg(jsonb_build_object(
        'id', a.id, 'action', a.action, 'reason', a.reason, 'expires_at', a.expires_at, 'reversed', a.reversed_at is not null, 'created_at', a.created_at,
        'target_kind', a.target_kind, 'target_name', case a.target_kind when 'project' then (select p.name from public.projects p where p.id = a.target_id) end,
        'appeal', (select jsonb_build_object('status', ap.status, 'response', ap.response) from public.moderation_appeals ap where ap.action_id = a.id)
      ) order by a.created_at desc) from public.moderation_actions a where a.owner_id = auth.uid() and a.action <> 'lift' and a.created_at > now() - interval '180 days'), '[]'::jsonb))
$$;

create or replace function public.appeal_moderation(p_action uuid, p_message text) returns void
language plpgsql security definer set search_path = public as $$
declare a public.moderation_actions;
begin
  select * into a from public.moderation_actions where id = p_action;
  if not found or a.owner_id is distinct from auth.uid() then raise exception 'You can only appeal a decision about you or your project'; end if;
  if a.action in ('lift', 'restore_project') then raise exception 'There is nothing to appeal here'; end if;
  if a.reversed_at is not null then raise exception 'This decision was already reversed'; end if;
  if exists (select 1 from public.moderation_appeals where action_id = p_action) then raise exception 'You have already appealed this decision'; end if;
  if char_length(btrim(coalesce(p_message, ''))) < 10 then raise exception 'Tell us why in a sentence or two'; end if;
  insert into public.moderation_appeals (action_id, user_id, message) values (p_action, auth.uid(), left(btrim(p_message), 1000));
end $$;

-- ═════════ 2. Handover and continuity ═════════
create or replace function public.leave_project_with_handover(p_project uuid, p_note text default '') returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_owner uuid; me text; n int; note text := left(btrim(coalesce(p_note, '')), 500);
begin
  select owner_id into v_owner from public.projects where id = p_project;
  if v_owner is null then raise exception 'Project not found'; end if;
  if v_owner = auth.uid() then raise exception 'Hand the project to a teammate before leaving'; end if;
  if not exists (select 1 from public.project_members where project_id = p_project and user_id = auth.uid()) then raise exception 'You’re not on this team'; end if;
  select coalesce(nullif(name, ''), handle) into me from public.profiles where id = auth.uid();
  update public.tasks set assignee_id = null where project_id = p_project and assignee_id = auth.uid() and status <> 'done';
  get diagnostics n = row_count;
  update public.milestones set assignee_id = null where project_id = p_project and assignee_id = auth.uid() and not done;
  insert into public.messages (project_id, sender_id, kind, body)
  values (p_project, null, 'system', left(me || ' left the team. ' || n || ' open task' || case when n = 1 then ' was' else 's were' end || ' un-assigned and need a new owner.' || case when note <> '' then ' Handover note: ' || note else '' end, 1000));
  perform public._drop_member(p_project, auth.uid(), 'left');
  insert into public.notifications (user_id, type, actor_id, project_id) values (v_owner, 'member_left', auth.uid(), p_project);
  return jsonb_build_object('unassigned', n);
end $$;

-- What would be left behind if this project were archived or abandoned now. Members of the team only.
create or replace function public.continuity_check(p_project uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_project_member(p_project) and not public.owns_project(p_project) then raise exception 'Team members only'; end if;
  return jsonb_build_object(
    'open_tasks', (select count(*) from public.tasks where project_id = p_project and status <> 'done'),
    'open_milestones', (select count(*) from public.milestones where project_id = p_project and not done),
    'teammates', (select count(*) from public.project_members m join public.projects p on p.id = m.project_id where m.project_id = p_project and m.user_id <> p.owner_id),
    'pending_applications', (select count(*) from public.applications where project_id = p_project and status = 'pending'),
    'shipped', (select shipped_at is not null from public.projects where id = p_project));
end $$;

-- ═════════ 3. Project health alerts (the founder hears ONCE when a risk first appears) ═════════
create table if not exists public.health_alert_log (
  project_id uuid not null references public.projects (id) on delete cascade,
  kind       text not null,
  ref_id     uuid not null,
  created_at timestamptz not null default now(),
  primary key (project_id, kind, ref_id)
);
alter table public.health_alert_log enable row level security;
revoke all on public.health_alert_log from anon, authenticated;

create or replace function public.sweep_health_alerts() returns jsonb
language plpgsql security definer set search_path = public as $$
declare n_alerts int := 0; c record; fresh int;
begin
  for c in select p.id, p.owner_id from public.projects p
            where p.published_at is not null and p.archived_at is null and p.shipped_at is null and p.lifecycle = 'active' loop
    with found as (
      select 'milestone_overdue'::text kind, m.id ref from public.milestones m where m.project_id = c.id and not m.done and m.target_on is not null and m.target_on < current_date
      union all
      select 'task_overdue', t.id from public.tasks t where t.project_id = c.id and t.status <> 'done' and t.due_on is not null and t.due_on < current_date - 1
      union all
      select 'task_blocked', t.id from public.tasks t where t.project_id = c.id and t.blocked and t.status <> 'done' and coalesce(t.status_changed_at, t.created_at) < now() - interval '2 days'
    ), ins as (
      insert into public.health_alert_log (project_id, kind, ref_id) select c.id, f.kind, f.ref from found f on conflict do nothing returning 1
    ) select count(*) into fresh from ins;
    if fresh > 0 then
      insert into public.notifications (user_id, type, project_id) values (c.owner_id, 'project_health', c.id);
      n_alerts := n_alerts + 1;
    end if;
  end loop;
  -- A quiet founder: the team hears once if the founder has been silent for 3 weeks (the 45-day dormant rule still decides takeover).
  for c in select p.id, p.owner_id from public.projects p
            where p.published_at is not null and p.archived_at is null and p.shipped_at is null and p.lifecycle = 'active'
              and p.last_activity_at < now() - interval '21 days'
              and exists (select 1 from public.project_members m where m.project_id = p.id and m.user_id <> p.owner_id) loop
    insert into public.health_alert_log (project_id, kind, ref_id) values (c.id, 'founder_quiet', c.id) on conflict do nothing;
    if found then
      insert into public.notifications (user_id, type, project_id)
      select m.user_id, 'handover_needed', c.id from public.project_members m where m.project_id = c.id and m.user_id <> c.owner_id;
      n_alerts := n_alerts + 1;
    end if;
  end loop;
  return jsonb_build_object('alerts', n_alerts);
end $$;
revoke all on function public.sweep_health_alerts() from public, anon, authenticated;
do $$ begin
  create extension if not exists pg_cron;
  perform cron.schedule('assembly-health-alerts', '0 5 * * *', 'select public.sweep_health_alerts()');
exception when others then raise notice 'pg_cron not available: health alerts will not run by themselves until it is enabled.';
end $$;

-- ═════════ 4. Case study ═════════
alter table public.projects add column if not exists case_study text check (case_study is null or char_length(case_study) <= 4000);

-- ═════════ 5. Team notes: decisions and documentation ═════════
create table if not exists public.project_decisions (
  id         uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  title      text not null check (char_length(btrim(title)) between 3 and 140),
  why        text not null default '' check (char_length(why) <= 2000),
  decided_on date not null default current_date,
  author_id  uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists project_decisions_project on public.project_decisions (project_id, decided_on desc, created_at desc);
create table if not exists public.project_docs (
  id         uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  title      text not null check (char_length(btrim(title)) between 2 and 120),
  body       text not null default '' check (char_length(body) <= 20000),
  author_id  uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists project_docs_project on public.project_docs (project_id, updated_at desc);
alter table public.project_decisions enable row level security;
alter table public.project_docs enable row level security;
revoke all on public.project_decisions, public.project_docs from anon;
drop policy if exists "decisions team read" on public.project_decisions;   create policy "decisions team read" on public.project_decisions for select to authenticated using (public.is_project_member(project_id) or public.owns_project(project_id));
drop policy if exists "decisions team add" on public.project_decisions;    create policy "decisions team add" on public.project_decisions for insert to authenticated with check (author_id = auth.uid() and (public.is_project_member(project_id) or public.owns_project(project_id)));
drop policy if exists "decisions edit own or owner" on public.project_decisions; create policy "decisions edit own or owner" on public.project_decisions for update to authenticated using (author_id = auth.uid() or public.owns_project(project_id)) with check (author_id = auth.uid() or public.owns_project(project_id));
drop policy if exists "decisions delete own or owner" on public.project_decisions; create policy "decisions delete own or owner" on public.project_decisions for delete to authenticated using (author_id = auth.uid() or public.owns_project(project_id));
drop policy if exists "docs team read" on public.project_docs;   create policy "docs team read" on public.project_docs for select to authenticated using (public.is_project_member(project_id) or public.owns_project(project_id));
drop policy if exists "docs team add" on public.project_docs;    create policy "docs team add" on public.project_docs for insert to authenticated with check (author_id = auth.uid() and (public.is_project_member(project_id) or public.owns_project(project_id)));
drop policy if exists "docs team edit" on public.project_docs;   create policy "docs team edit" on public.project_docs for update to authenticated using (public.is_project_member(project_id) or public.owns_project(project_id)) with check (public.is_project_member(project_id) or public.owns_project(project_id));
drop policy if exists "docs delete own or owner" on public.project_docs; create policy "docs delete own or owner" on public.project_docs for delete to authenticated using (author_id = auth.uid() or public.owns_project(project_id));
create or replace function public.stamp_doc() returns trigger language plpgsql as $$
begin new.updated_at := now(); if current_user in ('authenticated', 'anon') then new.updated_by := auth.uid(); end if; return new; end $$;
drop trigger if exists a_stamp on public.project_docs; create trigger a_stamp before update on public.project_docs for each row execute function public.stamp_doc();
drop trigger if exists a_rate_limit on public.project_decisions; create trigger a_rate_limit before insert on public.project_decisions for each row execute function public.limit_inserts('author_id', '3600', '60');
drop trigger if exists a_rate_limit on public.project_docs; create trigger a_rate_limit before insert on public.project_docs for each row execute function public.limit_inserts('author_id', '3600', '60');

-- ═════════ 6. Peer feedback after shipping (private) ═════════
create table if not exists public.peer_feedback (
  id         uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  from_user  uuid not null references public.profiles (id) on delete cascade,
  to_user    uuid not null references public.profiles (id) on delete cascade,
  strengths  text not null check (char_length(btrim(strengths)) between 5 and 600),
  suggestion text not null default '' check (char_length(suggestion) <= 600),
  created_at timestamptz not null default now(),
  unique (project_id, from_user, to_user),
  check (from_user <> to_user)
);
alter table public.peer_feedback enable row level security;
revoke all on public.peer_feedback from anon, authenticated;
grant select on public.peer_feedback to authenticated;
drop policy if exists "feedback given is yours" on public.peer_feedback;
create policy "feedback given is yours" on public.peer_feedback for select to authenticated using (from_user = auth.uid());

create or replace function public.give_peer_feedback(p_project uuid, p_to uuid, p_strengths text, p_suggestion text default '') returns void
language plpgsql security definer set search_path = public as $$
declare onteam uuid[];
begin
  if not exists (select 1 from public.projects where id = p_project and shipped_at is not null) then raise exception 'Feedback opens once the project has shipped'; end if;
  if p_to = auth.uid() then raise exception 'Choose a teammate'; end if;
  if not (public.is_project_member(p_project) or public.owns_project(p_project)) then raise exception 'Only people on the team can give feedback'; end if;
  if not exists (select 1 from public.project_members where project_id = p_project and user_id = p_to) then raise exception 'That person was not on this team'; end if;
  insert into public.peer_feedback (project_id, from_user, to_user, strengths, suggestion)
  values (p_project, auth.uid(), p_to, left(btrim(p_strengths), 600), left(btrim(coalesce(p_suggestion, '')), 600))
  on conflict (project_id, from_user, to_user) do update set strengths = excluded.strengths, suggestion = excluded.suggestion;
  insert into public.notifications (user_id, type, project_id) select p_to, 'peer_feedback', p_project
   where not exists (select 1 from public.notifications n where n.user_id = p_to and n.type = 'peer_feedback' and n.project_id = p_project and n.created_at > now() - interval '1 day');
end $$;

-- What teammates wrote about ME: without their names, only to me, never public.
create or replace function public.my_peer_feedback() returns table (project_id uuid, project_name text, strengths text, suggestion text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select f.project_id, p.name, f.strengths, f.suggestion, f.created_at
    from public.peer_feedback f join public.projects p on p.id = f.project_id
   where f.to_user = auth.uid() order by f.created_at desc limit 100
$$;

-- ═════════ 7. Skill evidence ("used in N projects") ═════════
create or replace function public.skill_evidence(p_user uuid) returns table (skill text, projects int, shipped int)
language sql stable security definer set search_path = public as $$
  select s, count(distinct p.id)::int, count(distinct p.id) filter (where p.shipped_at is not null)::int
    from public.profiles pr
    cross join lateral unnest(coalesce(pr.skills, '{}')) as s
    join public.project_members m on m.user_id = pr.id
    join public.projects p on p.id = m.project_id and p.published_at is not null
   where pr.id = p_user and auth.uid() is not null
     and exists (select 1 from unnest(coalesce(p.tech_stack, '{}')) t where lower(t) = lower(s)
                 union all select 1 from public.project_roles r where r.project_id = p.id and exists (select 1 from unnest(coalesce(r.skills, '{}')) rs where lower(rs) = lower(s)))
   group by s order by count(distinct p.id) desc, s limit 30
$$;

-- ═════════ 8. Saved builders (private shortlists) ═════════
create table if not exists public.builder_lists (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name       text not null check (char_length(btrim(name)) between 1 and 60),
  created_at timestamptz not null default now(),
  unique (owner_id, name)
);
create table if not exists public.builder_list_items (
  list_id    uuid not null references public.builder_lists (id) on delete cascade,
  builder_id uuid not null references public.profiles (id) on delete cascade,
  note       text not null default '' check (char_length(note) <= 300),
  added_at   timestamptz not null default now(),
  primary key (list_id, builder_id)
);
alter table public.builder_lists enable row level security;
alter table public.builder_list_items enable row level security;
revoke all on public.builder_lists, public.builder_list_items from anon;
drop policy if exists "lists own" on public.builder_lists; create policy "lists own" on public.builder_lists for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
drop policy if exists "list items own" on public.builder_list_items;
create policy "list items own" on public.builder_list_items for all to authenticated
  using (exists (select 1 from public.builder_lists l where l.id = list_id and l.owner_id = auth.uid()))
  with check (exists (select 1 from public.builder_lists l where l.id = list_id and l.owner_id = auth.uid()));
create or replace function public.cap_lists() returns trigger language plpgsql as $$
begin
  if (select count(*) from public.builder_lists where owner_id = new.owner_id) >= 20 then raise exception 'You can keep up to 20 lists'; end if;
  return new;
end $$;
create or replace function public.cap_list_items() returns trigger language plpgsql as $$
begin
  if (select count(*) from public.builder_list_items where list_id = new.list_id) >= 200 then raise exception 'A list holds up to 200 people'; end if;
  return new;
end $$;
drop trigger if exists a_cap on public.builder_lists; create trigger a_cap before insert on public.builder_lists for each row execute function public.cap_lists();
drop trigger if exists a_cap on public.builder_list_items; create trigger a_cap before insert on public.builder_list_items for each row execute function public.cap_list_items();

-- ═════════ 9. This week (digest) ═════════
create or replace function public.my_week() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'tasks_done', (select count(*) from public.tasks t where t.status = 'done' and t.completed_at > now() - interval '7 days' and (public.is_project_member(t.project_id) or public.owns_project(t.project_id))),
    'milestones_done', (select count(*) from public.notifications n where n.user_id = auth.uid() and n.type = 'milestone_done' and n.created_at > now() - interval '7 days'),
    'new_applications', (select count(*) from public.applications a join public.projects p on p.id = a.project_id where p.owner_id = auth.uid() and a.created_at > now() - interval '7 days'),
    'waiting_for_you', (select count(*) from public.applications a join public.projects p on p.id = a.project_id where p.owner_id = auth.uid() and a.status = 'pending'),
    'unread', (select count(*) from public.notifications where user_id = auth.uid() and read_at is null),
    'new_projects', (select count(*) from public.projects p where p.published_at > now() - interval '7 days' and p.archived_at is null and p.owner_id <> auth.uid()))
$$;

-- ═════════ 10. Slack / Discord ═════════
create table if not exists public.project_webhooks (
  project_id uuid primary key references public.projects (id) on delete cascade,
  url        text not null check (url ~ '^https://(hooks\.slack\.com/services/|discord\.com/api/webhooks/|discordapp\.com/api/webhooks/)[A-Za-z0-9_/\-]+$' and char_length(url) <= 300),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.project_webhooks enable row level security;
revoke all on public.project_webhooks from anon, authenticated;
-- The address is a secret: nobody reads it from the app. The founder can only see THAT one is set.
create or replace function public.set_project_webhook(p_project uuid, p_url text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.owns_project(p_project) then raise exception 'Only the founder can connect Slack or Discord'; end if;
  if p_url is null or btrim(p_url) = '' then delete from public.project_webhooks where project_id = p_project; return; end if;
  insert into public.project_webhooks (project_id, url, created_by) values (p_project, btrim(p_url), auth.uid())
  on conflict (project_id) do update set url = excluded.url, created_by = excluded.created_by, created_at = now();
exception when check_violation then raise exception 'That doesn’t look like a Slack or Discord webhook address';
end $$;
create or replace function public.has_project_webhook(p_project uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.owns_project(p_project) and exists (select 1 from public.project_webhooks where project_id = p_project)
$$;
create or replace function public._send_webhook(p_project uuid, p_text text) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare u text;
begin
  select url into u from public.project_webhooks where project_id = p_project;
  if u is null then return; end if;
  begin
    perform net.http_post(url := u, body := case when u like '%slack.com%' then jsonb_build_object('text', left(p_text, 500)) else jsonb_build_object('content', left(p_text, 500)) end,
                          headers := '{"Content-Type":"application/json"}'::jsonb);
  exception when others then null;   -- a broken webhook (or pg_net missing) must never break the action that triggered it
  end;
end $$;
revoke all on function public._send_webhook(uuid, text) from public, anon, authenticated;
create or replace function public.webhook_on_update() returns trigger language plpgsql security definer set search_path = public as $$
begin perform public._send_webhook(new.project_id, (select name from public.projects where id = new.project_id) || ': new update. ' || left(coalesce(new.body, ''), 200)); return new; end $$;
create or replace function public.webhook_on_milestone() returns trigger language plpgsql security definer set search_path = public as $$
begin if new.done and not old.done then perform public._send_webhook(new.project_id, (select name from public.projects where id = new.project_id) || ': milestone done. ' || new.title); end if; return new; end $$;
create or replace function public.webhook_on_member() returns trigger language plpgsql security definer set search_path = public as $$
begin perform public._send_webhook(new.project_id, (select name from public.projects where id = new.project_id) || ': ' || coalesce((select name from public.profiles where id = new.user_id), 'someone') || ' joined the team.'); return new; end $$;
revoke all on function public.webhook_on_update(), public.webhook_on_milestone(), public.webhook_on_member() from public, anon, authenticated;
drop trigger if exists z_webhook on public.project_updates; create trigger z_webhook after insert on public.project_updates for each row execute function public.webhook_on_update();
drop trigger if exists z_webhook on public.milestones;      create trigger z_webhook after update of done on public.milestones for each row execute function public.webhook_on_milestone();
drop trigger if exists z_webhook on public.project_members; create trigger z_webhook after insert on public.project_members for each row execute function public.webhook_on_member();

-- ═════════ 11. Verified Builder passport visibility ═════════
alter table public.profiles add column if not exists passport_visible boolean not null default true;

-- ═════════ 12. Administrator tools: Copilot usage, unfinished accounts ═════════
create or replace function public.admin_copilot_usage(p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare d int := least(greatest(coalesce(p_days, 30), 1), 365);
begin
  if not public.is_admin() then raise exception 'Administrators only'; end if;
  return jsonb_build_object(
    'days', d,
    'calls', (select count(*) from public.copilot_usage where created_at > now() - make_interval(days => d)),
    'failed', (select count(*) from public.copilot_usage where not ok and created_at > now() - make_interval(days => d)),
    'people', (select count(distinct user_id) from public.copilot_usage where created_at > now() - make_interval(days => d)),
    'cost_usd', coalesce((select round(sum(cost_usd), 2) from public.copilot_usage where created_at > now() - make_interval(days => d)), 0),
    'month_cost_usd', coalesce((select round(sum(cost_usd), 2) from public.copilot_usage where created_at >= date_trunc('month', now())), 0),
    'by_kind', coalesce((select jsonb_agg(jsonb_build_object('kind', kind, 'calls', c, 'cost_usd', cost) order by c desc)
                           from (select kind, count(*) c, round(sum(cost_usd), 2) cost from public.copilot_usage where created_at > now() - make_interval(days => d) group by kind) x), '[]'::jsonb));
end $$;

create or replace function public.admin_unfinished_accounts(p_days int default 45) returns table (user_id uuid, created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Administrators only'; end if;
  return query
    select p.id, p.created_at from public.profiles p
     where p.onboarded_at is null and p.created_at < now() - make_interval(days => greatest(coalesce(p_days, 45), 30))
       and not exists (select 1 from public.admins a where a.user_id = p.id)
       and not exists (select 1 from public.projects x where x.owner_id = p.id)
       and not exists (select 1 from public.project_members m where m.user_id = p.id)
       and not exists (select 1 from public.applications a where a.applicant_id = p.id)
       and not exists (select 1 from public.direct_messages d where d.sender_id = p.id or d.recipient_id = p.id)
     order by p.created_at;
end $$;

-- Deleting is deliberate: an administrator presses it, and it only ever removes the accounts the preview lists (never started, no data).
create or replace function public.admin_delete_unfinished_accounts(p_days int default 45) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.is_admin() then raise exception 'Administrators only'; end if;
  with gone as (delete from auth.users where id in (select user_id from public.admin_unfinished_accounts(p_days)) returning 1)
  select count(*) into n from gone;
  return n;
end $$;

-- Who may call what: signed-in people only; the admin_* functions check is_admin() themselves.
do $$ declare f text; begin
  foreach f in array array[
    'admin_take_action(text, uuid, text, text, int, uuid)', 'admin_list_actions(int)', 'admin_list_appeals(text)', 'admin_decide_appeal(uuid, text, text)',
    'my_moderation()', 'appeal_moderation(uuid, text)', 'leave_project_with_handover(uuid, text)', 'continuity_check(uuid)',
    'give_peer_feedback(uuid, uuid, text, text)', 'my_peer_feedback()', 'skill_evidence(uuid)', 'my_week()',
    'set_project_webhook(uuid, text)', 'has_project_webhook(uuid)', 'admin_copilot_usage(int)', 'admin_unfinished_accounts(int)', 'admin_delete_unfinished_accounts(int)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- Passport visibility and the case study reach the public pages (the 058 functions, with those two changes only).
create or replace function public._public_team(p_project uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'role', m.role_title,
           'is_founder', m.user_id = p.owner_id,
           'name', case when pr.public_profile then pr.name end,
           'handle', case when pr.public_profile then pr.handle end,
           'badge', case when pr.public_profile and pr.passport_visible then exists (select 1 from public.badges b where b.project_id = p.id and b.user_id = m.user_id) end,
           'work', case when pr.public_profile then public._public_work(p.id, m.user_id) else '[]'::jsonb end
         ) order by (m.user_id = p.owner_id) desc, m.joined_at), '[]'::jsonb)
    from public.project_members m join public.projects p on p.id = m.project_id join public.profiles pr on pr.id = m.user_id
   where m.project_id = p_project
$$;
revoke all on function public._public_team(uuid) from public, anon, authenticated;
create or replace function public.public_builder_profile(p_handle text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'name', pr.name, 'handle', pr.handle, 'headline', coalesce(pr.headline, ''), 'skills', to_jsonb(coalesce(pr.skills[1:12], '{}')),
    'avatar_url', pr.avatar_url, 'hue', pr.hue,
    'verified', pr.passport_visible and exists (select 1 from public.badges b where b.user_id = pr.id),
    'projects', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', p.id, 'name', p.name, 'tagline', p.tagline, 'shipped_at', p.shipped_at, 'shipped_note', p.shipped_note,
               'built', p.shipped_built, 'tech', to_jsonb(coalesce(p.tech_stack[1:10], '{}')),
               'demo_url', case when p.demo_url ~* '^https://' then p.demo_url end,
               'role', m.role_title, 'is_founder', p.owner_id = pr.id,
               'badge', pr.passport_visible and exists (select 1 from public.badges b where b.project_id = p.id and b.user_id = pr.id),
               'showcase_public', p.public_showcase,
               'my_work', public._public_work(p.id, pr.id),
               'team', public._public_team(p.id)
             ) order by p.shipped_at desc)
        from public.project_members m join public.projects p on p.id = m.project_id
       where m.user_id = pr.id and p.shipped_at is not null and p.published_at is not null), '[]'::jsonb)
  )
  from public.profiles pr
  where pr.handle = lower(btrim(coalesce(p_handle, ''))) and pr.public_profile
$$;
create or replace function public.public_project_showcase(p_project uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', p.id, 'name', p.name, 'tagline', p.tagline, 'shipped_at', p.shipped_at, 'shipped_note', p.shipped_note, 'built', p.shipped_built,
    'tech', to_jsonb(coalesce(p.tech_stack[1:10], '{}')),
    'demo_url', case when p.demo_url ~* '^https://' then p.demo_url end,
    'github_url', case when p.github_url ~* '^https://' then p.github_url end,
    'demo_video_url', case when p.demo_video_url ~* '^https://' then p.demo_video_url end,
    'case_study', p.case_study,
    'team', public._public_team(p.id)
  )
  from public.projects p
  where p.id = p_project and p.public_showcase and p.shipped_at is not null and p.published_at is not null
$$;

-- Roll back (nothing else depends on these):
--   drop table public.moderation_appeals, public.account_restrictions, public.moderation_actions, public.health_alert_log, public.project_decisions,
--     public.project_docs, public.peer_feedback, public.builder_list_items, public.builder_lists, public.project_webhooks cascade;
--   alter table public.projects drop column case_study; alter table public.profiles drop column passport_visible;
--   select cron.unschedule('assembly-health-alerts');
