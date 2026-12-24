-- 022 · Hardware and software projects. Additive and re-runnable; run after 021.
-- A project is either Software or Hardware, and a few extras appear only for the kind that needs them:
--   hardware: simulator link, parts list, "First Boot" proof on milestones (confirmed by a teammate), a self-reported bench, slower dormancy
--   software: an area on each role and a preview link on milestones

-- ═════════ 1. Kind ═════════
-- Existing projects are sorted once, by category; after that the owner's choice is never overwritten (so re-running this is safe).
do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'projects' and column_name = 'kind') then
    alter table public.projects add column kind text not null default 'software' check (kind in ('software', 'hardware'));
    update public.projects set kind = 'hardware' where category::text in ('Hardware', 'Robotics', 'Embedded', 'Aerospace');
  end if;
end $$;

alter table public.projects add column if not exists sim_url text;
do $$ begin
  alter table public.projects add constraint projects_sim_url_https check (sim_url is null or (sim_url ~* '^https://' and char_length(sim_url) <= 300));
exception when duplicate_object then null; end $$;

-- ═════════ 2. Role area (frontend, backend, firmware, mechanical…) ═════════
alter table public.project_roles add column if not exists layer text not null default '' check (char_length(layer) <= 20);

-- ═════════ 3. Bench: the tools and boards someone owns (self-reported, shown as such) ═════════
alter table public.profiles add column if not exists bench text[] not null default '{}';
do $$ begin
  alter table public.profiles add constraint profiles_bench_size check (cardinality(bench) <= 30 and octet_length(array_to_string(bench, ',')) <= 900);
exception when duplicate_object then null; end $$;

