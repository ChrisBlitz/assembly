-- Assembly launch watch (Stage 5). READ-ONLY, aggregate counts only (no names, emails, messages). Run in the Supabase SQL editor
-- at the times listed in docs/LAUNCH_OPERATIONS.md. It answers: is anything unusual happening right now?
-- Each row: a signal, its value, and a "look closer if" rule of thumb. The thresholds are starting points, not laws: tune them after
-- the first week of real numbers.
with h as (select now() as t)
select * from (
  select 1 as ord, 'New accounts, last hour' as signal,
         (select count(*) from auth.users u, h where u.created_at > h.t - interval '1 hour')::text as value,
         'more than 20, with no announcement from you, is suspicious (bots)' as look_closer_if
  union all select 2, 'New accounts, last 24 hours', (select count(*) from auth.users u, h where u.created_at > h.t - interval '24 hours')::text, 'compare with the previous day; a 5x jump with no post from you'
  union all select 3, 'Of those, still unconfirmed (email not clicked)', (select count(*) from auth.users u, h where u.created_at > h.t - interval '24 hours' and u.email_confirmed_at is null)::text, 'more than half: confirmation emails may not be arriving, or sign-ups are fake'
  union all select 4, 'Accounts that finished onboarding, last 24 hours', (select count(*) from public.profiles p, h where p.onboarded_at > h.t - interval '24 hours')::text, 'far below new accounts: onboarding is losing people'
  union all select 5, 'Projects created, last 24 hours', (select count(*) from public.projects p, h where p.created_at > h.t - interval '24 hours')::text, 'a sudden spike from one or two accounts is spam'
  union all select 6, 'Applications sent, last 24 hours', (select count(*) from public.applications a, h where a.created_at > h.t - interval '24 hours')::text, 'none for 3 days while people are signing up: discovery or apply is broken'
  union all select 7, 'Applications that expired unanswered, last 7 days', (select count(*) from public.applications a, h where a.status = 'expired' and a.created_at > h.t - interval '7 days')::text, 'more than a third of applications: founders are not responding'
  union all select 8, 'Open reports (abuse)', (select count(*) from public.reports r where r.status = 'open')::text, 'any older than a day needs an answer; more than 3 at once is an incident'
  union all select 9, 'Browser errors, last 24 hours (all kinds)', (select coalesce(sum(1), 0) from public.client_errors e, h where e.created_at > h.t - interval '24 hours')::text, 'compare with yesterday; a jump after a deploy means roll back'
  union all select 10, 'Distinct browser error messages, last 24 hours', (select count(distinct e.message) from public.client_errors e, h where e.created_at > h.t - interval '24 hours')::text, 'a new message affecting many people is the one to read first (admin_list_client_errors(1))'
  union all select 11, 'Messages sent, last 24 hours (team + direct)', ((select count(*) from public.messages m, h where m.kind = 'user' and m.created_at > h.t - interval '24 hours') + (select count(*) from public.direct_messages d, h where d.created_at > h.t - interval '24 hours'))::text, 'zero while teams exist: realtime or sending may be broken (test it yourself)'
  union all select 12, 'Most accounts created in any single hour, last 7 days', (select coalesce(max(c), 0) from (select count(*) c from auth.users u, h where u.created_at > h.t - interval '7 days' group by date_trunc('hour', u.created_at)) x)::text, 'compare with row 1; one hour with far more than normal is a bot or a viral moment: look at who'
) s order by ord;
