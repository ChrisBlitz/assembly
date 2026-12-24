-- 023: Bench requests. Hardware is physical, so a teammate often has to run something on THEIR bench for someone else.
-- A request says what to run and what evidence to bring back. Someone with the right gear claims it, runs it, and returns
-- a link (serial log, photo, video). Someone OTHER than the person who ran it confirms. Safe to re-run.
--
-- Nothing is ever written to the table directly: every change goes through the functions below, which check who is allowed.

create table if not exists public.bench_requests (
  id              uuid primary key default gen_random_uuid(),
  project_id      uuid not null references public.projects (id) on delete cascade,
  created_by      uuid references public.profiles (id) on delete set null,
  title           text not null check (char_length(btrim(title)) between 1 and 120),
  instructions    text not null default '' check (char_length(instructions) <= 1000),
  needs           text[] not null default '{}' check (coalesce(array_length(needs, 1), 0) <= 8 and char_length(array_to_string(needs, ',')) <= 300),
  firmware_url    text check (firmware_url is null or (firmware_url ~* '^https://' and char_length(firmware_url) <= 300)),
  evidence_wanted text not null default '' check (char_length(evidence_wanted) <= 200),
  status          text not null default 'open' check (status in ('open', 'claimed', 'submitted', 'confirmed', 'cancelled')),
  claimed_by      uuid references public.profiles (id) on delete set null,
  claimed_at      timestamptz,
  evidence_url    text check (evidence_url is null or (evidence_url ~* '^https://' and char_length(evidence_url) <= 300)),
  evidence_note   text not null default '' check (char_length(evidence_note) <= 500),
  evidence_at     timestamptz,
  confirmed_by    uuid references public.profiles (id) on delete set null,
  confirmed_at    timestamptz,
  created_at      timestamptz not null default now()
);
create index if not exists bench_requests_project_idx on public.bench_requests (project_id, created_at desc);
create index if not exists bench_requests_claimed_idx on public.bench_requests (claimed_by) where claimed_by is not null;

alter table public.bench_requests enable row level security;
revoke all on public.bench_requests from anon, authenticated;
grant select on public.bench_requests to authenticated;
drop policy if exists "bench requests team read" on public.bench_requests;
create policy "bench requests team read" on public.bench_requests for select to authenticated using (public.is_project_member(project_id));
-- No insert / update / delete policies on purpose: only the functions below can change anything.

create or replace function public._bench_say(p_project uuid, p_text text) returns void language sql security definer set search_path = public as $$
  insert into public.messages (project_id, kind, body) values (p_project, 'system', left(p_text, 500));
$$;
revoke all on function public._bench_say(uuid, text) from public, anon, authenticated;

create or replace function public.create_bench_request(p_project uuid, p_title text, p_instructions text default '', p_needs text[] default '{}', p_firmware_url text default null, p_evidence_wanted text default '')
returns uuid language plpgsql security definer set search_path = public as $$
declare rid uuid; who text; t text := btrim(coalesce(p_title, ''));
begin
  if auth.uid() is null or not public.is_project_member(p_project) then raise exception 'Only people on the team can ask for a bench run'; end if;
  if char_length(t) < 1 or char_length(t) > 120 then raise exception 'Give the request a short title'; end if;
  if p_firmware_url is not null and btrim(p_firmware_url) <> '' and (p_firmware_url !~* '^https://' or char_length(p_firmware_url) > 300) then raise exception 'Paste a link that starts with https://'; end if;
  if (select count(*) from public.bench_requests where project_id = p_project and status in ('open', 'claimed', 'submitted')) >= 15 then raise exception 'There are already 15 requests in progress. Finish or cancel one first'; end if;
  insert into public.bench_requests (project_id, created_by, title, instructions, needs, firmware_url, evidence_wanted)
  values (p_project, auth.uid(), t, left(coalesce(p_instructions, ''), 1000), coalesce(p_needs, '{}'), nullif(btrim(coalesce(p_firmware_url, '')), ''), left(coalesce(p_evidence_wanted, ''), 200))
  returning id into rid;
  select left(name, 40) into who from public.profiles where id = auth.uid();
  perform public._bench_say(p_project, '🔧 ' || coalesce(who, 'A teammate') || ' asked for a bench run: “' || left(t, 80) || '”.');
  return rid;
end $$;

