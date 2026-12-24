-- 014 · Task priority, blocked flag and milestone links. Additive only: existing rows and policies are untouched.
alter table public.tasks
  add column if not exists priority       text    not null default 'normal' check (priority in ('low', 'normal', 'high')),
  add column if not exists blocked        boolean not null default false,
  add column if not exists blocked_reason text    not null default '' check (char_length(blocked_reason) <= 200),
  add column if not exists milestone_id   uuid    references public.milestones (id) on delete set null;

create index if not exists tasks_milestone_idx on public.tasks (milestone_id);
notify pgrst, 'reload schema';
