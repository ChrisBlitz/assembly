-- 042 · Semantic matching with pgvector
-- Every project and profile gets a 384-dimension embedding (Supabase's built-in gte-small model, computed by the
-- `embed` Edge Function). Embeddings live in their own tables so the app never downloads them; similarity comes back
-- through two functions. A text fingerprint tells the embedder what is new or changed. Safe to re-run.

create extension if not exists vector with schema extensions;

create table if not exists public.project_embeddings (
  project_id  uuid primary key references public.projects (id) on delete cascade,
  embedding   extensions.vector(384) not null,
  source_hash text not null,
  model       text not null default 'gte-small',
  updated_at  timestamptz not null default now()
);
create table if not exists public.profile_embeddings (
  user_id     uuid primary key references public.profiles (id) on delete cascade,
  embedding   extensions.vector(384) not null,
  source_hash text not null,
  model       text not null default 'gte-small',
  updated_at  timestamptz not null default now()
);
-- Approximate nearest-neighbour index for "teammates for this project" and future server-side ranking.
create index if not exists project_embeddings_hnsw on public.project_embeddings using hnsw (embedding extensions.vector_cosine_ops);
create index if not exists profile_embeddings_hnsw on public.profile_embeddings using hnsw (embedding extensions.vector_cosine_ops);

-- No policies: nobody reads or writes these tables through the API. Only the functions below and the service role do.
alter table public.project_embeddings enable row level security;
alter table public.profile_embeddings enable row level security;
revoke all on public.project_embeddings, public.profile_embeddings from anon, authenticated;

-- ═════════ The text that gets embedded ═════════
create or replace function public.project_embed_text(p_project uuid) returns text
language sql stable security definer set search_path = public as $$
  select concat_ws(E'\n', p.name, p.tagline, p.category::text, p.description,
                   'Built with: ' || nullif(array_to_string(p.tech_stack, ', '), ''),
                   'Roles: ' || (select string_agg(r.title || ' (' || array_to_string(r.skills, ', ') || ')', '; ' order by r.title)
                                 from public.project_roles r where r.project_id = p.id and not r.filled))
  from public.projects p where p.id = p_project
$$;
create or replace function public.profile_embed_text(p_user uuid) returns text
language sql stable security definer set search_path = public as $$
  select concat_ws(E'\n', nullif(btrim(p.headline), ''), nullif(btrim(p.bio), ''),
                   'Skills: ' || nullif(array_to_string(p.skills, ', '), ''),
                   'Interested in: ' || nullif(array_to_string(p.interests, ', '), ''))
  from public.profiles p where p.id = p_user
$$;

-- What needs (re-)embedding: missing, or the text changed since. For the embedder only.
create or replace function public.embedding_backlog(p_limit int default 50)
returns table (kind text, id uuid, body text, source_hash text)
language sql stable security definer set search_path = public as $$
  (select 'project', p.id, t.body, md5(t.body)
   from public.projects p cross join lateral (select public.project_embed_text(p.id) as body) t
   left join public.project_embeddings e on e.project_id = p.id
   where coalesce(btrim(t.body), '') <> '' and (e.project_id is null or e.source_hash <> md5(t.body))
   limit p_limit)
  union all
  (select 'profile', p.id, t.body, md5(t.body)
   from public.profiles p cross join lateral (select public.profile_embed_text(p.id) as body) t
   left join public.profile_embeddings e on e.user_id = p.id
   where coalesce(btrim(t.body), '') <> '' and (e.user_id is null or e.source_hash <> md5(t.body))
   limit p_limit)
$$;

-- The current text and fingerprint of one row (for refreshing it right after an edit).
create or replace function public.embedding_source(p_kind text, p_id uuid)
returns table (body text, source_hash text)
language sql stable security definer set search_path = public as $$
  select t.body, md5(t.body) from (select case p_kind when 'project' then public.project_embed_text(p_id) when 'profile' then public.profile_embed_text(p_id) end as body) t
  where coalesce(btrim(t.body), '') <> ''
$$;

create or replace function public.store_embedding(p_kind text, p_id uuid, p_embedding text, p_hash text, p_model text default 'gte-small')
returns void language plpgsql security definer set search_path = public, extensions as $$
begin
  if p_kind = 'project' then
    insert into public.project_embeddings (project_id, embedding, source_hash, model) values (p_id, p_embedding::extensions.vector, p_hash, p_model)
    on conflict (project_id) do update set embedding = excluded.embedding, source_hash = excluded.source_hash, model = excluded.model, updated_at = now();
  elsif p_kind = 'profile' then
    insert into public.profile_embeddings (user_id, embedding, source_hash, model) values (p_id, p_embedding::extensions.vector, p_hash, p_model)
    on conflict (user_id) do update set embedding = excluded.embedding, source_hash = excluded.source_hash, model = excluded.model, updated_at = now();
  else raise exception 'Unknown kind %', p_kind; end if;
end $$;

revoke all on function public.project_embed_text(uuid), public.profile_embed_text(uuid), public.embedding_backlog(int), public.embedding_source(text, uuid),
  public.store_embedding(text, uuid, text, text, text) from public, anon, authenticated;

-- ═════════ Reading similarity ═════════
-- Your profile against every project with an embedding: 0 (unrelated) to 1 (same meaning).
create or replace function public.my_project_affinity()
returns table (project_id uuid, similarity real)
language sql stable security definer set search_path = public, extensions as $$
  select e.project_id, greatest(0, 1 - (e.embedding <=> me.embedding))::real
  from public.profile_embeddings me join public.project_embeddings e on true
  where me.user_id = auth.uid()
$$;

-- For a project's owner: the closest people who aren't on the team yet (feeds "suggested teammates").
create or replace function public.teammate_affinity(p_project uuid, p_limit int default 30)
returns table (user_id uuid, similarity real)
language sql stable security definer set search_path = public, extensions as $$
  select pe.user_id, greatest(0, 1 - (pe.embedding <=> pr.embedding))::real
  from public.project_embeddings pr join public.profile_embeddings pe on true
  where pr.project_id = p_project
    and exists (select 1 from public.projects p where p.id = p_project and p.owner_id = auth.uid())
    and not exists (select 1 from public.project_members m where m.project_id = p_project and m.user_id = pe.user_id)
  order by pr.embedding <=> pe.embedding
  limit least(greatest(p_limit, 1), 100)
$$;
revoke all on function public.my_project_affinity(), public.teammate_affinity(uuid, int) from public, anon;
grant execute on function public.my_project_affinity(), public.teammate_affinity(uuid, int) to authenticated;

-- An owner (or the person) asking the embedder to refresh one row now, instead of waiting for the sweep.
create or replace function public.can_request_embedding(p_kind text, p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select case p_kind when 'profile' then p_id = auth.uid()
                     when 'project' then exists (select 1 from public.projects p where p.id = p_id and p.owner_id = auth.uid())
                     else false end
$$;
revoke all on function public.can_request_embedding(text, uuid) from public, anon;
grant execute on function public.can_request_embedding(text, uuid) to authenticated;
