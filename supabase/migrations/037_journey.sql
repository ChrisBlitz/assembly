-- 037: Discover → join → build → ship, made clearer.
--   1. Contribution review is simpler: teammates Acknowledge, or Ask to clarify. Disputes are retired (open ones become questions).
--   2. The badge means verified work: on the team when it ships, with at least one completed contribution that has proof and that a
--      teammate acknowledged. The 7-day, 2-check-in and missed-streak requirements are gone.
--   3. Every project keeps a timeline of what actually happened (created, recruiting opened/closed, joined, sprints, milestones,
--      updates, shipped). Written only by the database; anyone signed in can read it.
--   4. Team discussion: a project discussion feed, comments on tasks and replies to updates, all for team members only, with
--      @mentions and notifications when someone responds.
--   5. Applications say what you can contribute and how many hours you can give (any amount; the founder sees how it compares).
--   6. Shipped projects carry what the team actually built, and a public showcase lists each member's verified accomplishments.
-- Run 036 first, on its own. Safe to re-run.

do $$ begin
  if not exists (select 1 from pg_enum e join pg_type t on t.oid = e.enumtypid where t.typname = 'notification_type' and e.enumlabel = 'update_reply') then
    raise exception 'Run 036_enum_values_9.sql first, on its own, then run this file.'; end if;
end $$;

-- ═════════ 1. Review: Acknowledge, or Ask to clarify ═════════
alter table public.contribution_events drop constraint if exists contribution_events_action_check;
do $$ begin
  alter table public.contribution_events add constraint contribution_events_action_check
    check (action in ('submitted', 'edited', 'acknowledged', 'disputed', 'clarified', 'resolved_acknowledged', 'resolved_upheld', 'clarification_requested'));
exception when duplicate_object then null; end $$;

-- An open dispute becomes an open question: the contribution waits for review again, with the question kept.
update public.pulse_checkins set review_status = 'pending' where review_status = 'disputed' and resolution is null;

