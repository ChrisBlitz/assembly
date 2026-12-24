# Production migration state: what we know, what we don't, and how to find out

> **Update, 23 December 2026: migration 049 is now applied on production (by the owner, in the SQL editor).** Evidence: the owner's `diagnose.sql` output shows 038 to 049 all APPLIED (049: 9 of 9 objects; the extensions `vector`, `pg_trgm`, `unaccent`, `pg_cron`, `pg_net` and the scheduled jobs for expiry, nudges, pulse prompts, client-error pruning and sprint endings are present; `assembly-embed-sweep` is not scheduled on production), and independent read-only, signed-out probes confirmed the four new columns and `internal_email_rules` exist and that `rec_variant_of` now refuses signed-out callers (it answered before). **Not yet recorded:** whether a backup was taken first, the `preview_049_checks.sql` Part A result, and `check_migrations.sql` rows for 001 to 037 (the 022/023 question in `STAGE_4_DEPLOYMENT_REPORT.md` section 3 is still open). The "older or different text installed" lines for 037 and 040 in that output are expected: later migrations (038, 046) replaced those functions.

**Last updated 19 December 2026.** Production = the user's existing Supabase project (Free plan, no automatic backups).

## What the first preflight told us (read-only)

| Finding | Meaning |
|---|---|
| Migration 037 present (`public.project_events` exists) | the base through 037 is there |
| Enum `notification_type` has no `sprint_ended` | **039 has not been applied** (this is the only thing 039 does) |
| "Objects from 041–048 already present" | **at least one** of `discovery_events`, `notification_prefs`, `limit_inserts()`, `client_errors` exists. That is all this row says: it fires if *any* exists. It does not say which, and it does not say any migration is complete |
| Row counts: 15 profiles, 13 projects, 9 applications, 2 check-ins | existing user data that must not be harmed |

**We do not yet know** which of 038 and 040–048 are applied, partly applied, or absent, and nothing here says how the objects got there (a migration, someone pasting part of a file, or a half-finished run). A table existing proves nothing about the rest of its migration.

## Next step: the detailed read-only diagnostic

`supabase/diagnose.sql` checks, object by object, every table, column, index, trigger, policy, enum value, new function and **the exact text of every function the migrations rewrote**, and reports per migration `APPLIED` (every object present) / `PARTIAL` / `NOT APPLIED`, lists each missing object, and says which version of each rewritten function is installed. It is generated from the real migrations and tested on states from 037 to 048, on a database with one table missing, one with a lone table, and on real PostgreSQL 16.

Run it: SQL Editor → New query → paste → Run (it changes nothing) → paste me the result.

## The report (filled in from what we know; "unknown" rows are decided by the diagnostic)

| Migration | Expected changes | Observed state | Assessment | Recommended action |
|---|---|---|---|---|
| **038** audit fixes | trigger `a_guard_member_fields` on `project_members`; rewrites `guard_member_fields`, `_badge_eligible` (7-day rule), `project_showcase` (names the acknowledger); 3 indexes | unknown | Undetermined | Diagnostic decides. Safe to apply: no row is touched |
| **039** enum value | adds `sprint_ended` to `notification_type` | **absent** (confirmed) | NOT APPLIED | Apply **on its own**, and before 040 is relied on |
| **040** sprint-end notice | function `notify_sprint_endings`, rewrite of `push_notification` wording, daily job `assembly-sprint-endings` (9:00 UTC) | unknown | Undetermined. **If the job exists without 039 it fails every morning**, because it writes the missing enum value | Diagnostic decides; if the job exists, apply 039 first |
| **041** recommendation measurement | table `discovery_events` (+ indexes, policies, guard trigger), 3 columns on `applications`, trigger `stamp_application_source`, 4 functions | some objects may exist | Undetermined | Diagnostic decides |
| **042** embeddings | extension `vector`, tables `project_embeddings`, `profile_embeddings`, HNSW indexes, 8 functions | unknown | Undetermined | Diagnostic decides. Needs the `vector` extension (available) |
| **043** server search | tables `project_search`, GIN indexes, triggers on `projects` and `project_roles`, `search_projects()` and helpers. Backfills the search index for existing projects (writes only to the new table) | unknown | Undetermined | Diagnostic decides |
| **044** GitHub verification | tables `github_accounts`, `github_activity`, 4 columns on `pulse_checkins`, trigger `reset_github_check`, 8 functions | unknown | Undetermined | Diagnostic decides |
| **045** live messaging | `client_id` on two message tables, `read_at` on `direct_messages`, unique and pair indexes, `my_conversations`, `mark_conversation_read`, `guard_direct_message`, realtime publication entries | unknown | Undetermined | Diagnostic decides |
| **046** priority features | tables `notification_prefs`, `sprint_retros`, `retro_actions`, `planned_absences`, 2 columns on `profiles`, guards, policies, `push_notification` rewrite (built from 037's wording) | `notification_prefs` **may** exist | Undetermined (a lone table is "PARTIAL" at best) | Diagnostic decides |
| **047** abuse limits | function `limit_inserts`, 6 triggers `a_rate_limit`, 6 indexes | `limit_inserts()` **may** exist | Undetermined | Diagnostic decides |
| **049** scoring version and account kinds | 4 columns (2 on `discovery_events`, 2 on `applications`), table `internal_email_rules`, functions `account_kind`, `set_account_kind`, `recommendation_report_by_scoring`; rewrites `rec_variant_of`, the two reports and the two attribution triggers | **Not applied anywhere** (prepared after the 048 diagnostic) | Not applied | Run on preview first; only on explicit approval for production. Tested on a 048 database with events and applications: every old row unchanged (`supabase/tests/scoring_049_upgrade.test.mjs`) |
| **048** client error log | table `client_errors`, policies, `admin_list_client_errors`, `prune_client_errors`, daily job | `client_errors` **may** exist | Undetermined | Diagnostic decides |

## Could running these migrations damage the existing data?

Checked by reading every statement of 038–048 and by tests:
- **No migration updates, deletes, truncates or drops any existing row, table or column.** (A scan finds no top-level `update`, `delete`, `truncate`, `insert` or `drop table`; the only data written is inside functions, to new tables.)
- Every file is written to be re-run (`if not exists`, `create or replace`, `drop … if exists` for triggers and policies it then recreates).
- `supabase/tests/upgrade.test.mjs` applies 038–048 to a 037 database holding users, projects, applications, check-ins and messages: **no row is lost or changed**, push-notification wording is intact, and a second run changes nothing. `supabase/tests/rollback.test.mjs` covers undoing 041–048.
- The risks that remain are *ordering* (039 alone, before anything relies on it), a **partly applied earlier attempt** that left a half-defined object (the reason for the diagnostic), and the fact that the Free plan has **no automatic backup** (see `docs/RECOVERY.md`: take your own before changing anything).
- Tested on real PostgreSQL 16 (not only the in-memory test database): all migrations except 042 (needs pgvector, which the test server lacks) apply cleanly, and `migrate.mjs` applied 043–048 for real through `psql`, checking each, and again safely a second time.

## Rule for the decision

Do **not** re-run migrations blindly. After the diagnostic: (1) take a backup (`docs/RECOVERY.md`), (2) apply only what is missing or partial, in numeric order, 039 alone, with `scripts/deploy/migrate.mjs --from <number>` (dry run first), (3) run the diagnostic again: every line must say APPLIED.
