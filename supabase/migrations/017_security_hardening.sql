-- 017 · Security hardening from the authorization audit. Safe to re-run; run after 016.
-- Nothing here changes what the app does for honest users — it closes paths that only a hand-crafted API call could use.

-- ═════════ 1. Direct messages: recruiters get one unsolicited message, not unlimited ═════════
-- Before: anyone who owns a recruiting project could message ANY user, any number of times (a spam path).
-- Now: first contact is allowed; further messages need the other person to have replied (or a real working relationship).
create or replace function public.can_message(other uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and other <> auth.uid() and (
    exists (select 1 from public.project_members a join public.project_members b on a.project_id = b.project_id
            where a.user_id = auth.uid() and b.user_id = other)
    or exists (select 1 from public.applications ap join public.projects p on p.id = ap.project_id
               where (ap.applicant_id = auth.uid() and p.owner_id = other) or (ap.applicant_id = other and p.owner_id = auth.uid()))
    -- Recruiting owners may reach out once; after that the other person has to answer.
    or (exists (select 1 from public.projects p where p.owner_id = auth.uid() and p.recruiting and p.lifecycle = 'active')
        and not exists (select 1 from public.direct_messages d where d.sender_id = auth.uid() and d.recipient_id = other))
    -- …and anyone who got a message can reply.
    or exists (select 1 from public.direct_messages d where d.sender_id = other and d.recipient_id = auth.uid())
  );
$$;

-- ═════════ 2. Tasks: assignees must be on the team; project and author can't be rewritten ═════════
create or replace function public.guard_task() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' then
    new.project_id := old.project_id;   -- a task can't be moved to another project
    new.created_by := old.created_by;   -- or have its author changed (that would unlock "delete")
  end if;
  if new.assignee_id is not null and (tg_op = 'INSERT' or new.assignee_id is distinct from old.assignee_id) then
    if not exists (select 1 from public.project_members m where m.project_id = new.project_id and m.user_id = new.assignee_id) then
      raise exception 'Tasks can only be assigned to people on the team';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists a_guard_task on public.tasks;
create trigger a_guard_task before insert or update on public.tasks for each row execute function public.guard_task();

-- ═════════ 3. Applications: the role must belong to the project, be open, and you can't apply to a team you're on ═════════
create or replace function public.guard_application() returns trigger language plpgsql as $$
begin
  if not exists (select 1 from public.project_roles r where r.id = new.role_id and r.project_id = new.project_id and not r.filled) then
    raise exception 'That role isn’t open on this project';
  end if;
  if exists (select 1 from public.project_members m where m.project_id = new.project_id and m.user_id = new.applicant_id) then
    raise exception 'You’re already on this team';
  end if;
  return new;
end $$;
drop trigger if exists a_guard_application on public.applications;
create trigger a_guard_application before insert on public.applications for each row execute function public.guard_application();

-- ═════════ 4. Projects: "shipped" can only be set through ship_project() ═════════
-- Before: an owner could write shipped_at directly and appear in the showcase without the link requirement.
create or replace function public.guard_project_ship() returns trigger language plpgsql as $$
begin
  if current_user in ('authenticated', 'anon') then   -- direct API call; ship_project() runs as its owner and is unaffected
    new.shipped_at := old.shipped_at;
    new.shipped_note := old.shipped_note;
  end if;
  return new;
end $$;
drop trigger if exists a_guard_project_ship on public.projects;
create trigger a_guard_project_ship before update on public.projects for each row execute function public.guard_project_ship();

-- ═════════ 5. Team membership: only the join/leave/remove functions change who is on a team ═════════
-- Before: an owner could insert any user as a member with one API call, putting a "contribution" on their profile without consent.
drop policy if exists "members owner" on public.project_members;
drop policy if exists "members owner update" on public.project_members;
create policy "members owner update" on public.project_members for update to authenticated
  using (public.owns_project(project_id)) with check (public.owns_project(project_id));

-- ═════════ 6. Showcase screenshots: https URLs only ═════════
create or replace function public.set_project_screenshots(p_project uuid, p_urls text[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.owns_project(p_project) then raise exception 'Only the owner can edit the showcase'; end if;
  update public.projects set screenshots = (
    select coalesce(array_agg(u), '{}') from (select u from unnest(p_urls) u where u ~ '^https://' and char_length(u) <= 500 limit 6) s
  ) where id = p_project;
end $$;

-- ═════════ 7. RPC execute rights: signed-in users only ═════════
do $$ declare f text; begin
  foreach f in array array[
    'confirm_contribution(uuid)', 'set_contribution_summary(uuid, text)', 'set_project_screenshots(uuid, text[])',
    'record_activation(text)', 'vouch_for(uuid, uuid, text[], text)'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- ═════════ 8. Storage: only the uploader or the project owner deletes a file; size and type limits on the server ═════════
-- (Wrapped so a Supabase version difference can never stop the rest of this migration.)
do $$ begin
  drop policy if exists "pfiles delete" on storage.objects;
  create policy "pfiles delete" on storage.objects for delete to authenticated
    using (bucket_id = 'project-files' and public.is_project_member_text((storage.foldername(name))[1])
           and (coalesce(owner_id, owner::text) = auth.uid()::text
                or exists (select 1 from public.projects p where p.id::text = (storage.foldername(name))[1] and p.owner_id = auth.uid())));
exception when others then raise notice 'Could not tighten project-files delete policy: %', sqlerrm;
end $$;

do $$ begin
  update storage.buckets set file_size_limit = 15728640 where id = 'project-files';                                   -- 15 MB, matching the app
  update storage.buckets set file_size_limit = 5242880, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']
   where id in ('project-covers', 'avatars');
exception when others then raise notice 'Could not set bucket limits: %', sqlerrm;
end $$;

notify pgrst, 'reload schema';
