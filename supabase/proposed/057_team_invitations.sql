-- 057: team invitations. A founder invites a specific person to one open role; that person accepts or declines.
-- Needs 057a first (the two notification kinds).
--
-- Rules (all enforced here, whatever the page does):
--   * only the project's owner invites, only to an open role of a published, un-archived, unshipped project;
--   * not yourself, not someone already on the team, not someone who blocked you (or whom you blocked);
--   * one pending invitation per person per project; at most 20 invitations an hour per founder;
--   * an invitation expires after 7 days; the founder can cancel it while it is pending;
--   * accepting locks the role: if it was filled meanwhile, accepting is refused (same seat rule as 053);
--     accepting puts the person on the team exactly like an accepted application (member row, role filled, welcome message).
-- Roll back: drop table public.project_invitations cascade; drop function public.invite_to_project(uuid, uuid, uuid, text);
-- drop function public.respond_to_invitation(uuid, boolean); drop function public.cancel_invitation(uuid);
-- (the two notification kinds from 057a can stay; nothing else uses them).

create table if not exists public.project_invitations (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects (id) on delete cascade,
  role_id     uuid not null references public.project_roles (id) on delete cascade,
  inviter_id  uuid not null references public.profiles (id) on delete cascade,
  invitee_id  uuid not null references public.profiles (id) on delete cascade,
  message     text not null default '' check (char_length(message) <= 300),
  status      text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'cancelled')),
  created_at  timestamptz not null default now(),
  decided_at  timestamptz
);
create unique index if not exists project_invitations_one_pending on public.project_invitations (project_id, invitee_id) where status = 'pending';
create index if not exists project_invitations_invitee on public.project_invitations (invitee_id, created_at desc);
alter table public.project_invitations enable row level security;
revoke all on public.project_invitations from anon;
revoke insert, update, delete, truncate, references, trigger on public.project_invitations from authenticated;
grant select on public.project_invitations to authenticated;
drop policy if exists "invitations seen by the two people" on public.project_invitations;
create policy "invitations seen by the two people" on public.project_invitations for select to authenticated
  using (invitee_id = auth.uid() or inviter_id = auth.uid() or public.owns_project(project_id));

create or replace function public.invite_to_project(p_project uuid, p_role uuid, p_invitee uuid, p_message text default '') returns uuid
language plpgsql security definer set search_path = public as $$
declare p public.projects; r public.project_roles; inv uuid; msg text := left(btrim(coalesce(p_message, ''), E' \t\r\n'), 300);
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into p from public.projects where id = p_project;
  if not found or p.owner_id <> auth.uid() then raise exception 'Only the founder can invite people to this project'; end if;
  if p.published_at is null then raise exception 'Publish the project before inviting people'; end if;
  if p.archived_at is not null or p.shipped_at is not null then raise exception 'This project isn’t taking new teammates'; end if;
  select * into r from public.project_roles where id = p_role and project_id = p_project;
  if not found then raise exception 'Choose one of this project’s roles'; end if;
  if r.filled then raise exception 'That role is already filled'; end if;
  if p_invitee = auth.uid() then raise exception 'You can’t invite yourself'; end if;
  if (select count(*) from public.project_invitations where inviter_id = auth.uid() and created_at > now() - interval '1 hour') >= 20 then
    raise exception 'You are doing that too quickly. Wait a moment and try again.';
  end if;
  if not exists (select 1 from public.profiles where id = p_invitee) then raise exception 'That person was not found'; end if;
  if exists (select 1 from public.project_members where project_id = p_project and user_id = p_invitee) then raise exception 'They are already on the team'; end if;
  if exists (select 1 from public.user_blocks where (blocker_id = p_invitee and blocked_id = auth.uid()) or (blocker_id = auth.uid() and blocked_id = p_invitee)) then
    raise exception 'You can’t invite this person';
  end if;
  -- an old pending invitation that has expired no longer counts
  update public.project_invitations set status = 'cancelled', decided_at = now()
   where project_id = p_project and invitee_id = p_invitee and status = 'pending' and created_at < now() - interval '7 days';
  if exists (select 1 from public.project_invitations where project_id = p_project and invitee_id = p_invitee and status = 'pending') then
    raise exception 'You have already invited them. Wait for their answer, or cancel the invitation first.';
  end if;
  insert into public.project_invitations (project_id, role_id, inviter_id, invitee_id, message) values (p_project, p_role, auth.uid(), p_invitee, msg) returning id into inv;
  insert into public.notifications (user_id, type, actor_id, project_id, detail) values (p_invitee, 'team_invite', auth.uid(), p_project, left(r.title, 80));
  return inv;
