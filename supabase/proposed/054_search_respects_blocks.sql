-- PROPOSED migration 054 (verification finding SE4). NOT applied to Preview or Production.
--
-- Problem: the app hides the projects of people YOU have blocked (it filters on the client, from your own block list), but the server
-- search function search_projects() (migration 043) returns every project that matches, blocked owners included. Two ways of finding
-- projects therefore disagree about your own blocks.
--
-- Fix (one direction, matching the app): add ONE condition to the search query: leave out a project whose owner the CALLER has blocked:
--       and not exists (select 1 from public.user_blocks b where b.blocker_id = auth.uid() and b.blocked_id = p.owner_id)
-- Only the person who made the block stops seeing the blocked person's projects. The blocked person keeps seeing the blocker's projects,
-- exactly as Discover does today, so a block is never revealed through search. Nothing else changes: same name, arguments, return
-- type, ranking, filters, paging and permissions (signed-in only; signed-out and the public role still cannot run it).
-- Row-level security is NOT changed: the function runs as the caller (security invoker) and so can read only the caller's own block rows
-- ("blocks read own"), which is all it needs; projects stay readable exactly as before.
--
-- Roll back: re-run the search_projects definition from supabase/migrations/043_search.sql. Safe to re-run.
create or replace function public.search_projects(
  q text, p_categories text[] default null, p_remote boolean default null, p_open_only boolean default false,
  p_limit int default 30, p_offset int default 0)
returns table (project_id uuid, rank real)
language plpgsql stable security invoker set search_path = public, extensions as $$
declare
  clean text := public.search_norm(left(coalesce(q, ''), 200));
  words text[];
  tsq tsquery;
begin
  words := array(select w from regexp_split_to_table(regexp_replace(clean, '[^a-z0-9+#. ]', ' ', 'g'), '\s+') w where length(w) > 0 limit 8);
  if coalesce(array_length(words, 1), 0) = 0 then return; end if;
  -- every word must match, each as a prefix ("reac" → react)
  tsq := to_tsquery('simple', array_to_string(array(select quote_literal(w) || ':*' from unnest(words) w), ' & '));
  -- typo matching uses the trigram index through the <% operator, at this threshold (this transaction only)
  perform set_config('pg_trgm.word_similarity_threshold', '0.45', true);
  return query
    select s.project_id,
           (ts_rank_cd(s.doc, tsq, 1) * 2 + extensions.word_similarity(clean, s.words))::real as rank
    from public.project_search s
    join public.projects p on p.id = s.project_id
    where (s.doc @@ tsq or clean operator(extensions.<%) s.words)
      and (p_categories is null or p.category::text = any (p_categories))
      and (p_remote is null or p.is_remote = p_remote)
      and (not p_open_only or (p.recruiting and p.lifecycle = 'active' and exists (select 1 from public.project_roles r where r.project_id = p.id and not r.filled)))
      and not exists (select 1 from public.user_blocks b where b.blocker_id = auth.uid() and b.blocked_id = p.owner_id)   -- the only change: projects of people you blocked
    order by rank desc, p.created_at desc
    limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0);
end $$;
revoke all on function public.search_projects(text, text[], boolean, boolean, int, int) from public, anon;
grant execute on function public.search_projects(text, text[], boolean, boolean, int, int) to authenticated;
