-- 045 · Live messaging
-- 1:1 direct messages get read receipts and a conversation list; every message (direct or team) can carry a
-- client-generated id so a retry after a dropped connection never posts twice; the team discussion tables are
-- published for realtime. Safe to re-run.

-- ═════════ 1. Idempotent sends ═════════
alter table public.direct_messages add column if not exists client_id uuid;
alter table public.direct_messages add column if not exists read_at timestamptz;
alter table public.messages add column if not exists client_id uuid;
create unique index if not exists direct_messages_client_once on public.direct_messages (sender_id, client_id) where client_id is not null;
create unique index if not exists messages_client_once on public.messages (sender_id, client_id) where client_id is not null;
-- Fast "conversation between two people", newest first.
create index if not exists direct_messages_pair on public.direct_messages (least(sender_id, recipient_id), greatest(sender_id, recipient_id), created_at desc);
create index if not exists direct_messages_unread on public.direct_messages (recipient_id) where read_at is null;

-- read_at is set only by mark_conversation_read, and only on messages sent to you.
create or replace function public.guard_direct_message() returns trigger language plpgsql set search_path = public as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then new.read_at := null; new.created_at := now(); end if;
  end if;
  return new;
end $$;
drop trigger if exists guard_direct_message on public.direct_messages;
create trigger guard_direct_message before insert on public.direct_messages for each row execute function public.guard_direct_message();

create or replace function public.mark_conversation_read(p_other uuid) returns int
language sql security definer set search_path = public as $$
  with u as (
    update public.direct_messages set read_at = now()
    where recipient_id = auth.uid() and sender_id = p_other and read_at is null returning 1)
  select count(*)::int from u
$$;
revoke all on function public.mark_conversation_read(uuid) from public, anon;
grant execute on function public.mark_conversation_read(uuid) to authenticated;

-- ═════════ 2. The conversation list ═════════
create or replace function public.my_conversations()
returns table (other_id uuid, last_body text, last_at timestamptz, last_from_me boolean, unread int, can_reply boolean)
language sql stable security definer set search_path = public as $$
  with mine as (
    select case when d.sender_id = auth.uid() then d.recipient_id else d.sender_id end as other_id, d.*
    from public.direct_messages d where d.sender_id = auth.uid() or d.recipient_id = auth.uid()
  ), last as (
    select distinct on (other_id) other_id, body, created_at, sender_id = auth.uid() as from_me from mine order by other_id, created_at desc
  )
  select l.other_id, l.body, l.created_at, l.from_me,
         (select count(*)::int from mine m where m.other_id = l.other_id and m.recipient_id = auth.uid() and m.read_at is null),
         not public.is_blocked_between(auth.uid(), l.other_id)
  from last l
  where not exists (select 1 from public.user_blocks b where b.blocker_id = auth.uid() and b.blocked_id = l.other_id)
  order by l.created_at desc
$$;
revoke all on function public.my_conversations() from public, anon;
grant execute on function public.my_conversations() to authenticated;

-- ═════════ 3. Realtime for every conversation table (RLS still decides who receives what) ═════════
do $$
declare t text;
begin
  foreach t in array array['messages', 'direct_messages', 'task_comments', 'update_replies'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
-- Deletes carry the whole row, so a removed message disappears for everyone watching.
alter table public.messages replica identity full;
alter table public.direct_messages replica identity full;
