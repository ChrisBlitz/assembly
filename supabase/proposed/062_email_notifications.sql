-- 062: email notifications, OFF by default. Needs 061a/061 first (for the notification kinds) and 046 (notification_prefs).
--
-- Nothing is sent by this file. It only prepares the ground:
--   * notification_prefs.email_on     each person opts IN (default false). Without it, no email is ever queued for them.
--   * notifications.emailed_at        stamped when an email for it was handed to the provider, so nothing is sent twice.
--   * email_outbox(limit)             what the Edge Function should send next. Callable ONLY by the server's service role.
--   * mark_emailed(ids)               the Edge Function calls it after sending. Service role only.
--   * reachable only for these kinds (things that need the person): application_received/accepted/declined, team_invite,
--     invite_accepted, task_assigned, task_in_review, moderation_action, appeal_decided, handover_needed, project_health.
--     Direct messages and team chat are NEVER emailed (their text is private), and emails never contain message text.
-- Real sending also needs, in Supabase: the Edge Function `notify-email` deployed, secrets RESEND_API_KEY, EMAIL_FROM,
-- NOTIFY_EMAIL_SECRET and EMAIL_ENABLED=true. Until all of those exist the function does nothing.
-- Roll back: alter table notification_prefs drop column email_on; alter table notifications drop column emailed_at;
-- drop function email_outbox(int), mark_emailed(uuid[]).

alter table public.notification_prefs add column if not exists email_on boolean not null default false;
alter table public.notifications add column if not exists emailed_at timestamptz;
create index if not exists notifications_unemailed on public.notifications (created_at) where emailed_at is null;

create or replace function public.email_outbox(p_limit int default 50) returns table (
  notification_id uuid, user_id uuid, email text, kind text, project_name text, actor_name text, created_at timestamptz
) language sql stable security definer set search_path = public, auth as $$
  select n.id, n.user_id, u.email::text, n.type::text, p.name, coalesce(nullif(a.name, ''), a.handle), n.created_at
    from public.notifications n
    join public.notification_prefs pr on pr.user_id = n.user_id and pr.email_on
    join auth.users u on u.id = n.user_id and u.email is not null and u.email_confirmed_at is not null
    left join public.projects p on p.id = n.project_id
    left join public.profiles a on a.id = n.actor_id
   where n.emailed_at is null and n.read_at is null
     and n.created_at > now() - interval '2 days'
     and n.created_at < now() - interval '2 minutes'      -- give the person a moment to see it in the app first
     and n.type::text in ('application_received', 'application_accepted', 'application_declined', 'team_invite', 'invite_accepted',
                          'task_assigned', 'task_in_review', 'moderation_action', 'appeal_decided', 'handover_needed', 'project_health')
   order by n.created_at limit least(greatest(coalesce(p_limit, 50), 1), 100)
$$;

create or replace function public.mark_emailed(p_ids uuid[]) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update public.notifications set emailed_at = now() where id = any (p_ids) and emailed_at is null;
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function public.email_outbox(int), public.mark_emailed(uuid[]) from public, anon, authenticated;
grant execute on function public.email_outbox(int), public.mark_emailed(uuid[]) to service_role;