end $$;

create or replace function public.respond_to_invitation(p_invite uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = public as $$
declare i public.project_invitations; p public.projects; r public.project_roles; who text;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into i from public.project_invitations where id = p_invite for update;
  if not found or i.invitee_id <> auth.uid() then raise exception 'Invitation not found'; end if;
  if i.status <> 'pending' then raise exception 'This invitation is no longer open'; end if;
  if i.created_at < now() - interval '7 days' then raise exception 'This invitation expired after 7 days. Ask the founder to invite you again.'; end if;
  if not p_accept then
    update public.project_invitations set status = 'declined', decided_at = now() where id = p_invite;
    return;
  end if;
  select * into p from public.projects where id = i.project_id;
  if p.archived_at is not null or p.shipped_at is not null or p.published_at is null then raise exception 'This project isn’t taking new teammates'; end if;
  select * into r from public.project_roles where id = i.role_id for update;   -- the seat: a simultaneous acceptance waits here
  if not found or r.filled or exists (select 1 from public.applications x where x.role_id = i.role_id and x.status = 'accepted') then
    raise exception 'This role was filled in the meantime. Ask the founder about another one.';
  end if;
  if exists (select 1 from public.project_members where project_id = i.project_id and user_id = auth.uid()) then raise exception 'You are already on this team'; end if;
  update public.project_invitations set status = 'accepted', decided_at = now() where id = p_invite;
  update public.project_roles set filled = true where id = r.id;
  insert into public.project_members (project_id, user_id, role_title) values (i.project_id, auth.uid(), coalesce(r.title, 'Member')) on conflict do nothing;
  select coalesce(nullif(name, ''), handle) into who from public.profiles where id = auth.uid();
  insert into public.messages (project_id, kind, body) values (i.project_id, 'system', '👋 ' || who || ' joined as ' || coalesce(r.title, 'a teammate') || '. Say hi!');
  insert into public.notifications (user_id, type, actor_id, project_id, detail) values (i.inviter_id, 'invite_accepted', auth.uid(), i.project_id, left(r.title, 80));
  update public.projects set last_activity_at = now() where id = i.project_id;
end $$;

create or replace function public.cancel_invitation(p_invite uuid) returns void
language plpgsql security definer set search_path = public as $$
declare i public.project_invitations;
begin
  select * into i from public.project_invitations where id = p_invite for update;
  if not found or not public.owns_project(i.project_id) then raise exception 'Invitation not found'; end if;
  if i.status <> 'pending' then raise exception 'This invitation is no longer open'; end if;
  update public.project_invitations set status = 'cancelled', decided_at = now() where id = p_invite;
end $$;

revoke all on function public.invite_to_project(uuid, uuid, uuid, text) from public, anon;
revoke all on function public.respond_to_invitation(uuid, boolean) from public, anon;
revoke all on function public.cancel_invitation(uuid) from public, anon;
grant execute on function public.invite_to_project(uuid, uuid, uuid, text) to authenticated;
grant execute on function public.respond_to_invitation(uuid, boolean) to authenticated;
grant execute on function public.cancel_invitation(uuid) to authenticated;
