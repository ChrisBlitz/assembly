-- 024: The project blueprint. A project is posted with a structured plan, not a vague pitch.
--   title ≤ 60 characters · pitch ≤ 140 · problem and solution ≤ 300 words · what is in V1 and what is out of scope
--   Figma and Discord links (GitHub already exists) · a sprint end date at most 30 days after the project is posted
--   at most 4 roles per project
-- Safe to re-run. Existing projects are never rejected for being older than these rules: each limit is only checked when
-- that field is created or changed.

alter table public.projects
  add column if not exists mvp_in         text not null default '',
  add column if not exists mvp_out        text not null default '',
  add column if not exists figma_url      text,
  add column if not exists discord_url    text,
  add column if not exists sprint_ends_on date;

do $$ begin
  alter table public.projects add constraint projects_mvp_len check (char_length(mvp_in) <= 600 and char_length(mvp_out) <= 600);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.projects add constraint projects_tool_links check (
    (figma_url   is null or (figma_url   ~* '^https://' and char_length(figma_url)   <= 300)) and
    (discord_url is null or (discord_url ~* '^https://' and char_length(discord_url) <= 300)));
exception when duplicate_object then null; end $$;

create or replace function public.guard_project_blueprint() returns trigger language plpgsql as $$
declare words int;
begin
  if tg_op = 'INSERT' or new.name is distinct from old.name then
    if char_length(btrim(new.name)) > 60 then raise exception 'The title can be up to 60 characters'; end if;
  end if;
  if tg_op = 'INSERT' or new.tagline is distinct from old.tagline then
    if char_length(btrim(new.tagline)) > 140 then raise exception 'The one-line pitch can be up to 140 characters'; end if;
  end if;
  if tg_op = 'INSERT' or new.description is distinct from old.description then
    words := coalesce(array_length(regexp_split_to_array(btrim(new.description, E' \t\r\n'), '\s+'), 1), 0);
    if btrim(new.description, E' \t\r\n') = '' then words := 0; end if;
    if words > 300 then raise exception 'The problem and solution can be up to 300 words'; end if;
  end if;
  if new.sprint_ends_on is not null and (tg_op = 'INSERT' or new.sprint_ends_on is distinct from old.sprint_ends_on) then
    if new.sprint_ends_on < new.created_at::date then raise exception 'The sprint cannot end in the past'; end if;
    if new.sprint_ends_on > new.created_at::date + 30 then raise exception 'A sprint can run at most 30 days'; end if;
  end if;
  return new;
end $$;
drop trigger if exists a_guard_project_blueprint on public.projects;
create trigger a_guard_project_blueprint before insert or update on public.projects for each row execute function public.guard_project_blueprint();

create or replace function public.limit_project_roles() returns trigger language plpgsql as $$
begin
  if (select count(*) from public.project_roles where project_id = new.project_id) >= 4 then raise exception 'A project can have up to 4 roles'; end if;
  return new;
end $$;
drop trigger if exists a_limit_project_roles on public.project_roles;
create trigger a_limit_project_roles before insert on public.project_roles for each row execute function public.limit_project_roles();

notify pgrst, 'reload schema';
