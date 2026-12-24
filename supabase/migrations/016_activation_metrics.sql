-- 016 · Activation metrics. Additive. Run after 015.
-- Two events can't be derived from existing data (finishing onboarding is already profiles.onboarded_at,
-- but "first project viewed" leaves no trace), so they're recorded here, once per user.
-- The other milestones are read straight from applications, contributions and tasks.

create table if not exists public.activation_events (
  user_id    uuid not null references public.profiles (id) on delete cascade,
  event      text not null check (event in ('onboarding_completed', 'first_project_viewed')),
  created_at timestamptz not null default now(),
  primary key (user_id, event)
);
alter table public.activation_events enable row level security;
drop policy if exists "activation own read" on public.activation_events;
create policy "activation own read" on public.activation_events for select to authenticated using (user_id = auth.uid());
-- No write policy: rows are created only through record_activation(), once per event.

create or replace function public.record_activation(p_event text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return; end if;
  insert into public.activation_events (user_id, event) values (auth.uid(), p_event) on conflict do nothing;
end $$;

-- One row per person with the timestamp of each activation milestone (null = not reached yet).
-- Read it in the SQL editor; it is deliberately not exposed to the app.
create or replace view public.activation_funnel as
select
  p.id                                                         as user_id,
  p.created_at                                                 as signed_up_at,
  p.onboarded_at                                               as onboarding_completed_at,
  (select min(e.created_at) from public.activation_events e where e.user_id = p.id and e.event = 'first_project_viewed') as first_project_viewed_at,
  (select min(a.created_at) from public.applications a where a.applicant_id = p.id)                                      as first_application_at,
  (select min(c.joined_at)  from public.contributions c where c.user_id = p.id
     and not exists (select 1 from public.projects pr where pr.id = c.project_id and pr.owner_id = p.id))               as first_project_joined_at,
  (select min(t.completed_at) from public.tasks t where t.assignee_id = p.id and t.status = 'done')                       as first_task_completed_at
from public.profiles p;
revoke all on public.activation_funnel from anon, authenticated;

-- Summary: how many people reached each step, and the median time from sign-up.
create or replace view public.activation_summary as
select
  count(*)                                                                         as signed_up,
  count(onboarding_completed_at)                                                   as onboarded,
  count(first_project_viewed_at)                                                   as viewed_a_project,
  count(first_application_at)                                                      as applied,
  count(first_project_joined_at)                                                   as joined,
  count(first_task_completed_at)                                                   as completed_a_task,
  percentile_cont(0.5) within group (order by first_application_at - signed_up_at) as median_time_to_apply
from public.activation_funnel;
revoke all on public.activation_summary from anon, authenticated;

notify pgrst, 'reload schema';
