-- 015 · Verified contributions, showcase screenshots. Additive; run after 014.
-- Everything that counts as "credit" is written by triggers/functions, never by the client directly.

-- ═════════ Evidence: finished tasks are recorded on the contributor's credit ═════════
alter table public.contributions
  add column if not exists tasks_done int  not null default 0,
  add column if not exists summary    text not null default '' check (char_length(summary) <= 280);

create or replace function public.contrib_on_task_done() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.assignee_id is null then return new; end if;
  if tg_op = 'UPDATE' and old.assignee_id is not distinct from new.assignee_id and old.status = new.status then return new; end if;

  -- Credit follows the assignee: finishing adds one, reopening or reassigning takes it back.
  if tg_op = 'INSERT' then
    if new.status = 'done' then
      update public.contributions set tasks_done = tasks_done + 1 where user_id = new.assignee_id and project_id = new.project_id;
    end if;
  else
    if old.status = 'done' and old.assignee_id is not null then
      update public.contributions set tasks_done = greatest(0, tasks_done - 1) where user_id = old.assignee_id and project_id = old.project_id;
    end if;
    if new.status = 'done' then
      update public.contributions set tasks_done = tasks_done + 1 where user_id = new.assignee_id and project_id = new.project_id;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists on_task_done_credit on public.tasks;
create trigger on_task_done_credit after insert or update of status, assignee_id on public.tasks
  for each row execute function public.contrib_on_task_done();

-- Backfill from tasks already finished.
update public.contributions c set tasks_done = coalesce((
  select count(*) from public.tasks t where t.project_id = c.project_id and t.assignee_id = c.user_id and t.status = 'done'), 0)
where c.project_id is not null;

-- ═════════ Confirmations: teammates and the lead vouch that the work happened ═════════
create table if not exists public.contribution_confirmations (
  id              uuid primary key default gen_random_uuid(),
  contribution_id uuid not null references public.contributions (id) on delete cascade,
  confirmer_id    uuid not null references public.profiles (id) on delete cascade,
  created_at      timestamptz not null default now(),
  unique (contribution_id, confirmer_id)
);
create index if not exists contribution_confirmations_c_idx on public.contribution_confirmations (contribution_id);
alter table public.contribution_confirmations enable row level security;
drop policy if exists "confirmations readable" on public.contribution_confirmations;
create policy "confirmations readable" on public.contribution_confirmations for select to authenticated using (true);
-- No write policies: rows are created only through confirm_contribution().

create or replace function public.confirm_contribution(p_contribution uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c public.contributions;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into c from public.contributions where id = p_contribution;
  if not found or c.project_id is null then raise exception 'Contribution not found'; end if;
  if c.user_id = auth.uid() then raise exception 'You can’t confirm your own contribution'; end if;

  -- Only people who were on the same team (a day or more) or its lead can confirm.
  if not (public.owns_project(c.project_id) or exists (
    select 1 from public.contributions m where m.project_id = c.project_id and m.user_id = auth.uid() and m.joined_at < now() - interval '1 day'
  )) then raise exception 'Only people who worked on this project can confirm contributions'; end if;

  if c.joined_at > now() - interval '1 day' then raise exception 'Too early — they only just joined'; end if;
  -- Sprints credit the whole team equally, so they don't count as personal evidence.
  if c.updates_count + c.tasks_done = 0 then
    raise exception 'Nothing recorded yet — they haven’t posted an update or finished a task'; end if;

  insert into public.contribution_confirmations (contribution_id, confirmer_id) values (p_contribution, auth.uid())
  on conflict do nothing;
end $$;

-- Your own words on what you did. Shown as self-written, next to the verified numbers.
create or replace function public.set_contribution_summary(p_project uuid, p_summary text) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.contributions set summary = left(btrim(coalesce(p_summary, '')), 280)
  where project_id = p_project and user_id = auth.uid();
  if not found then raise exception 'You haven’t worked on this project'; end if;
end $$;

-- ═════════ Vouches need real, recorded work behind them ═════════
create or replace function public.vouch_for(p_project uuid, p_vouchee uuid, p_skills text[], p_comment text)
returns void language plpgsql security definer set search_path = public as $$
declare proj public.projects; done_count int; theirs public.contributions;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if p_vouchee = auth.uid() then raise exception 'You can’t vouch for yourself'; end if;
  select * into proj from public.projects where id = p_project;
  if not found then raise exception 'Project not found'; end if;

  if not exists (select 1 from public.contributions where project_id = p_project and user_id = auth.uid() and joined_at < now() - interval '1 day') then
    raise exception 'Only people who have worked on this project can vouch'; end if;
  select * into theirs from public.contributions where project_id = p_project and user_id = p_vouchee and joined_at < now() - interval '1 day';
  if not found then raise exception 'They haven’t worked on this project yet'; end if;
  if proj.owner_id <> p_vouchee and theirs.updates_count + theirs.tasks_done = 0 then
    raise exception 'Nothing recorded for them yet — vouches follow real work (an update or a finished task)'; end if;

  select count(*) into done_count from public.milestones where project_id = p_project and done;
  if done_count = 0 and proj.shipped_at is null then raise exception 'Vouching opens once the project completes a milestone'; end if;

  insert into public.vouches (project_id, project_name, voucher_id, vouchee_id, skills, comment)
  values (p_project, proj.name, auth.uid(), p_vouchee, coalesce(p_skills, '{}'), left(coalesce(p_comment, ''), 240))
  on conflict (project_id, voucher_id, vouchee_id) do update set skills = excluded.skills, comment = excluded.comment;

  insert into public.notifications (user_id, type, actor_id, project_id) values (p_vouchee, 'vouch_received', auth.uid(), p_project);
end $$;

-- ═════════ Showcase screenshots (owner only, up to 6) ═════════
alter table public.projects add column if not exists screenshots text[] not null default '{}';
create or replace function public.set_project_screenshots(p_project uuid, p_urls text[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.owns_project(p_project) then raise exception 'Only the owner can edit the showcase'; end if;
  update public.projects set screenshots = (select coalesce(array_agg(u), '{}') from (select u from unnest(p_urls) u limit 6) s) where id = p_project;
end $$;

notify pgrst, 'reload schema';
