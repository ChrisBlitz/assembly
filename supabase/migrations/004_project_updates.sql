-- Project updates v2: any team member (owner + accepted members) can post.
-- Run in SQL Editor after 001–003.

-- Updates are now plain text posts; a title is optional.
alter table public.project_updates alter column title drop not null;
alter table public.project_updates alter column title set default '';
alter table public.project_updates alter column author_id set default auth.uid();

alter table public.project_updates
  add constraint project_updates_body_length check (char_length(btrim(body)) between 1 and 2000);

-- Owner OR team member.
create or replace function public.is_project_member(pid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.projects where id = pid and owner_id = auth.uid())
      or exists (select 1 from public.project_members where project_id = pid and user_id = auth.uid());
$$;

-- Replace the owner-only write policy.
drop policy if exists "updates owner" on public.project_updates;

create policy "updates post as member" on public.project_updates for insert to authenticated
  with check (public.is_project_member(project_id) and author_id = auth.uid());

-- Authors can edit their own post; owners can moderate (delete) any post on their project.
create policy "updates edit own" on public.project_updates for update to authenticated
  using (author_id = auth.uid()) with check (author_id = auth.uid());

create policy "updates delete own or owner" on public.project_updates for delete to authenticated
  using (author_id = auth.uid() or public.owns_project(project_id));
