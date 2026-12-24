-- Richer applications: highlighted skills + highlighted past work (snapshot), message length cap.
-- Run in SQL Editor after 001–004. (Profile pictures need no SQL: the `avatars` bucket
-- and its policies were created in 001_schema.sql.)

alter table public.applications
  add column if not exists highlighted_skills text[] not null default '{}',
  add column if not exists highlighted_work   jsonb  not null default '[]'::jsonb;

alter table public.applications
  add constraint applications_message_length check (char_length(message) <= 600);