create or replace function public.claim_bench_request(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r public.bench_requests; who text;
begin
  select * into r from public.bench_requests where id = p_id for update;
  if not found or not public.is_project_member(r.project_id) then raise exception 'Only people on the team can take a bench run'; end if;
  if r.created_by is not distinct from auth.uid() then raise exception 'Someone else on the team needs to run this one'; end if;
  if r.status <> 'open' then raise exception 'Someone already took this one'; end if;
  update public.bench_requests set status = 'claimed', claimed_by = auth.uid(), claimed_at = now() where id = p_id;
  select left(name, 40) into who from public.profiles where id = auth.uid();
  perform public._bench_say(r.project_id, '🙋 ' || coalesce(who, 'A teammate') || ' will run “' || left(r.title, 80) || '” on their bench.');
end $$;

create or replace function public.release_bench_request(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r public.bench_requests;
begin
  select * into r from public.bench_requests where id = p_id for update;
  if not found or not (r.claimed_by = auth.uid() or public.owns_project(r.project_id)) then raise exception 'Only whoever took it, or the owner, can hand it back'; end if;
  if r.status not in ('claimed', 'submitted') then raise exception 'This one is not being worked on'; end if;
  update public.bench_requests set status = 'open', claimed_by = null, claimed_at = null, evidence_url = null, evidence_note = '', evidence_at = null where id = p_id;
end $$;

create or replace function public.submit_bench_evidence(p_id uuid, p_url text, p_note text default '') returns void
language plpgsql security definer set search_path = public as $$
declare r public.bench_requests; who text;
begin
  select * into r from public.bench_requests where id = p_id for update;
  if not found or r.claimed_by is distinct from auth.uid() then raise exception 'Only whoever took this run can add the evidence'; end if;
  if r.status not in ('claimed', 'submitted') then raise exception 'This run is not waiting for evidence'; end if;
  if p_url is null or p_url !~* '^https://' or char_length(p_url) > 300 then raise exception 'Paste a link that starts with https://'; end if;
  update public.bench_requests set status = 'submitted', evidence_url = p_url, evidence_note = left(coalesce(p_note, ''), 500), evidence_at = now() where id = p_id;
  select left(name, 40) into who from public.profiles where id = auth.uid();
  perform public._bench_say(r.project_id, '📎 ' || coalesce(who, 'A teammate') || ' returned evidence for “' || left(r.title, 80) || '”. Someone else can confirm it.');
end $$;

create or replace function public.confirm_bench_evidence(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r public.bench_requests; who text;
begin
  select * into r from public.bench_requests where id = p_id for update;
  if not found or not public.is_project_member(r.project_id) then raise exception 'Only people on the team can confirm a bench run'; end if;
  if r.status <> 'submitted' then raise exception 'There is no evidence to confirm yet'; end if;
  if r.claimed_by is not distinct from auth.uid() then raise exception 'Someone else on the team needs to confirm your run'; end if;
  update public.bench_requests set status = 'confirmed', confirmed_by = auth.uid(), confirmed_at = now() where id = p_id;
  perform public.mark_progress(r.project_id);   -- a confirmed run is real progress
  select left(name, 40) into who from public.profiles where id = auth.uid();
  perform public._bench_say(r.project_id, '✅ ' || coalesce(who, 'A teammate') || ' confirmed the bench run “' || left(r.title, 80) || '”.');
end $$;

create or replace function public.cancel_bench_request(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r public.bench_requests;
begin
  select * into r from public.bench_requests where id = p_id for update;
  if not found or not (r.created_by = auth.uid() or public.owns_project(r.project_id)) then raise exception 'Only whoever asked, or the owner, can cancel this'; end if;
  if r.status in ('confirmed', 'cancelled') then raise exception 'This one is already finished'; end if;
  update public.bench_requests set status = 'cancelled' where id = p_id;
end $$;

-- Someone who leaves or is removed no longer holds a run: it goes back to the pool.
create or replace function public.release_bench_on_leave() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.bench_requests set status = 'open', claimed_by = null, claimed_at = null, evidence_url = null, evidence_note = '', evidence_at = null
   where project_id = old.project_id and claimed_by = old.user_id and status in ('claimed', 'submitted');
  return old;
end $$;
drop trigger if exists c_release_bench_on_leave on public.project_members;
create trigger c_release_bench_on_leave after delete on public.project_members for each row execute function public.release_bench_on_leave();

do $$ declare f text; begin
  foreach f in array array['create_bench_request(uuid, text, text, text[], text, text)', 'claim_bench_request(uuid)', 'release_bench_request(uuid)', 'submit_bench_evidence(uuid, text, text)', 'confirm_bench_evidence(uuid)', 'cancel_bench_request(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
notify pgrst, 'reload schema';
