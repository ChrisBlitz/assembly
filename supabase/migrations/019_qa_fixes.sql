-- 019 · Fixes found by the QA pass. Additive and re-runnable; run after 018.

-- ═════════ 1. Server-side size limits ═════════
-- Before: only the app limited text lengths. A hand-made API call could store a multi-megabyte bio or a 5,000-skill list, and because
-- the app downloads every profile at once, that single row slowed the app for everyone. (It also made accepting that person fail,
-- because the "X joined as …" chat message is capped at 1,000 characters.) Limits are generous multiples of what the app allows.
-- NOT VALID = existing rows are left alone; every new or edited row is checked.
do $$
declare c record;
begin
  for c in select * from (values
    ('profiles',      'profiles_handle_len',     'char_length(handle) <= 80'),
    ('profiles',      'profiles_name_len',       'char_length(name) <= 100'),
    ('profiles',      'profiles_headline_len',   'char_length(headline) <= 160'),
    ('profiles',      'profiles_bio_len',        'char_length(bio) <= 1000'),
    ('profiles',      'profiles_links_len',      'char_length(coalesce(github, '''')) <= 150 and char_length(coalesce(avatar_url, '''')) <= 600'),
    ('profiles',      'profiles_place_len',      'char_length(coalesce(university, '''')) <= 160 and char_length(coalesce(degree, '''')) <= 160 and char_length(coalesce(country, '''')) <= 80 and char_length(coalesce(timezone, '''')) <= 80 and char_length(communication) <= 40'),
    ('profiles',      'profiles_lists_size',     'cardinality(skills) <= 40 and cardinality(interests) <= 30 and cardinality(languages) <= 20 and octet_length(array_to_string(skills, '','')) <= 2000 and octet_length(array_to_string(interests, '','')) <= 1000 and octet_length(array_to_string(languages, '','')) <= 500'),
    ('projects',      'projects_tagline_len',    'char_length(tagline) <= 200'),
    ('projects',      'projects_description_len','char_length(description) <= 4000'),
    ('projects',      'projects_links_len',      'char_length(coalesce(github_url, '''')) <= 500 and char_length(coalesce(demo_url, '''')) <= 500 and char_length(coalesce(cover_url, '''')) <= 600 and char_length(coalesce(shipped_note, '''')) <= 400 and char_length(coalesce(country, '''')) <= 80'),
    ('projects',      'projects_lists_size',     'cardinality(tech_stack) <= 40 and cardinality(languages) <= 20 and octet_length(array_to_string(tech_stack, '','')) <= 1500'),
    ('project_roles', 'project_roles_text_len',  'char_length(title) <= 80 and char_length(description) <= 1000'),
    ('project_roles', 'project_roles_skills_size','cardinality(skills) <= 20 and octet_length(array_to_string(skills, '','')) <= 800'),
    ('milestones',    'milestones_text_len',     'char_length(title) <= 120 and char_length(target) <= 40'),
    ('past_projects', 'past_projects_text_len',  'char_length(name) <= 120 and char_length(coalesce(role, '''')) <= 80 and char_length(coalesce(year, '''')) <= 10 and char_length(coalesce(summary, '''')) <= 1000'),
    ('past_projects', 'past_projects_tech_size', 'cardinality(tech) <= 30 and octet_length(array_to_string(tech, '','')) <= 900'),
    ('project_updates','project_updates_title_len','char_length(coalesce(title, '''')) <= 120')
  ) as t(tbl, name, expr)
  loop
    if not exists (select 1 from pg_constraint where conname = c.name) then
      begin
        execute format('alter table public.%I add constraint %I check (%s) not valid', c.tbl, c.name, c.expr);
      exception when others then raise notice 'Skipped % (%): %', c.name, c.tbl, sqlerrm;
      end;
    end if;
  end loop;
end $$;

-- Sign-up must keep working for people with very long names or email addresses: shorten instead of failing.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare base text; h text; nm text; hu int;
begin
  base := left(lower(regexp_replace(coalesce(new.raw_user_meta_data ->> 'handle', split_part(new.email, '@', 1), 'user'), '[^a-zA-Z0-9_]', '', 'g')), 40);
  if base = '' then base := 'user'; end if;
  h := base;
  while exists (select 1 from public.profiles where handle = h) loop h := base || floor(random() * 10000)::int; end loop;
  nm := left(coalesce(nullif(btrim(new.raw_user_meta_data ->> 'name'), ''), initcap(base)), 100);
  hu := case when (new.raw_user_meta_data ->> 'hue') ~ '^[0-9]{1,3}$' and (new.raw_user_meta_data ->> 'hue')::int <= 360
             then (new.raw_user_meta_data ->> 'hue')::int else floor(random() * 360)::int end;
  insert into public.profiles (id, handle, name, hue) values (new.id, h, nm, hu);
  return new;
end $$;

-- ═════════ 2. A message of only line breaks counts as empty ═════════
-- btrim() only strips spaces, so "\n\n" used to pass the "not empty" check in team chat and direct messages.
do $$
declare t text; c text;
begin
  foreach t in array array['messages', 'direct_messages'] loop
    for c in select conname from pg_constraint where conrelid = ('public.' || t)::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%btrim(body)%' loop
      execute format('alter table public.%I drop constraint %I', t, c);
    end loop;
    if not exists (select 1 from pg_constraint where conrelid = ('public.' || t)::regclass and conname = t || '_body_not_blank') then
      execute format('alter table public.%I add constraint %I check (char_length(btrim(body, E'' \t\r\n'')) between 1 and 1000)', t, t || '_body_not_blank');
    end if;
  end loop;
end $$;

-- ═════════ 3. Removing someone who isn't on the team must not notify them ═════════
-- Before: an owner could call remove_member() with any user id and push a "you were removed" notification to a stranger.
create or replace function public.remove_member(p_project uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.owns_project(p_project) then raise exception 'Only the owner can remove people'; end if;
  if p_user = auth.uid() then raise exception 'You can’t remove yourself'; end if;
  if not exists (select 1 from public.project_members where project_id = p_project and user_id = p_user) then
    raise exception 'They aren’t on this team'; end if;
  perform public._drop_member(p_project, p_user, 'removed');
  insert into public.notifications (user_id, type, actor_id, project_id) values (p_user, 'member_removed', auth.uid(), p_project);
end $$;

-- ═════════ 4. Someone who left (or was removed) can apply again ═════════
-- Before: their old "accepted" application stayed behind and the one-application-per-role rule blocked a new one for ever.
-- Their application is now closed as "expired", which the app already clears before a fresh application.
create or replace function public._drop_member(p_project uuid, p_user uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from public.project_members where project_id = p_project and user_id = p_user;
  update public.contributions set left_at = now(), ended_reason = p_reason where project_id = p_project and user_id = p_user;
  -- Reopen the role they were filling so the project can recruit a replacement.
  update public.project_roles set filled = false
   where id in (select role_id from public.applications where project_id = p_project and applicant_id = p_user and status = 'accepted');
  update public.applications set status = 'expired' where project_id = p_project and applicant_id = p_user and status = 'accepted';
end $$;

-- ═════════ 5. Project progress and the pulse ignore throwaway tasks ═════════
-- Before: create a task and tick it a second later, and the project showed fresh progress ("Actively being built").
-- Now a finished task only counts as project progress if it took at least an hour — the same rule personal credit uses.
create or replace function public.progress_from_task() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'done' and (tg_op = 'INSERT' or old.status <> 'done')
     and new.completed_at is not null and new.completed_at - new.created_at >= interval '1 hour' then
    perform public.mark_progress(new.project_id);
  end if;
  return new;
end $$;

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
    or exists (select 1 from public.tasks t where t.project_id = p_project and t.assignee_id = m.user_id and t.status = 'done' and t.completed_at > now() - interval '14 days' and t.completed_at - t.created_at >= interval '1 hour')))
$$;
revoke all on function public.project_pulse(uuid) from public, anon;
grant execute on function public.project_pulse(uuid) to authenticated;

notify pgrst, 'reload schema';