-- A reviewer asks a question instead of acknowledging. The contribution stays pending (so it doesn't count yet) until answered and acknowledged.
create or replace function public.request_clarification(p_checkin uuid, p_question text) returns void
language plpgsql security definer set search_path = public as $$
declare c public.pulse_checkins; q text := btrim(coalesce(p_question, ''), E' \t\r\n');
begin
  c := public._reviewable(p_checkin);
  if c.review_status is distinct from 'pending' then raise exception 'This contribution has already been acknowledged'; end if;
  if q = '' then raise exception 'Say what you’d like clarified'; end if;
  if char_length(q) > 500 then raise exception 'Keep the question to 500 characters'; end if;
  update public.pulse_checkins set dispute_reason = q, reviewed_by = auth.uid(), reviewed_at = now(), clarification = null, clarification_url = null, clarified_at = null
   where id = p_checkin;
  perform public._contrib_event(p_checkin, auth.uid(), 'clarification_requested', q, null);
  insert into public.notifications (user_id, type, actor_id, project_id, detail) values (c.user_id, 'contribution_disputed', auth.uid(), c.project_id, left(q, 120));
end $$;

-- The contributor answers the open question (with optional extra evidence). They can still do this after leaving the project.
create or replace function public.clarify_contribution(p_checkin uuid, p_note text, p_url text default null) returns void
language plpgsql security definer set search_path = public as $$
declare c public.pulse_checkins; p public.projects; n text := btrim(coalesce(p_note, ''), E' \t\r\n'); u text := nullif(btrim(coalesce(p_url, '')), '');
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into c from public.pulse_checkins where id = p_checkin;
  if not found or c.user_id <> auth.uid() or c.status <> 'completed' then raise exception 'Contribution not found'; end if;
  if c.review_status is distinct from 'pending' or c.dispute_reason is null then raise exception 'Nobody has asked about this contribution'; end if;
  if c.clarified_at is not null then raise exception 'You have already answered this question'; end if;
  if n = '' then raise exception 'Explain, or add the missing evidence'; end if;
  if char_length(n) > 500 then raise exception 'Keep the clarification to 500 characters'; end if;
  if u is not null and (u !~* '^https://' or char_length(u) > 300) then raise exception 'Links must start with https://'; end if;
  update public.pulse_checkins set clarification = n, clarification_url = coalesce(u, clarification_url), clarified_at = now() where id = p_checkin;
  perform public._contrib_event(p_checkin, auth.uid(), 'clarified', n, u);
  select * into p from public.projects where id = c.project_id;
  insert into public.notifications (user_id, type, actor_id, project_id, detail)
  select distinct t, 'contribution_clarified'::notification_type, auth.uid(), c.project_id, left(n, 120)
    from unnest(array[c.reviewed_by, p.owner_id]) as t where t is not null and t <> auth.uid();
end $$;

-- Retired. Kept so an older app version gets a clear message instead of a missing-function error.
create or replace function public.dispute_contribution(p_checkin uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
begin raise exception 'Disputes are no longer used. Ask the contributor to clarify instead.'; end $$;
create or replace function public.resolve_dispute(p_checkin uuid, p_outcome text, p_note text) returns void
language plpgsql security definer set search_path = public as $$
begin raise exception 'Disputes are no longer used. Acknowledge the contribution once it’s clear.'; end $$;

-- ═════════ 2. The badge means verified work ═════════
create or replace function public._badge_eligible(p_project uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.project_members m where m.project_id = p_project and m.user_id = p_user)
     and exists (select 1 from public.contributions c where c.project_id = p_project and c.user_id = p_user and c.left_at is null)
     and exists (select 1 from public.pulse_checkins k where k.project_id = p_project and k.user_id = p_user and k.status = 'completed'
                    and k.review_status = 'acknowledged' and k.proof_url is not null and btrim(k.summary, E' \t\r\n') <> '')
$$;
revoke all on function public._badge_eligible(uuid, uuid) from public, anon, authenticated;

-- ═════════ 6a. What the team built (set when shipping, editable by the founder afterwards) ═════════
alter table public.projects add column if not exists shipped_built text;
do $$ begin
  alter table public.projects add constraint projects_shipped_built_len check (shipped_built is null or char_length(shipped_built) <= 1500);
exception when duplicate_object then null; end $$;

create or replace function public.guard_shipped_built() returns trigger language plpgsql as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then new.shipped_built := null;
    elsif new.shipped_built is distinct from old.shipped_built then raise exception 'Edit the showcase from the Ship screen'; end if;
  end if;
  return new;
end $$;
drop trigger if exists a_guard_shipped_built on public.projects;
create trigger a_guard_shipped_built before insert or update on public.projects for each row execute function public.guard_shipped_built();

drop function if exists public.ship_project(uuid, text);
create or replace function public.ship_project(p_project uuid, p_note text, p_built text default null) returns void
language plpgsql security definer set search_path = public as $$
declare proj public.projects; m record; rc int; b text := nullif(btrim(coalesce(p_built, ''), E' \t\r\n'), '');
begin
  select * into proj from public.projects where id = p_project;
  if not found or proj.owner_id is distinct from auth.uid() then raise exception 'Only the owner can ship a project'; end if;
  if proj.shipped_at is not null then raise exception 'This project has already shipped'; end if;
  if coalesce(btrim(proj.demo_url), '') = '' and coalesce(btrim(proj.github_url), '') = '' then
    raise exception 'Add a live link or a code repository link first — shipped projects need something people can open';
  end if;
  if b is not null and char_length(b) > 1500 then raise exception 'Keep “what we built” to 1,500 characters'; end if;

  update public.projects
     set shipped_at = now(), shipped_note = left(coalesce(p_note, ''), 280), shipped_built = b, stage = 'live', last_activity_at = now()
   where id = p_project;
  update public.contributions set shipped = true where project_id = p_project and left_at is null;
  insert into public.project_updates (project_id, author_id, body, kind)
  values (p_project, auth.uid(), 'We shipped! ' || left(coalesce(p_note, ''), 280), 'shipped');

  for m in select user_id from public.project_members where project_id = p_project loop
    if public._badge_eligible(p_project, m.user_id) then
      insert into public.badges (user_id, project_id, project_name, kind) values (m.user_id, p_project, left(proj.name, 80), 'builder_30') on conflict do nothing;
      get diagnostics rc = row_count;
      if rc > 0 then insert into public.notifications (user_id, type, actor_id, project_id, detail) values (m.user_id, 'badge_earned', auth.uid(), p_project, 'Verified Builder'); end if;
    elsif m.user_id <> proj.owner_id then
      insert into public.notifications (user_id, type, actor_id, project_id) values (m.user_id, 'project_shipped', auth.uid(), p_project);
    end if;
  end loop;
end $$;
revoke all on function public.ship_project(uuid, text, text) from public, anon;
grant execute on function public.ship_project(uuid, text, text) to authenticated;

create or replace function public.update_showcase(p_project uuid, p_note text, p_built text) returns void
language plpgsql security definer set search_path = public as $$
declare proj public.projects; b text := nullif(btrim(coalesce(p_built, ''), E' \t\r\n'), '');
begin
  select * into proj from public.projects where id = p_project;
  if not found or proj.owner_id is distinct from auth.uid() then raise exception 'Only the owner can edit the showcase'; end if;
  if proj.shipped_at is null then raise exception 'Ship the project first'; end if;
  if b is not null and char_length(b) > 1500 then raise exception 'Keep “what we built” to 1,500 characters'; end if;
  update public.projects set shipped_note = left(coalesce(p_note, proj.shipped_note, ''), 280), shipped_built = b where id = p_project;
end $$;
revoke all on function public.update_showcase(uuid, text, text) from public, anon;
grant execute on function public.update_showcase(uuid, text, text) to authenticated;

-- ═════════ 6b. The public showcase: who was on the team and what each person verifiably did ═════════
-- Only for shipped projects. Shows acknowledged contributions only (never pending, questioned or private check-in details).
create or replace function public.project_showcase(p_project uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when p.shipped_at is null then null else jsonb_build_object(
    'members', coalesce((
      select jsonb_agg(jsonb_build_object(
        'user_id', m.user_id,
        'role', m.role_title,
        'is_owner', m.user_id = p.owner_id,
        'badge', exists (select 1 from public.badges b where b.project_id = p.id and b.user_id = m.user_id),
        'milestones', coalesce((select jsonb_agg(ms.title order by ms.position) from public.milestones ms where ms.project_id = p.id and ms.assignee_id = m.user_id and ms.done), '[]'::jsonb),
        'tasks_done', (select count(*)::int from public.tasks t where t.project_id = p.id and t.assignee_id = m.user_id and t.status = 'done'),
        'accomplishments', coalesce((
          select jsonb_agg(jsonb_build_object('summary', k.summary, 'my_part', k.my_part, 'url', k.proof_url, 'evidence', k.evidence_type, 'at', k.created_at) order by k.created_at)
            from public.pulse_checkins k
           where k.project_id = p.id and k.user_id = m.user_id and k.status = 'completed' and k.review_status = 'acknowledged'), '[]'::jsonb)
      ) order by (m.user_id = p.owner_id) desc, m.joined_at)
        from public.project_members m where m.project_id = p.id), '[]'::jsonb)
  ) end
  from public.projects p where p.id = p_project
$$;
revoke all on function public.project_showcase(uuid) from public, anon;
grant execute on function public.project_showcase(uuid) to authenticated;

-- ═════════ 3. Project timeline ═════════
create table if not exists public.project_events (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects (id) on delete cascade,
  kind        text not null check (kind in ('created', 'recruiting_opened', 'recruiting_closed', 'member_joined', 'sprint_started', 'sprint_completed', 'milestone_done', 'update_posted', 'shipped')),
  actor_id    uuid references public.profiles (id) on delete set null,
  detail      text check (detail is null or char_length(detail) <= 200),
  created_at  timestamptz not null default now()
);
create index if not exists project_events_project_idx on public.project_events (project_id, created_at desc);
alter table public.project_events enable row level security;
drop policy if exists "events readable" on public.project_events;
create policy "events readable" on public.project_events for select to authenticated using (true);
revoke insert, update, delete on public.project_events from anon, authenticated;

create or replace function public._project_event(p_project uuid, p_kind text, p_actor uuid, p_detail text, p_at timestamptz default now()) returns void
language sql security definer set search_path = public as $$
  insert into public.project_events (project_id, kind, actor_id, detail, created_at) values (p_project, p_kind, p_actor, left(p_detail, 200), coalesce(p_at, now()));
$$;
revoke all on function public._project_event(uuid, text, uuid, text, timestamptz) from public, anon, authenticated;

create or replace function public.timeline_projects() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform public._project_event(new.id, 'created', new.owner_id, null, new.created_at);
    return new;
  end if;
  if new.recruiting is distinct from old.recruiting then
    perform public._project_event(new.id, case when new.recruiting then 'recruiting_opened' else 'recruiting_closed' end, auth.uid(), null);
  end if;
  if new.sprint_started_at is not null and (old.sprint_started_at is null or new.sprint_number is distinct from old.sprint_number) then
    perform public._project_event(new.id, 'sprint_started', auth.uid(), 'Sprint ' || coalesce(new.sprint_number, 1));
  end if;
  if new.shipped_at is not null and old.shipped_at is null then
    perform public._project_event(new.id, 'shipped', auth.uid(), nullif(new.shipped_note, ''));
  end if;
  return new;
end $$;
drop trigger if exists z_timeline_projects on public.projects;
create trigger z_timeline_projects after insert or update on public.projects for each row execute function public.timeline_projects();

create or replace function public.timeline_members() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.projects p where p.id = new.project_id and p.owner_id = new.user_id) then
    perform public._project_event(new.project_id, 'member_joined', new.user_id, nullif(new.role_title, ''), new.joined_at);
  end if;
  return new;
end $$;
drop trigger if exists z_timeline_members on public.project_members;
create trigger z_timeline_members after insert on public.project_members for each row execute function public.timeline_members();

create or replace function public.timeline_milestones() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.done and not coalesce(old.done, false) then perform public._project_event(new.project_id, 'milestone_done', auth.uid(), new.title); end if;
  return new;
end $$;
drop trigger if exists z_timeline_milestones on public.milestones;
create trigger z_timeline_milestones after update of done on public.milestones for each row execute function public.timeline_milestones();

create or replace function public.timeline_updates() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce(new.kind::text, '') <> 'shipped' then
    perform public._project_event(new.project_id, 'update_posted', new.author_id, coalesce(nullif(btrim(new.title), ''), left(new.body, 120)), new.created_at);
  end if;
  return new;
end $$;
drop trigger if exists z_timeline_updates on public.project_updates;
create trigger z_timeline_updates after insert on public.project_updates for each row execute function public.timeline_updates();

create or replace function public.timeline_reviews() returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public._project_event(new.project_id, 'sprint_completed', new.created_by, 'Sprint ' || new.number || ': ' || left(new.review, 160), new.ended_at);
  return new;
end $$;
drop trigger if exists z_timeline_reviews on public.sprint_reviews;
create trigger z_timeline_reviews after insert on public.sprint_reviews for each row execute function public.timeline_reviews();

-- Backfill what already happened, once (only when the timeline is empty).
do $$ begin
  if not exists (select 1 from public.project_events) then
    insert into public.project_events (project_id, kind, actor_id, detail, created_at)
      select id, 'created', owner_id, null, created_at from public.projects
      union all select m.project_id, 'member_joined', m.user_id, nullif(m.role_title, ''), m.joined_at
                  from public.project_members m join public.projects p on p.id = m.project_id where m.user_id is distinct from p.owner_id
      union all select id, 'sprint_started', owner_id, 'Sprint 1', coalesce(roadmap_started_at, sprint_started_at) from public.projects where sprint_started_at is not null
      union all select project_id, 'sprint_completed', created_by, 'Sprint ' || number || ': ' || left(review, 160), ended_at from public.sprint_reviews
      union all select project_id, 'update_posted', author_id, left(coalesce(nullif(btrim(title), ''), body), 120), created_at from public.project_updates where coalesce(kind::text, '') <> 'shipped'
      union all select id, 'shipped', owner_id, nullif(shipped_note, ''), shipped_at from public.projects where shipped_at is not null;
  end if;
end $$;

-- ═════════ 4. Team discussion ═════════
-- Mentions: "@handle" notifies that person, only if they are on the team, never the author, once per message.
create or replace function public._notify_mentions(p_project uuid, p_actor uuid, p_body text, p_skip uuid[] default '{}') returns uuid[]
language plpgsql security definer set search_path = public as $$
declare ids uuid[];
begin
  select coalesce(array_agg(distinct pr.id), '{}') into ids
    from public.profiles pr
    join public.project_members m on m.user_id = pr.id and m.project_id = p_project
   where pr.id <> p_actor and not (pr.id = any (p_skip))
     and p_body ~* ('(^|[^a-z0-9_.])@' || regexp_replace(pr.handle, '([.^$*+?()\[\]{}|\\-])', '\\\1', 'g') || '($|[^a-z0-9_])');
  insert into public.notifications (user_id, type, actor_id, project_id, detail)
  select u, 'mention', p_actor, p_project, left(p_body, 120) from unnest(ids) u;
  return ids;
end $$;
revoke all on function public._notify_mentions(uuid, uuid, text, uuid[]) from public, anon, authenticated;

-- The project discussion feed uses the existing team chat table (members only, from migration 010).
create or replace function public.discussion_notify() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.kind = 'user' and new.sender_id is not null then perform public._notify_mentions(new.project_id, new.sender_id, new.body); end if;
  return new;
end $$;
drop trigger if exists z_discussion_notify on public.messages;
create trigger z_discussion_notify after insert on public.messages for each row execute function public.discussion_notify();

create table if not exists public.task_comments (
  id          uuid primary key default gen_random_uuid(),
  task_id     uuid not null references public.tasks (id) on delete cascade,
  project_id  uuid not null references public.projects (id) on delete cascade,
  author_id   uuid references public.profiles (id) on delete set null default auth.uid(),
  body        text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at  timestamptz not null default now()
);
create index if not exists task_comments_task_idx on public.task_comments (task_id, created_at);
alter table public.task_comments enable row level security;
drop policy if exists "task comments members read" on public.task_comments;
create policy "task comments members read" on public.task_comments for select to authenticated using (public.is_project_member(project_id));
drop policy if exists "task comments members write" on public.task_comments;
create policy "task comments members write" on public.task_comments for insert to authenticated
  with check (author_id = auth.uid() and public.is_project_member(project_id) and exists (select 1 from public.tasks t where t.id = task_id and t.project_id = task_comments.project_id));
drop policy if exists "task comments delete own or owner" on public.task_comments;
create policy "task comments delete own or owner" on public.task_comments for delete to authenticated using (author_id = auth.uid() or public.owns_project(project_id));

create or replace function public.task_comment_notify() returns trigger language plpgsql security definer set search_path = public as $$
declare t public.tasks; mentioned uuid[];
begin
  select * into t from public.tasks where id = new.task_id;
  mentioned := public._notify_mentions(new.project_id, new.author_id, new.body);
  insert into public.notifications (user_id, type, actor_id, project_id, detail)
  select distinct u, 'task_comment'::notification_type, new.author_id, new.project_id, left(t.title, 120)
    from unnest(array[t.assignee_id, t.created_by]) u
   where u is not null and u <> new.author_id and not (u = any (mentioned)) and public.is_project_member_of(new.project_id, u);
  return new;
end $$;
drop trigger if exists z_task_comment_notify on public.task_comments;
create trigger z_task_comment_notify after insert on public.task_comments for each row execute function public.task_comment_notify();

create table if not exists public.update_replies (
  id          uuid primary key default gen_random_uuid(),
  update_id   uuid not null references public.project_updates (id) on delete cascade,
  project_id  uuid not null references public.projects (id) on delete cascade,
  author_id   uuid references public.profiles (id) on delete set null default auth.uid(),
  body        text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at  timestamptz not null default now()
);
create index if not exists update_replies_update_idx on public.update_replies (update_id, created_at);
alter table public.update_replies enable row level security;
drop policy if exists "update replies members read" on public.update_replies;
create policy "update replies members read" on public.update_replies for select to authenticated using (public.is_project_member(project_id));
drop policy if exists "update replies members write" on public.update_replies;
create policy "update replies members write" on public.update_replies for insert to authenticated
  with check (author_id = auth.uid() and public.is_project_member(project_id) and exists (select 1 from public.project_updates u where u.id = update_id and u.project_id = update_replies.project_id));
drop policy if exists "update replies delete own or owner" on public.update_replies;
create policy "update replies delete own or owner" on public.update_replies for delete to authenticated using (author_id = auth.uid() or public.owns_project(project_id));

create or replace function public.update_reply_notify() returns trigger language plpgsql security definer set search_path = public as $$
declare a uuid; mentioned uuid[];
begin
  select author_id into a from public.project_updates where id = new.update_id;
  mentioned := public._notify_mentions(new.project_id, new.author_id, new.body);
  if a is not null and a <> new.author_id and not (a = any (mentioned)) and public.is_project_member_of(new.project_id, a) then
    insert into public.notifications (user_id, type, actor_id, project_id, update_id, detail) values (a, 'update_reply', new.author_id, new.project_id, new.update_id, left(new.body, 120));
  end if;
  return new;
end $$;
drop trigger if exists z_update_reply_notify on public.update_replies;
create trigger z_update_reply_notify after insert on public.update_replies for each row execute function public.update_reply_notify();

-- "Is this person on the team" for someone other than the caller (is_project_member checks the caller).
create or replace function public.is_project_member_of(p_project uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.project_members m where m.project_id = p_project and m.user_id = p_user)
$$;
revoke all on function public.is_project_member_of(uuid, uuid) from public, anon, authenticated;

-- ═════════ 5. Applications: what you can contribute, and the hours you can give ═════════
alter table public.applications add column if not exists contribution text not null default '';
do $$ begin
  alter table public.applications add constraint applications_contribution_len check (char_length(contribution) <= 400);
exception when duplicate_object then null; end $$;

create or replace function public.guard_application() returns trigger language plpgsql as $$
declare r public.project_roles; words int;
begin
  select * into r from public.project_roles x where x.id = new.role_id and x.project_id = new.project_id and not x.filled;
  if not found then raise exception 'That role isn’t open on this project'; end if;
  if exists (select 1 from public.project_members m where m.project_id = new.project_id and m.user_id = new.applicant_id) then
    raise exception 'You’re already on this team';
  end if;
  if exists (select 1 from public.projects p where p.id = new.project_id and public.is_blocked_between(p.owner_id, new.applicant_id)) then
    raise exception 'This project isn’t accepting your application';
  end if;
  if current_user in ('authenticated', 'anon') then
    words := coalesce(array_length(regexp_split_to_array(btrim(new.week1_proposal, E' \t\r\n'), '\s+'), 1), 0);
    if btrim(new.week1_proposal, E' \t\r\n') = '' then words := 0; end if;
    if words < 1 then raise exception 'Say what you’d like to get done in your first week'; end if;
    if words > 100 then raise exception 'Keep the first-week plan to 100 words'; end if;
    -- Any honest number of hours is fine; the founder sees how it compares with what the role needs.
    if new.stake_agreed_hours is null or new.stake_agreed_hours not between 1 and 80 then raise exception 'Say how many hours a week you can give (1–80)'; end if;
  end if;
  return new;
end $$;

-- ═════════ 7. Push wording for the new and changed notifications ═════════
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
      when 'contribution_disputed' then 'A question about your work'
      when 'contribution_clarified' then 'A clarification was added'
      when 'contribution_resolved' then 'Your contribution was reviewed'
      when 'task_in_review' then 'A task is ready for review'
      when 'task_assigned' then 'New task for you'
      when 'mention' then actor || ' mentioned you'
      when 'task_comment' then 'New comment on a task'
      when 'update_reply' then actor || ' replied'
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

do $$ declare f text; begin
  foreach f in array array['request_clarification(uuid, text)', 'clarify_contribution(uuid, text, text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

notify pgrst, 'reload schema';
