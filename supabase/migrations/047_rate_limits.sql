-- 047 · Abuse limits for the things a signed-in person can spam.
-- Applications are already limited (one per role, expire in 48 h) and reports have their own limiter (021). This adds a simple
-- per-person ceiling on messages, replies, comments, updates and applications. The limits are far above normal use; they only
-- stop scripts and floods. They apply to requests that come through the API (signed-in users), never to the server's own inserts
-- (triggers, scheduled jobs). Additive and safe to re-run. Nothing existing is changed or deleted.
--
-- Messages (direct and team)      30 per minute
-- Replies and task comments       30 per minute
-- Project updates                 20 per hour
-- Applications                    10 per hour

create or replace function public.limit_inserts() returns trigger
language plpgsql set search_path = public as $$
declare
  who_col text := tg_argv[0];
  secs int := tg_argv[1]::int;
  max_n int := tg_argv[2]::int;
  who uuid;
  n int;
begin
  if current_user in ('authenticated', 'anon') then
    execute format('select ($1).%I', who_col) into who using new;
    if who is not null then
      execute format('select count(*) from %I.%I where %I = $1 and created_at > now() - make_interval(secs => $2)', tg_table_schema, tg_table_name, who_col) into n using who, secs;
      if n >= max_n then
        raise exception 'You are doing that too quickly. Wait a moment and try again.' using errcode = 'P0001';
      end if;
    end if;
  end if;
  return new;
end $$;
revoke all on function public.limit_inserts() from public, anon, authenticated;

-- Supports the counts above (the tables may already have a similar index).
create index if not exists direct_messages_sender_recent on public.direct_messages (sender_id, created_at desc);
create index if not exists messages_sender_recent        on public.messages (sender_id, created_at desc);
create index if not exists update_replies_author_recent  on public.update_replies (author_id, created_at desc);
create index if not exists task_comments_author_recent   on public.task_comments (author_id, created_at desc);
create index if not exists project_updates_author_recent on public.project_updates (author_id, created_at desc);
create index if not exists applications_applicant_recent on public.applications (applicant_id, created_at desc);

drop trigger if exists a_rate_limit on public.direct_messages;
create trigger a_rate_limit before insert on public.direct_messages for each row execute function public.limit_inserts('sender_id', '60', '30');
drop trigger if exists a_rate_limit on public.messages;
create trigger a_rate_limit before insert on public.messages for each row execute function public.limit_inserts('sender_id', '60', '30');
drop trigger if exists a_rate_limit on public.update_replies;
create trigger a_rate_limit before insert on public.update_replies for each row execute function public.limit_inserts('author_id', '60', '30');
drop trigger if exists a_rate_limit on public.task_comments;
create trigger a_rate_limit before insert on public.task_comments for each row execute function public.limit_inserts('author_id', '60', '30');
drop trigger if exists a_rate_limit on public.project_updates;
create trigger a_rate_limit before insert on public.project_updates for each row execute function public.limit_inserts('author_id', '3600', '20');
drop trigger if exists a_rate_limit on public.applications;
create trigger a_rate_limit before insert on public.applications for each row execute function public.limit_inserts('applicant_id', '3600', '10');

notify pgrst, 'reload schema';
