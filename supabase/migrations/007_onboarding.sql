-- Onboarding flag. Run in SQL Editor after 001–006.
-- Existing accounts count as onboarded; only profiles created from now on start as null.

alter table public.profiles add column if not exists onboarded_at timestamptz;

update public.profiles set onboarded_at = created_at where onboarded_at is null;