-- ═════════ 4. Parts list ═════════
create table if not exists public.project_parts (
  id         uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  name       text not null check (char_length(btrim(name)) between 1 and 120),
  qty        int  not null default 1 check (qty between 1 and 10000),
  unit_cents int  check (unit_cents is null or unit_cents between 0 and 100000000),
  url        text check (url is null or (url ~* '^https://' and char_length(url) <= 500)),
  note       text not null default '' check (char_length(note) <= 140),
  position   int  not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists project_parts_project_idx on public.project_parts (project_id, position);
alter table public.project_parts enable row level security;
drop policy if exists "parts readable" on public.project_parts;  create policy "parts readable" on public.project_parts for select to authenticated using (true);   -- like roles and milestones: it helps people decide whether to join
drop policy if exists "parts owner" on public.project_parts;     create policy "parts owner"    on public.project_parts for all    to authenticated using (public.owns_project(project_id)) with check (public.owns_project(project_id));

create or replace function public.limit_parts() returns trigger language plpgsql as $$
begin
  if (select count(*) from public.project_parts where project_id = new.project_id) >= 60 then raise exception 'A project can list up to 60 parts'; end if;
  return new;
end $$;
drop trigger if exists a_limit_parts on public.project_parts;
create trigger a_limit_parts before insert on public.project_parts for each row execute function public.limit_parts();

-- ═════════ 5. Milestone proof ("First Boot") and software preview links ═════════
alter table public.milestones
  add column if not exists preview_url         text,
  add column if not exists proof_url           text,
  add column if not exists proof_by            uuid references public.profiles (id) on delete set null,
  add column if not exists proof_at            timestamptz,
  add column if not exists proof_confirmed_by  uuid references public.profiles (id) on delete set null,
  add column if not exists proof_confirmed_at  timestamptz;
do $$ begin
  alter table public.milestones add constraint milestones_preview_https check (preview_url is null or (preview_url ~* '^https://' and char_length(preview_url) <= 300));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.milestones add constraint milestones_proof_https check (proof_url is null or (proof_url ~* '^https://' and char_length(proof_url) <= 300));
exception when duplicate_object then null; end $$;

-- The proof columns can only be changed by the functions below, never by writing the row directly (an owner could otherwise
-- "confirm" their own proof). Direct API calls leave them as they were.
create or replace function public.guard_milestone_proof() returns trigger language plpgsql as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.proof_url := null; new.proof_by := null; new.proof_at := null; new.proof_confirmed_by := null; new.proof_confirmed_at := null;
    else
      new.proof_url := old.proof_url; new.proof_by := old.proof_by; new.proof_at := old.proof_at;
      new.proof_confirmed_by := old.proof_confirmed_by; new.proof_confirmed_at := old.proof_confirmed_at;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists b_guard_milestone_proof on public.milestones;
create trigger b_guard_milestone_proof before insert or update on public.milestones for each row execute function public.guard_milestone_proof();

create or replace function public.submit_milestone_proof(p_milestone uuid, p_url text) returns void
language plpgsql security definer set search_path = public as $$
declare m public.milestones; who text;
begin
  select * into m from public.milestones where id = p_milestone;
  if not found or not public.is_project_member(m.project_id) then raise exception 'Only people on the team can add proof'; end if;
  if p_url is null or p_url !~* '^https://' or char_length(p_url) > 300 then raise exception 'Paste a link that starts with https://'; end if;
  update public.milestones set proof_url = p_url, proof_by = auth.uid(), proof_at = now(), proof_confirmed_by = null, proof_confirmed_at = null where id = p_milestone;
  select left(name, 40) into who from public.profiles where id = auth.uid();
  insert into public.messages (project_id, kind, body)
  values (m.project_id, 'system', '🎬 ' || coalesce(who, 'A teammate') || ' shared proof for “' || left(m.title, 60) || '”. Someone else on the team can confirm it.');
end $$;

create or replace function public.confirm_milestone_proof(p_milestone uuid) returns void
language plpgsql security definer set search_path = public as $$
declare m public.milestones; who text;
begin
  select * into m from public.milestones where id = p_milestone;
  if not found or not public.is_project_member(m.project_id) then raise exception 'Only people on the team can confirm proof'; end if;
  if m.proof_url is null then raise exception 'There is no proof to confirm yet'; end if;
  if m.proof_by is not distinct from auth.uid() then raise exception 'Someone else on the team needs to confirm your proof'; end if;
  update public.milestones set proof_confirmed_by = auth.uid(), proof_confirmed_at = now() where id = p_milestone;
  perform public.mark_progress(m.project_id);   -- confirmed proof is real progress
  select left(name, 40) into who from public.profiles where id = auth.uid();
  insert into public.messages (project_id, kind, body)
  values (m.project_id, 'system', '✅ ' || coalesce(who, 'A teammate') || ' confirmed the proof for “' || left(m.title, 60) || '”.');
end $$;

create or replace function public.remove_milestone_proof(p_milestone uuid) returns void
language plpgsql security definer set search_path = public as $$
declare m public.milestones;
begin
  select * into m from public.milestones where id = p_milestone;
  if not found or not (public.owns_project(m.project_id) or m.proof_by = auth.uid()) then raise exception 'Only the owner or whoever added the proof can remove it'; end if;
  update public.milestones set proof_url = null, proof_by = null, proof_at = null, proof_confirmed_by = null, proof_confirmed_at = null where id = p_milestone;
end $$;

-- Software: anyone on the team can attach (or clear) a preview/staging link for a milestone.
create or replace function public.set_milestone_preview(p_milestone uuid, p_url text) returns void
language plpgsql security definer set search_path = public as $$
declare m public.milestones;
begin
  select * into m from public.milestones where id = p_milestone;
  if not found or not public.is_project_member(m.project_id) then raise exception 'Only people on the team can add a preview link'; end if;
  if p_url is not null and (p_url !~* '^https://' or char_length(p_url) > 300) then raise exception 'Paste a link that starts with https://'; end if;
  update public.milestones set preview_url = p_url where id = p_milestone;
end $$;

-- ═════════ 6. Hardware is slower: a hardware project goes dormant after 90 quiet days, not 45 ═════════
create or replace function public.sweep_project_health() returns jsonb
language plpgsql security definer set search_path = public as $$
declare dormant_n int := 0; expired_n int := 0; transferred_n int := 0; c record;
begin
  with d as (
    update public.projects set lifecycle = 'dormant', dormant_since = now()
     where lifecycle = 'active' and shipped_at is null
       and last_activity_at < now() - (case when kind = 'hardware' then interval '90 days' else interval '45 days' end)
    returning id, owner_id
  ), n as (
    insert into public.notifications (user_id, type, project_id) select owner_id, 'project_dormant', id from d returning 1
  ) select count(*) into dormant_n from d;

  with e as (
    update public.applications a set status = 'expired'
     where a.status = 'pending'
       and (a.created_at < now() - interval '21 days'
            or exists (select 1 from public.projects p where p.id = a.project_id and p.lifecycle = 'dormant'))
    returning a.id, a.applicant_id, a.project_id
  ), n as (
    insert into public.notifications (user_id, type, project_id, application_id)
    select applicant_id, 'application_expired', project_id, id from e returning 1
  ) select count(*) into expired_n from e;

  for c in
    select oc.project_id, oc.claimant_id from public.ownership_claims oc
      join public.projects p on p.id = oc.project_id
     where oc.status = 'pending' and oc.created_at < now() - interval '7 days' and p.lifecycle = 'dormant'
  loop
    perform public.do_transfer(c.project_id, c.claimant_id, 'auto');
    transferred_n := transferred_n + 1;
  end loop;

  return jsonb_build_object('dormant', dormant_n, 'expired', expired_n, 'transferred', transferred_n);
end $$;

do $$ declare f text; begin
  foreach f in array array['submit_milestone_proof(uuid, text)', 'confirm_milestone_proof(uuid)', 'remove_milestone_proof(uuid)', 'set_milestone_preview(uuid, text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
notify pgrst, 'reload schema';
