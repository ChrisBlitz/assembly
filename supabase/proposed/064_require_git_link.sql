-- Proposed migration 064: a task cannot be submitted for review without a link to the work on a git host.
-- Replaces submit_task from 063 (same arguments, same behaviour) with one change: the link is now required and must be a
-- GitHub / GitLab / Bitbucket page (https://host/owner/repo...). It also takes an optional screenshot link (p_screenshot). Safe to run twice. Needs 063 first.
-- Roll back: run the submit_task definition from 063_sprint_board.sql again.

drop function if exists public.submit_task(uuid, text, text, text);
create or replace function public.submit_task(p_task uuid, p_summary text, p_link text default null, p_notes text default null, p_screenshot text default null) returns void
language plpgsql security definer set search_path = public as $$
declare t public.tasks; p public.projects; sm text := btrim(coalesce(p_summary, ''), E' \t\r\n'); lk text := nullif(btrim(coalesce(p_link, '')), ''); sc text := nullif(btrim(coalesce(p_screenshot, '')), ''); nt text := nullif(btrim(coalesce(p_notes, ''), E' \t\r\n'), '');
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into t from public.tasks where id = p_task for update;
  if not found then raise exception 'Task not found'; end if;
  select * into p from public.projects where id = t.project_id;
  if t.assignee_id is distinct from auth.uid() then raise exception 'Only the person this task is assigned to can submit it'; end if;
  if not public.is_project_member(t.project_id) then raise exception 'Task not found'; end if;
  if p.sprint_started_at is null or t.sprint_no is distinct from p.sprint_number or p.sprint_completed_at is not null then raise exception 'This task is not part of the active sprint'; end if;
  if t.status <> 'doing' then raise exception 'Start the task first: only a task in progress can be submitted'; end if;
  if char_length(sm) < 20 then raise exception 'Tell your founder what you completed, in a sentence or two'; end if;
  if char_length(sm) > 600 or char_length(coalesce(nt, '')) > 600 then raise exception 'Keep each answer to 600 characters'; end if;
  -- The link is the proof: a page on a git host (GitHub, GitLab or Bitbucket) showing the work, such as a pull request, a commit or the repository.
  if lk is null then raise exception 'Add the link to your work on GitHub (a pull request, commit or repository) so it can be checked'; end if;
  if char_length(lk) > 300 or lk !~* '^https://(www\.)?(github\.com|gitlab\.com|bitbucket\.org)/[^ /]+/[^ ]+$' then raise exception 'The link must be a GitHub, GitLab or Bitbucket page, for example a pull request or a commit'; end if;
  -- An optional screenshot of the finished work: a link to an image or a page that shows it (any https link).
  if sc is not null and (sc !~* '^https://[^ ]+$' or char_length(sc) > 300) then raise exception 'The screenshot link must start with https://'; end if;
  update public.tasks set status = 'review', submitted_summary = sm, submitted_at = now() where id = p_task;
  insert into public.task_events (task_id, project_id, sprint_no, actor_id, kind, body, meta) values (p_task, t.project_id, t.sprint_no, auth.uid(), 'submitted', sm, jsonb_strip_nulls(jsonb_build_object('link', lk, 'notes', nt, 'screenshot', sc)));
  if p.owner_id <> auth.uid() then
    insert into public.notifications (user_id, type, actor_id, project_id, detail) values (p.owner_id, 'task_in_review', auth.uid(), t.project_id, left(t.title || E'\n' || sm, 300));
  end if;
  update public.projects set last_activity_at = now() where id = t.project_id;
end $$;

revoke all on function public.submit_task(uuid, text, text, text, text) from public, anon;
grant execute on function public.submit_task(uuid, text, text, text, text) to authenticated;
