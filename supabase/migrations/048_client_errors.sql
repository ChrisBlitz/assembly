-- 048 · A minimal error log for the web app.
-- When the web app hits an uncaught error, a signed-in browser can report it here (message, trimmed stack, the page path, the
-- browser). It gives you "what is breaking for the beta users" without an outside service. Additive and safe to re-run.
--  * Only signed-in people can write, only as themselves, at most 30 a hour (the 047 limiter).
--  * Through the API a person can read only their own entries (the 30-an-hour limiter needs to count them); administrators read
--    everything, grouped, with admin_list_client_errors().
--  * No query strings, tokens or form contents are collected: the client sends only the path, the error text and the stack.
--  * Rows older than 30 days are deleted daily (pg_cron if available; otherwise run prune_client_errors() now and then).

create table if not exists public.client_errors (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid default auth.uid() references public.profiles (id) on delete set null,
  message    text not null check (char_length(message) between 1 and 500),
  stack      text check (stack is null or char_length(stack) <= 2000),
  route      text check (route is null or char_length(route) <= 200),
  agent      text check (agent is null or char_length(agent) <= 200),
  release    text check (release is null or char_length(release) <= 40),
  created_at timestamptz not null default now()
);
create index if not exists client_errors_recent on public.client_errors (created_at desc);
alter table public.client_errors enable row level security;
drop policy if exists "errors insert own" on public.client_errors;
create policy "errors insert own" on public.client_errors for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "errors read own" on public.client_errors;
create policy "errors read own" on public.client_errors for select to authenticated using (user_id = auth.uid());
revoke all on public.client_errors from anon;
revoke update, delete on public.client_errors from authenticated;

drop trigger if exists a_rate_limit on public.client_errors;
create trigger a_rate_limit before insert on public.client_errors for each row execute function public.limit_inserts('user_id', '3600', '30');

create or replace function public.admin_list_client_errors(p_days int default 3)
returns table (message text, route text, release text, occurrences bigint, people bigint, last_seen timestamptz, sample_stack text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Administrators only'; end if;
  return query
    select e.message, e.route, e.release, count(*), count(distinct e.user_id), max(e.created_at), (array_agg(e.stack order by e.created_at desc))[1]
      from public.client_errors e where e.created_at > now() - make_interval(days => greatest(1, least(p_days, 30)))
     group by e.message, e.route, e.release order by max(e.created_at) desc limit 200;
end $$;
revoke all on function public.admin_list_client_errors(int) from public, anon;
grant execute on function public.admin_list_client_errors(int) to authenticated;

create or replace function public.prune_client_errors() returns void language sql security definer set search_path = public as $$
  delete from public.client_errors where created_at < now() - interval '30 days'
$$;
revoke all on function public.prune_client_errors() from public, anon, authenticated;

do $$ begin
  create extension if not exists pg_cron;
  perform cron.unschedule('assembly-prune-client-errors') where exists (select 1 from cron.job where jobname = 'assembly-prune-client-errors');
  perform cron.schedule('assembly-prune-client-errors', '30 3 * * *', 'select public.prune_client_errors()');
exception when others then
  raise notice 'pg_cron not available: run select public.prune_client_errors(); now and then, or enable pg_cron and re-run this file.';
end $$;

notify pgrst, 'reload schema';
