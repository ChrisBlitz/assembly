-- 060: the Copilot now has more jobs than "draft" and "revise" (guided creation, section rewrites, application help, field
-- improvements, task suggestions). Let the usage record name them. Until this runs, the function records them as "draft"/"revise",
-- so the limits keep working either way. Roll back: re-run the check from 059 (kind in ('draft', 'revise')) after deleting other kinds.
alter table public.copilot_usage drop constraint if exists copilot_usage_kind_check;
alter table public.copilot_usage add constraint copilot_usage_kind_check check (kind in ('draft', 'revise', 'chat', 'section', 'application', 'rewrite', 'tasks'));
