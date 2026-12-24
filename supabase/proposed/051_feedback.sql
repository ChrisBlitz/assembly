-- PROPOSED migration 051 (Stage 5): in-app feedback. NOT applied to preview or production; not part of the numbered migrations yet.
-- Additive and safe to re-run. Needs 047 (limit_inserts) and 031 (is_admin).
--
-- Lets a signed-in person send feedback from Settings: what it is about (onboarding, discovery, applying, creating a project,
-- working with a team, the build tools, messaging, why they stopped, a missing feature, other), how much it hurt, and a message.
-- Private: only the sender can read their own; administrators read a summary and the list through two functions.
-- Deleted with the account (on delete cascade), so it does not outlive the person.
create table if not exists public.feedback (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  category   text not null check (category in ('onboarding', 'discovery', 'applying', 'creating', 'collaboration', 'building', 'messaging', 'stopped', 'missing', 'other')),
  severity   text check (severity in ('minor', 'annoying', 'blocked')),
  message    text not null check (char_length(message) between 10 and 1000),
  route      text check (char_length(route) <= 120),
  contact_ok boolean not null default false,
  status     text not null default 'new' check (status in ('new', 'triaged', 'planned', 'done', 'wontfix')),
  admin_note text check (char_length(admin_note) <= 1000),
  created_at timestamptz not null default now()
);
create index if not exists feedback_status_idx on public.feedback (status, created_at desc);
create index if not exists feedback_category_idx on public.feedback (category, created_at desc);
alter table public.feedback enable row level security;
-- Supabase gives new tables broad default rights; keep only what the app needs (row-level security below still decides who sees which row).
-- Signed-out visitors get nothing; signed-in people can only add and read (no update, delete or truncate).
revoke all on public.feedback from anon;
revoke update, delete, truncate on public.feedback from authenticated;
drop policy if exists "feedback add own" on public.feedback;  create policy "feedback add own"  on public.feedback for insert to authenticated with check (user_id = auth.uid() and status = 'new' and admin_note is null);
drop policy if exists "feedback read own" on public.feedback; create policy "feedback read own" on public.feedback for select to authenticated using (user_id = auth.uid());
-- No update or delete policy: a sent message cannot be edited or removed by the sender (they can delete the account).

drop trigger if exists a_rate_limit on public.feedback;
create trigger a_rate_limit before insert on public.feedback for each row execute function public.limit_inserts('user_id', '3600', '10');

-- Administrators: how much feedback, by topic and by how badly it hurt.   select * from admin_feedback_summary(30);
create or replace function public.admin_feedback_summary(p_days int default 30)
returns table (category text, total bigint, blocked_me bigint, annoying bigint, minor bigint, newest timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Administrators only'; end if;
  return query
    select f.category, count(*), count(*) filter (where f.severity = 'blocked'), count(*) filter (where f.severity = 'annoying'), count(*) filter (where f.severity = 'minor'), max(f.created_at)
      from public.feedback f where f.created_at > now() - make_interval(days => greatest(1, least(p_days, 365)))
     group by f.category order by count(*) filter (where f.severity = 'blocked') desc, count(*) desc;
end $$;

-- Administrators: the messages. The sender's email appears only when they ticked "you may contact me".   select * from admin_list_feedback('new');
create or replace function public.admin_list_feedback(p_status text default 'new')
returns table (id uuid, created_at timestamptz, category text, severity text, message text, route text, status text, contact_email text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Administrators only'; end if;
  return query
    select f.id, f.created_at, f.category, f.severity, f.message, f.route, f.status,
           case when f.contact_ok then (select u.email::text from auth.users u where u.id = f.user_id) end
      from public.feedback f where p_status is null or f.status = p_status order by f.created_at desc limit 200;
end $$;
revoke all on function public.admin_feedback_summary(int), public.admin_list_feedback(text) from public, anon;
grant execute on function public.admin_feedback_summary(int), public.admin_list_feedback(text) to authenticated;
-- Reading and triage in the SQL editor (the two functions above need a signed-in administrator, so the editor, which has no signed-in user, cannot call them):
--   select created_at, category, severity, message, route, status from public.feedback order by created_at desc;
--   update public.feedback set status = 'triaged', admin_note = '…' where id = '…';
notify pgrst, 'reload schema';
