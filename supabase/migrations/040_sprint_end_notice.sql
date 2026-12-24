-- 040: Tell the founder when a sprint ends, and remind them once if the next one still hasn't started.
--   • The day after the end date: "Sprint 2 of StudyMate has ended: review it and start Sprint 3, or ship."
--   • Two days later, if nothing has happened: one reminder (the project turns At risk the day after).
-- Nothing starts automatically: the founder reviews the sprint first, on purpose. Each notice is sent at most once per sprint.
-- Run 039 first, on its own. Safe to re-run.

do $$ begin
  if not exists (select 1 from pg_enum e join pg_type t on t.oid = e.enumtypid where t.typname = 'notification_type' and e.enumlabel = 'sprint_ended') then
    raise exception 'Run 039_enum_values_10.sql first, on its own, then run this file.'; end if;
end $$;

create or replace function public.notify_sprint_endings(p_today date default (now() at time zone 'utc')::date) returns int
language plpgsql security definer set search_path = public as $$
declare n int := 0; r record; stage text;
begin
  for r in
    select p.id, p.owner_id, p.sprint_ends_on, coalesce(p.sprint_number, 1) as num
      from public.projects p
     where p.sprint_started_at is not null and p.shipped_at is null and p.lifecycle <> 'dormant' and p.sprint_ends_on is not null
       and p_today - p.sprint_ends_on in (1, 3)
  loop
    stage := case when p_today - r.sprint_ends_on = 1 then 'ended' else 'reminder' end;
    -- once per sprint and stage (the detail carries both, e.g. "2:ended")
    if not exists (select 1 from public.notifications x where x.user_id = r.owner_id and x.project_id = r.id and x.type = 'sprint_ended' and x.detail = r.num || ':' || stage) then
      insert into public.notifications (user_id, type, project_id, detail) values (r.owner_id, 'sprint_ended', r.id, r.num || ':' || stage);
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;
revoke all on function public.notify_sprint_endings(date) from public, anon, authenticated;

-- Daily at 09:00 UTC. (Needs pg_cron: Dashboard → Database → Extensions.)
do $$ begin
  create extension if not exists pg_cron;
  perform cron.unschedule('assembly-sprint-endings') where exists (select 1 from cron.job where jobname = 'assembly-sprint-endings');
  perform cron.schedule('assembly-sprint-endings', '0 9 * * *', 'select public.notify_sprint_endings()');
exception when others then
  raise notice 'pg_cron not available: enable it in Dashboard → Database → Extensions, then run: select cron.schedule(''assembly-sprint-endings'', ''0 9 * * *'', ''select public.notify_sprint_endings()'');';
end $$;

-- Push wording: add the new type to the existing push function without rewriting it.
create or replace function public.sprint_push_text(p_detail text, p_project text) returns text language sql immutable as $$
  select case when split_part(coalesce(p_detail, ''), ':', 2) = 'reminder'
    then 'Sprint ' || split_part(p_detail, ':', 1) || ' of ' || p_project || ' ended 2 days ago. Review it and start the next sprint, or ship.'
    else 'Sprint ' || split_part(coalesce(p_detail, '1:'), ':', 1) || ' of ' || p_project || ' has ended. Review it and start the next sprint, or ship.' end
$$;

do $$ declare src text; begin
  select pg_get_functiondef('public.push_notification'::regproc) into src;
  if position('sprint_ended' in src) = 0 then
    src := replace(src, $q$when 'mention' then actor || ' mentioned you'$q$, $q$when 'sprint_ended' then 'Your sprint has ended'
      when 'mention' then actor || ' mentioned you'$q$);
    src := replace(src, $q$when 'mention' then pname || ': ' || coalesce(new.detail, '')$q$, $q$when 'sprint_ended' then public.sprint_push_text(new.detail, pname)
      when 'mention' then pname || ': ' || coalesce(new.detail, '')$q$);
    execute src;
  end if;
end $$;
revoke all on function public.push_notification() from public, anon, authenticated;

notify pgrst, 'reload schema';
