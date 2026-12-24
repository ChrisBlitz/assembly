-- PROPOSED migration 050 (Stage 3 QA finding S-L1). NOT applied to preview or production; not part of the numbered migration set yet.
-- Problem: is_blocked_between(a, b) is SECURITY DEFINER and callable by every signed-in user with ANY two ids, so one person could
--          ask "have X and Y blocked each other?" about strangers.
-- Fix:     answer truthfully only when the caller is one of the two people (or there is no caller: triggers run by the service role
--          and scheduled jobs). Anyone else gets false. Every existing call site passes auth.uid() or the applicant, so nothing changes for them.
--
-- Also (finding S-L2): the "avatars public read" and "covers public read" storage policies let ANY visitor, signed out included,
-- LIST every file in those buckets, which exposes the id of every user who has a picture. Showing a picture never needs this:
-- the buckets are public, so image addresses work without any read policy. The app only lists the signed-in person's own folder
-- (account deletion), so reading is narrowed to that.
--
-- Safe to re-run.
create or replace function public.is_blocked_between(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select (auth.uid() is null or auth.uid() in (a, b))
     and exists (select 1 from public.user_blocks where (blocker_id = a and blocked_id = b) or (blocker_id = b and blocked_id = a))
$$;
revoke all on function public.is_blocked_between(uuid, uuid) from public, anon;
grant execute on function public.is_blocked_between(uuid, uuid) to authenticated;

drop policy if exists "avatars public read" on storage.objects;
drop policy if exists "covers public read" on storage.objects;
create policy "avatars list own" on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (auth.uid())::text);
create policy "covers list own" on storage.objects for select to authenticated
  using (bucket_id = 'project-covers' and (storage.foldername(name))[1] = (auth.uid())::text);
