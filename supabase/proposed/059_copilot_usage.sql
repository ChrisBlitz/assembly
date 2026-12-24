-- 059: a record of every Project Copilot call, so the server can enforce a per-person daily limit and a monthly spending cap.
-- Written and read only by the `copilot` Edge Function (service role). Nobody can read or write it from the app.
-- It holds no prompt text and no plan: only who, when, which kind of call, tokens used and the estimated cost.
-- Deleted with the account (cascade). Roll back: drop table public.copilot_usage;
create table if not exists public.copilot_usage (
  id             bigint generated always as identity primary key,
  user_id        uuid not null references public.profiles (id) on delete cascade,
  kind           text not null check (kind in ('draft', 'revise')),
  ok             boolean not null,
  input_tokens   int not null default 0,
  output_tokens  int not null default 0,
  cost_usd       numeric(10, 6) not null default 0,
  model          text,
  created_at     timestamptz not null default now()
);
create index if not exists copilot_usage_user_recent on public.copilot_usage (user_id, created_at desc);
create index if not exists copilot_usage_recent on public.copilot_usage (created_at desc);
alter table public.copilot_usage enable row level security;
revoke all on public.copilot_usage from anon, authenticated;
