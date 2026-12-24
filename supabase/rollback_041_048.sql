-- EMERGENCY ROLLBACK for migrations 041–048. Do not run this unless you have decided to undo them.
--
--  * It removes the NEW tables, triggers and functions those migrations added. DATA IN THE NEW TABLES IS DELETED
--    (recommendation events, embeddings, search index, GitHub links and activity, notification preferences,
--    retrospectives, planned absences). Take a backup first.
--  * It keeps the columns they added to existing tables (applications.source*, messages.client_id, direct_messages.read_at/client_id,
--    pulse_checkins.github_*, profiles.collab_*): they are nullable and harmless, and dropping them would destroy real message
--    and check-in data. Older app builds ignore them.
--  * It does NOT undo 038 (membership-date guard, badge rule, showcase) or 040 (sprint-end notice); undo those from the backup.
--    It leaves `push_notification()` as 046 left it (a superset of the older wording, built from 037's).
--  * Run the sections you need, top to bottom, in the SQL Editor. Each is safe to run twice.
--  * To go forward again afterwards, re-run the migration files (they are written to be re-run).
--
-- Tested on a copy: after this script the app's older tables and functions are intact and 041–048 re-apply cleanly
-- (supabase/tests/rollback.test.mjs).

-- ═════════ 048 · client error log ═════════
do $$ begin
  perform cron.unschedule('assembly-prune-client-errors') where exists (select 1 from cron.job where jobname = 'assembly-prune-client-errors');
exception when others then null; end $$;
drop table if exists public.client_errors;
drop function if exists public.admin_list_client_errors(integer);
drop function if exists public.prune_client_errors();

-- ═════════ 047 · abuse limits ═════════
drop trigger if exists a_rate_limit on public.direct_messages;
drop trigger if exists a_rate_limit on public.messages;
drop trigger if exists a_rate_limit on public.update_replies;
drop trigger if exists a_rate_limit on public.task_comments;
drop trigger if exists a_rate_limit on public.project_updates;
drop trigger if exists a_rate_limit on public.applications;
drop function if exists public.limit_inserts();

-- ═════════ 046 · priority features ═════════
drop table if exists public.retro_actions;
drop table if exists public.sprint_retros;
drop table if exists public.planned_absences;
drop table if exists public.notification_prefs;
drop function if exists public.guard_retro();
drop function if exists public.guard_retro_action();
drop function if exists public.shares_project(uuid, uuid);
-- notification_group() is used by push_notification(), which stays; it is kept too.

-- ═════════ 045 · live messaging ═════════
drop function if exists public.my_conversations();
drop function if exists public.mark_conversation_read(uuid);
drop index if exists public.direct_messages_client_once;
drop index if exists public.messages_client_once;
drop index if exists public.direct_messages_pair;
drop index if exists public.direct_messages_unread;
-- guard_direct_message() keeps new messages' read_at empty and their time honest; it stays.

-- ═════════ 044 · GitHub verification ═════════
drop trigger if exists reset_github_check on public.pulse_checkins;
drop function if exists public.reset_github_check();
drop function if exists public.github_check_context(uuid, uuid);
drop function if exists public.record_github_check(uuid, text, text, boolean, text);
drop function if exists public.github_activity_context(uuid, uuid);
drop function if exists public.record_github_activity(uuid, uuid, text, integer, integer, integer, text);
drop function if exists public.project_github_summary(uuid);
drop function if exists public.sync_github_identity();
drop function if exists public.unlink_github_account();
drop function if exists public.github_canonical(text);
drop table if exists public.github_activity;
drop table if exists public.github_accounts;

-- ═════════ 043 · search ═════════
drop trigger if exists reindex_search_projects on public.projects;
drop trigger if exists reindex_search_roles on public.project_roles;
drop function if exists public.search_projects(text, text[], boolean, boolean, integer, integer);
drop function if exists public.reindex_project_search();
drop function if exists public._index_project(uuid);
drop table if exists public.project_search;
-- search_norm() and the pg_trgm / unaccent extensions are left in place.

-- ═════════ 042 · embeddings ═════════
do $$ begin
  perform cron.unschedule('assembly-embed-sweep') where exists (select 1 from cron.job where jobname = 'assembly-embed-sweep');
exception when others then null; end $$;
drop function if exists public.teammate_affinity(uuid, integer);
drop function if exists public.my_project_affinity();
drop function if exists public.store_embedding(text, uuid, text, text, text);
drop function if exists public.embedding_source(text, uuid);
drop function if exists public.embedding_backlog(integer);
drop function if exists public.can_request_embedding(text, uuid);
drop function if exists public.project_embed_text(uuid);
drop function if exists public.profile_embed_text(uuid);
drop table if exists public.project_embeddings;
drop table if exists public.profile_embeddings;
-- the vector extension is left in place.

-- ═════════ 041 · recommendation measurement ═════════
drop trigger if exists stamp_application_source on public.applications;
drop function if exists public.stamp_application_source();
drop function if exists public.recommendation_lift(integer);
drop function if exists public.recommendation_report(integer);
drop function if exists public.my_rec_variant();
drop function if exists public.rec_variant_of(uuid);
drop table if exists public.discovery_events;
drop function if exists public.guard_discovery_event();

-- ═════════ 040 · sprint-end notice (only the schedule; the enum value stays) ═════════
do $$ begin
  perform cron.unschedule('assembly-sprint-endings') where exists (select 1 from cron.job where jobname = 'assembly-sprint-endings');
exception when others then null; end $$;

notify pgrst, 'reload schema';
