-- 038: Fixes from the security and trust audit. Safe to re-run. Run after 037.
--   1. Membership dates are the server's: a founder can no longer backdate (or move forward) when someone joined or was reinstated.
--      Those dates decide who may review contributions, what counts as a missed check-in, and badge eligibility.
--   2. The Verified Builder badge needs at least a week on the team as well as acknowledged work, so someone who joins days before
--      shipping can't collect it with one trivial link. One acknowledged contribution is still enough: no check-in quotas.
--   3. The public showcase says who acknowledged each accomplishment (transparency is the main defence against friends vouching
--      for each other), and when.
--   4. Indexes for the new member-only lists.

do $$ begin
  if to_regclass('public.project_events') is null then raise exception 'Run 037_journey.sql first.'; end if;
end $$;

-- ═════════ 1. Membership dates can't be edited through the API ═════════
-- The founder may still rename someone's role. Joining, leaving, removing and reinstating go through their own functions.
create or replace function public.guard_member_fields() returns trigger language plpgsql as $$
begin
  if current_user in ('authenticated', 'anon') then
    if new.project_id is distinct from old.project_id or new.user_id is distinct from old.user_id then raise exception 'Membership can’t be moved'; end if;
    if new.joined_at is distinct from old.joined_at or new.reinstated_at is distinct from old.reinstated_at then
      raise exception 'Join and reinstatement dates are set by Assembly';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists a_guard_member_fields on public.project_members;
create trigger a_guard_member_fields before update on public.project_members for each row execute function public.guard_member_fields();

-- ═════════ 2. The badge: a week on the team, and acknowledged work ═════════
create or replace function public._badge_eligible(p_project uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.project_members m where m.project_id = p_project and m.user_id = p_user and m.joined_at <= now() - interval '7 days')
     and exists (select 1 from public.contributions c where c.project_id = p_project and c.user_id = p_user and c.left_at is null)
     and exists (select 1 from public.pulse_checkins k where k.project_id = p_project and k.user_id = p_user and k.status = 'completed'
                    and k.review_status = 'acknowledged' and k.reviewed_by is distinct from p_user
                    and k.proof_url is not null and btrim(k.summary, E' \t\r\n') <> '')
$$;
revoke all on function public._badge_eligible(uuid, uuid) from public, anon, authenticated;

-- ═════════ 3. The showcase names who acknowledged each accomplishment ═════════
create or replace function public.project_showcase(p_project uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when p.shipped_at is null then null else jsonb_build_object(
    'members', coalesce((
      select jsonb_agg(jsonb_build_object(
        'user_id', m.user_id,
        'role', m.role_title,
        'is_owner', m.user_id = p.owner_id,
        'badge', exists (select 1 from public.badges b where b.project_id = p.id and b.user_id = m.user_id),
        'milestones', coalesce((select jsonb_agg(ms.title order by ms.position) from public.milestones ms where ms.project_id = p.id and ms.assignee_id = m.user_id and ms.done), '[]'::jsonb),
        'tasks_done', (select count(*)::int from public.tasks t where t.project_id = p.id and t.assignee_id = m.user_id and t.status = 'done'),
        'accomplishments', coalesce((
          select jsonb_agg(jsonb_build_object('summary', k.summary, 'my_part', k.my_part, 'url', k.proof_url, 'evidence', k.evidence_type, 'at', k.created_at,
                                              'acknowledged_by', k.reviewed_by, 'acknowledged_at', k.reviewed_at) order by k.created_at)
            from public.pulse_checkins k
           where k.project_id = p.id and k.user_id = m.user_id and k.status = 'completed' and k.review_status = 'acknowledged'), '[]'::jsonb)
      ) order by (m.user_id = p.owner_id) desc, m.joined_at)
        from public.project_members m where m.project_id = p.id), '[]'::jsonb)
  ) end
  from public.projects p where p.id = p_project
$$;
revoke all on function public.project_showcase(uuid) from public, anon;
grant execute on function public.project_showcase(uuid) to authenticated;

-- ═════════ 4. Indexes ═════════
create index if not exists update_replies_project_idx on public.update_replies (project_id, created_at);
create index if not exists task_comments_project_idx on public.task_comments (project_id);
create index if not exists project_members_user_idx on public.project_members (user_id);

notify pgrst, 'reload schema';
