-- 043 · Server-side project search
-- Postgres full-text search (weighted: name > pitch, category, stack, roles > description), prefix matching while you
-- type, accent-insensitive, and pg_trgm similarity so a typo still finds the project. Kept current by triggers.
-- Safe to re-run.

create extension if not exists pg_trgm with schema extensions;
create extension if not exists unaccent with schema extensions;

create table if not exists public.project_search (
  project_id uuid primary key references public.projects (id) on delete cascade,
  doc        tsvector not null,
  words      text not null,          -- lower-cased, unaccented name + stack + roles, for typo matching
  updated_at timestamptz not null default now()
);
create index if not exists project_search_doc on public.project_search using gin (doc);
create index if not exists project_search_words on public.project_search using gin (words extensions.gin_trgm_ops);

alter table public.project_search enable row level security;
drop policy if exists "search readable" on public.project_search;
create policy "search readable" on public.project_search for select to authenticated using (true);
revoke insert, update, delete on public.project_search from anon, authenticated;

create or replace function public.search_norm(t text) returns text
language sql stable set search_path = public, extensions as $$ select lower(extensions.unaccent(coalesce(t, ''))) $$;
revoke all on function public.search_norm(text) from public, anon;
grant execute on function public.search_norm(text) to authenticated;

create or replace function public._index_project(p_project uuid) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare p public.projects; roles text; skills text;
begin
  select * into p from public.projects where id = p_project;
  if not found then delete from public.project_search where project_id = p_project; return; end if;
  select coalesce(string_agg(r.title, ' '), ''), coalesce(string_agg(array_to_string(r.skills, ' '), ' '), '')
    into roles, skills from public.project_roles r where r.project_id = p.id and not r.filled;
  insert into public.project_search (project_id, doc, words) values (p.id,
      setweight(to_tsvector('simple', public.search_norm(p.name)), 'A')
   || setweight(to_tsvector('simple', public.search_norm(p.tagline || ' ' || p.category::text || ' ' || array_to_string(p.tech_stack, ' ') || ' ' || roles || ' ' || skills)), 'B')
   || setweight(to_tsvector('simple', public.search_norm(p.description)), 'C'),
      public.search_norm(p.name || ' ' || array_to_string(p.tech_stack, ' ') || ' ' || roles || ' ' || p.category::text))
  on conflict (project_id) do update set doc = excluded.doc, words = excluded.words, updated_at = now();
end $$;
revoke all on function public._index_project(uuid) from public, anon, authenticated;

create or replace function public.reindex_project_search() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'projects' then
    if tg_op = 'DELETE' then return old; end if;
    perform public._index_project(new.id);
  else
    perform public._index_project(coalesce(new.project_id, old.project_id));
  end if;
  return coalesce(new, old);
end $$;
drop trigger if exists reindex_search_projects on public.projects;
create trigger reindex_search_projects after insert or update of name, tagline, description, category, tech_stack on public.projects
  for each row execute function public.reindex_project_search();
drop trigger if exists reindex_search_roles on public.project_roles;
create trigger reindex_search_roles after insert or update or delete on public.project_roles
  for each row execute function public.reindex_project_search();

-- Index everything that exists today.
do $$ declare r record; begin for r in select id from public.projects loop perform public._index_project(r.id); end loop; end $$;

-- ═════════ The search ═════════
-- Ranked: full-text match (with prefixes on every word) first, weighted by where the words appear, plus trigram
-- similarity so "reactt" or "supbase" still lands. Filters run in the same query; paged with limit/offset.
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
    order by rank desc, p.created_at desc
    limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0);
end $$;
revoke all on function public.search_projects(text, text[], boolean, boolean, int, int) from public, anon;
grant execute on function public.search_projects(text, text[], boolean, boolean, int, int) to authenticated;
