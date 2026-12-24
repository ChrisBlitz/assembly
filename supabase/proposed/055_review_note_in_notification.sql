-- 055: when someone sends a task for review, the founder's notification carries what they did.
--
-- Before: set_task_status(task, status) told the founder only "<name> finished a task: ready for review" and the task title.
-- Now: set_task_status(task, status, note) takes an optional third argument. When a task goes to In Review with a note, the
-- founder's notification detail is "<task title>" + a line break + "<the note>" (the page shows both). Everything else in the function
-- is exactly as in migration 035: who may move a task, the "assignee cannot mark Done" rule, the shipped check, blocked tasks, activity time.
-- Calling it with two arguments (the old way) still works and behaves as before.
--
-- Apply this BEFORE deploying the site version that sends the note (the site also copes if it is not applied yet; it just leaves the note out).
-- Roll back: drop function public.set_task_status(uuid, text, text); then re-run the set_task_status definition from migration 035
-- and its grant (revoke all ... from public, anon; grant execute ... to authenticated).

drop function if exists public.set_task_status(uuid, text);

create or replace function public.set_task_status(p_task uuid, p_status text, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare t public.tasks; p public.projects; is_owner boolean; note text := nullif(btrim(coalesce(p_note, ''), E' \t\r\n'), '');
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into t from public.tasks where id = p_task;
  if not found or not public.is_project_member(t.project_id) then raise exception 'Task not found'; end if;
  select * into p from public.projects where id = t.project_id;
  if p.shipped_at is not null then raise exception 'This project has shipped'; end if;
  if p_status not in ('todo', 'doing', 'review', 'done') then raise exception 'Choose To Do, In Progress, In Review or Done'; end if;
  if p_status = t.status then return; end if;
  is_owner := p.owner_id = auth.uid();
  if not is_owner then
    if t.assignee_id = auth.uid() then
      if p_status = 'done' then raise exception 'Move it to In Review: the founder or a teammate marks it done'; end if;
    elsif t.status = 'review' and p_status in ('done', 'doing') and public._can_review(t.project_id, auth.uid()) then
      null;   -- an established teammate approves it, or sends it back
    else
      raise exception 'Only the person it’s assigned to, or the founder, can move this task';
    end if;
  end if;
  update public.tasks set status = p_status, blocked = case when p_status = 'done' then false else blocked end,
                          blocked_reason = case when p_status = 'done' then '' else blocked_reason end where id = p_task;
  if p_status = 'review' and p.owner_id <> auth.uid() then
    insert into public.notifications (user_id, type, actor_id, project_id, detail)
    values (p.owner_id, 'task_in_review', auth.uid(), t.project_id,
            case when note is null then left(t.title, 120) else left(t.title, 80) || E'\n' || left(note, 300) end);
  end if;
  update public.projects set last_activity_at = now() where id = t.project_id;
end $$;

revoke all on function public.set_task_status(uuid, text, text) from public, anon;
grant execute on function public.set_task_status(uuid, text, text) to authenticated;
