-- 044 · GitHub-verified proof of work
-- People connect GitHub through OAuth (Supabase identity linking). The `github-verify` Edge Function then checks a
-- Completed check-in's GitHub link against GitHub itself: the pull request or commit must exist, be in the project's
-- repo, be authored by the GitHub account this person proved they own, and be made after they joined. Results are
-- written only by the server. `github-activity` keeps per-member counts of real PRs and commits in the project repo.
-- Teammate acknowledgement stays; GitHub verification is an extra, optional signal. Safe to re-run.

-- ═════════ 1. Linked GitHub accounts (proven by OAuth, never typed in) ═════════
create table if not exists public.github_accounts (
  user_id   uuid primary key references public.profiles (id) on delete cascade,
  github_id bigint not null unique,
  login     text not null,
  linked_at timestamptz not null default now()
);
alter table public.github_accounts enable row level security;
drop policy if exists "github accounts readable" on public.github_accounts;
create policy "github accounts readable" on public.github_accounts for select to authenticated using (true);
revoke insert, update, delete on public.github_accounts from anon, authenticated;

-- Copies the caller's GitHub identity (created by Supabase when they authorised GitHub) into github_accounts.
create or replace function public.sync_github_identity() returns text
language plpgsql security definer set search_path = public as $$
declare i record; gid bigint; glogin text;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into i from auth.identities where user_id = auth.uid() and provider = 'github' order by created_at desc limit 1;
  if not found then
    delete from public.github_accounts where user_id = auth.uid();
    return null;
  end if;
  gid := (i.provider_id)::bigint;
  glogin := coalesce(i.identity_data ->> 'user_name', i.identity_data ->> 'preferred_username', i.identity_data ->> 'nickname');
  if glogin is null then raise exception 'GitHub didn’t return a username'; end if;
  insert into public.github_accounts (user_id, github_id, login) values (auth.uid(), gid, glogin)
  on conflict (user_id) do update set github_id = excluded.github_id, login = excluded.login, linked_at = now();
  -- The profile's GitHub field now shows the proven account.
  update public.profiles set github = glogin where id = auth.uid();
  return glogin;
end $$;
revoke all on function public.sync_github_identity() from public, anon;
grant execute on function public.sync_github_identity() to authenticated;

create or replace function public.unlink_github_account() returns void
language sql security definer set search_path = public as $$ delete from public.github_accounts where user_id = auth.uid() $$;
revoke all on function public.unlink_github_account() from public, anon;
grant execute on function public.unlink_github_account() to authenticated;

-- ═════════ 2. The verdict on each check-in's link ═════════
alter table public.pulse_checkins add column if not exists github_status     text;
alter table public.pulse_checkins add column if not exists github_login      text;
alter table public.pulse_checkins add column if not exists github_merged     boolean;
alter table public.pulse_checkins add column if not exists github_checked_at timestamptz;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'pulse_github_status_known') then
    alter table public.pulse_checkins add constraint pulse_github_status_known check (github_status is null or github_status in (
      'verified',          -- exists, right repo, authored by this person's linked account, after they joined
      'author_mismatch',   -- someone else's PR or commit
      'wrong_repo',        -- not the project's repository
      'before_join',       -- made before this person joined the team
      'claimed_elsewhere', -- already verified for someone else
      'unlinked',          -- this person hasn't connected GitHub
      'not_github',        -- the link isn't a GitHub PR or commit
      'not_found',         -- GitHub says it doesn't exist (or is private to us)
      'error'));           -- GitHub couldn't be reached; try again later
  end if;
end $$;
-- Changing the link clears the old verdict.
create or replace function public.reset_github_check() returns trigger language plpgsql set search_path = public as $$
begin
  if new.proof_url is distinct from old.proof_url then
    new.github_status := null; new.github_login := null; new.github_merged := null; new.github_checked_at := null;
  end if;
  return new;
end $$;
drop trigger if exists reset_github_check on public.pulse_checkins;
create trigger reset_github_check before update on public.pulse_checkins for each row execute function public.reset_github_check();

-- Everything the verifier needs about one check-in, after confirming the caller may ask (author or a reviewer).
create or replace function public.github_check_context(p_checkin uuid, p_caller uuid)
returns table (checkin_id uuid, user_id uuid, project_id uuid, proof_url text, joined_at timestamptz, repo_url text, github_id bigint, login text, allowed boolean)
language sql stable security definer set search_path = public as $$
  select c.id, c.user_id, c.project_id, c.proof_url, m.joined_at, p.github_url, g.github_id, g.login,
         (p_caller = c.user_id or public._can_review(c.project_id, p_caller))
  from public.pulse_checkins c
  join public.projects p on p.id = c.project_id
  left join public.project_members m on m.project_id = c.project_id and m.user_id = c.user_id
  left join public.github_accounts g on g.user_id = c.user_id
  where c.id = p_checkin
$$;

-- Records a verdict. "Verified" is downgraded if the same PR/commit was already verified for someone else.
create or replace function public.record_github_check(p_checkin uuid, p_status text, p_login text default null, p_merged boolean default null, p_canonical text default null)
returns text language plpgsql security definer set search_path = public as $$
declare st text := p_status; me uuid;
begin
  select user_id into me from public.pulse_checkins where id = p_checkin;
  if not found then raise exception 'Check-in not found'; end if;
  if st = 'verified' and p_canonical is not null and exists (
    select 1 from public.pulse_checkins o
    where o.id <> p_checkin and o.user_id <> me and o.github_status = 'verified'
      and public.github_canonical(o.proof_url) = p_canonical) then
    st := 'claimed_elsewhere';
  end if;
  update public.pulse_checkins set github_status = st, github_login = p_login, github_merged = p_merged, github_checked_at = now() where id = p_checkin;
  return st;
end $$;

-- owner/repo/pull/123 or owner/repo/commit/<sha>, lower-cased; null for anything else.
create or replace function public.github_canonical(p_url text) returns text
language sql immutable set search_path = public as $$
  select case when m is null then null else lower(m[1] || '/' || m[2] || '/' || m[3] || '/' || m[4]) end
  from (select regexp_match(coalesce(p_url, ''), '^https?://(?:www\.)?github\.com/([^/\s]+)/([^/\s]+)/(pull|commit)/([0-9a-fA-F]+)', 'i') as m) x
$$;

-- ═════════ 3. Real GitHub activity per member, per project ═════════
create table if not exists public.github_activity (
  project_id  uuid not null references public.projects (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  login       text not null,
  prs_opened  int not null default 0,
  prs_merged  int not null default 0,
  commits     int not null default 0,
  last_pr_url text,
  synced_at   timestamptz not null default now(),
  primary key (project_id, user_id)
);
alter table public.github_activity enable row level security;
drop policy if exists "github activity members" on public.github_activity;
create policy "github activity members" on public.github_activity for select to authenticated
  using (exists (select 1 from public.project_members m where m.project_id = github_activity.project_id and m.user_id = auth.uid())
         or exists (select 1 from public.projects p where p.id = github_activity.project_id and p.shipped_at is not null));
revoke insert, update, delete on public.github_activity from anon, authenticated;

create or replace function public.github_activity_context(p_project uuid, p_caller uuid)
returns table (repo_url text, user_id uuid, github_id bigint, login text, joined_at timestamptz, allowed boolean)
language sql stable security definer set search_path = public as $$
  select p.github_url, m.user_id, g.github_id, g.login, m.joined_at, public.is_project_member_of(p_project, p_caller)
  from public.projects p join public.project_members m on m.project_id = p.id join public.github_accounts g on g.user_id = m.user_id
  where p.id = p_project
$$;

create or replace function public.record_github_activity(p_project uuid, p_user uuid, p_login text, p_opened int, p_merged int, p_commits int, p_last text)
returns void language sql security definer set search_path = public as $$
  insert into public.github_activity (project_id, user_id, login, prs_opened, prs_merged, commits, last_pr_url)
  values (p_project, p_user, p_login, greatest(p_opened, 0), greatest(p_merged, 0), greatest(p_commits, 0), p_last)
  on conflict (project_id, user_id) do update set login = excluded.login, prs_opened = excluded.prs_opened, prs_merged = excluded.prs_merged,
    commits = excluded.commits, last_pr_url = excluded.last_pr_url, synced_at = now()
$$;

-- Server-only: the Edge Functions call these with the service role.
revoke all on function public.github_check_context(uuid, uuid), public.record_github_check(uuid, text, text, boolean, text),
  public.github_activity_context(uuid, uuid), public.record_github_activity(uuid, uuid, text, int, int, int, text) from public, anon, authenticated;

-- ═════════ 4. Showing it ═════════
-- Per member of a shipped project (or to its team): proven GitHub account, how many acknowledged contributions are also
-- GitHub-verified, and their real PR/commit counts.
create or replace function public.project_github_summary(p_project uuid)
returns table (user_id uuid, login text, verified_contributions int, prs_merged int, commits int)
language sql stable security definer set search_path = public as $$
  select m.user_id, g.login,
         (select count(*)::int from public.pulse_checkins c where c.project_id = p_project and c.user_id = m.user_id and c.github_status = 'verified'
            and (c.review_status = 'acknowledged' or public.is_project_member_of(p_project, auth.uid()))),
         coalesce(a.prs_merged, 0), coalesce(a.commits, 0)
  from public.project_members m
  left join public.github_accounts g on g.user_id = m.user_id
  left join public.github_activity a on a.project_id = m.project_id and a.user_id = m.user_id
  where m.project_id = p_project
    and (public.is_project_member_of(p_project, auth.uid()) or exists (select 1 from public.projects p where p.id = p_project and p.shipped_at is not null))
$$;
revoke all on function public.project_github_summary(uuid) from public, anon;
grant execute on function public.project_github_summary(uuid) to authenticated;
