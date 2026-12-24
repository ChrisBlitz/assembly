# Backup and recovery on the Supabase Free plan

The Free plan has **no automatic backups**, so this project makes its own. The tools are in `scripts/backup/` and were tested end to end on a real PostgreSQL 16 server with the real `pg_dump`, `pg_restore` and `psql` (`npm run test:backup`, 33 checks). They have **not** been run against a real Supabase project: Supabase's own restore permissions are the one thing only a real run can prove, which is why section 4 is a drill you do once on a preview project.

## 1. What you need (one time)

- The PostgreSQL command-line tools, version 16 or newer: macOS with Homebrew: `brew install libpq && brew link --force libpq`. (No Homebrew? Install it from brew.sh, or get the PostgreSQL 16 "Command Line Tools" installer from postgresql.org.) Check: `pg_dump --version`.
- Node (already set up for this project).
- A **database connection string** for the project, and the project's **service-role key** (only to include private files). Get the string from Supabase → your project → **Connect** → **Session pooler** (IPv4; the direct connection is IPv6-only on the Free plan). It looks like `postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres`. The password is the database password you set when creating the project (Project Settings → Database → Reset password if you forgot it; resetting does not touch your data).
- Never paste these into a file in the repository or into a chat. Put them on the command line for one run (the scripts read them from the environment and never save them). `backups/` and `.deploy/` are git-ignored.

## 2. Take a backup (read-only on the database)

```bash
cd ~/newApp1/engineered && export PATH="$HOME/.local/node/bin:$PATH"
DATABASE_URL='<session pooler string>' node scripts/backup/backup.mjs --env production
# include the uploaded pictures and files (private files need the service key for this run only):
DATABASE_URL='<…>' SUPABASE_SERVICE_ROLE_KEY='<…>' node scripts/backup/backup.mjs --env production --files
node scripts/backup/verify.mjs backups/<the folder it printed>
```

It writes `backups/<env>-<time>/` (owner-only): the structure (`schema.sql`, for comparison), all app data (`public.dump`), sign-in accounts with password hashes (`auth.dump`), the list of stored files, the files themselves with checksums, scheduled jobs, which migrations are applied, a manifest of row counts, and `NOT-INCLUDED.txt`.

**Treat the folder like a password**: it contains your users' emails and password hashes. Store a copy somewhere private (an encrypted disk image, or an external drive you control). Do not email it, put it in Git, or leave it in a shared folder.

When: **before any migration or change to production**, and weekly during the beta. Keep the last few. `verify.mjs` proves the files are complete and unchanged; only a restore proves they work (section 4).

## 3. What a backup can and cannot hold

| Captured | Not captured (you must keep these yourself) |
|---|---|
| All app rows (profiles, projects, applications, tasks, check-ins, messages, notifications, retrospectives, absences, GitHub links, error log, embeddings…) | Edge Function **secrets** (`GITHUB_TOKEN`, `EMBED_SWEEP_SECRET`) and Vault secrets: values are write-only. Keep them in a password manager |
| Sign-in accounts: `auth.users` and `auth.identities`, including password hashes and linked GitHub identities | Dashboard settings: GitHub provider, Site URL, redirect URLs, SMTP, email templates, rate limits, "Confirm email". Write them down or screenshot them (a checklist is in `docs/DEPLOY.md` §3) |
| File list and, with `--files`, the files (checksummed) | Active sessions (everyone signs in again), multi-factor settings (unused), API keys (a new project gets new ones) |
| Scheduled job names and schedules (reference) | pg_cron jobs and extensions themselves: recreated by the migrations and `docs/LAUNCH_SETUP.md`, not by restoring data |
| Which migrations were applied; extension versions | Private files, unless you ran `--files` with the service key |

**The restore does not use `schema.sql`.** The structure always comes from the migrations (tested, repeatable); the data comes from the dumps. `schema.sql` exists so you can compare a restored project against what was running and spot drift.

## 4. Prove it restores: the drill (do this once, on a preview project, before the beta)

1. Create an empty **preview** Supabase project (a second free project). Fill in `deploy/preview.env`.
2. Build its structure from the migrations: `DATABASE_URL='<preview string>' node scripts/deploy/preflight.mjs --env preview --fresh` then `… node scripts/deploy/migrate.mjs --env preview --full --apply`.
3. Dry run: `DATABASE_URL='<preview string>' node scripts/backup/restore.mjs --env preview --from backups/<folder>` (it checks the structure is complete, the target is empty and not the project the backup came from, and changes nothing).
4. Restore: add `--apply` (and `--with-files` with the preview project's service key if you saved files). It restores sign-in accounts first, then app data, with foreign keys and triggers switched off for that session only (so history does not fire notifications again), then **compares the row count of every main table with the backup and prints RESTORE VERIFIED or lists what differs**.
5. By hand: sign in to the preview app as a real user with their usual password, open a project, check a picture loads. Compare `schema.sql` with the preview's structure if you want to look for drift.
6. If step 4 fails with a permissions message about `session_replication_role`, tell me the exact text: that is the Supabase-specific part I could not test.

The restore never deletes: it refuses a target that already has users or projects, and it refuses the project the backup came from. That is deliberate. To recover production after a disaster, **restore into a new empty project** (steps 1–4), check it, then point the app at it (new URL and key in Vercel, new secrets, redo the dashboard settings in `docs/DEPLOY.md` §3).

### Drill record: 21 December 2026 (preview backup restored into a local scratch copy)

**What was done.** A backup of the live **preview** project (`sohvuzsmqyadmrhkaccz`, PostgreSQL 17.12) was taken with `backup.mjs`, checked with `verify.mjs`, and restored with `restore.mjs --apply` into an empty local PostgreSQL 17.12 (with pgvector 0.8.0, pg_trgm, unaccent) built from **all 49 migrations** plus a stand-in Supabase `auth` schema shaped like the real one. The source and target were different projects, as the script requires.

**Result: PASS for the data.**
- `verify.mjs`: every file complete and unchanged (15 users, 15 profiles, 10 projects, and so on).
- All 14 main tables and **all 52 tables** found in the dumps have the same row count after the restore (for example profiles 15, projects 10, project_roles 17, project_members 17, applications 7, milestones 37, notifications 43, project_updates 12, auth users 15, identities 8, project_embeddings 10, profile_embeddings 11).
- The embedding vectors came through intact (all 384 dimensions) and a similarity query ran on them.
- Row-level security is on for 50 of 50 public tables and all 100 policies are present.
- Triggers work again after the restore (a new account created its profile row), and the session returned to the normal replication mode.
- Password hashes were restored for the 14 accounts that have one (the 15th is a Google sign-in account with no password).
- All 49 migrations applied on real PostgreSQL 17.12 with no error (first time 042 was exercised on real PostgreSQL; the older test server lacked pgvector).

**What this does NOT prove (still untested).**
1. A restore into a **real second Supabase project**. The stand-in `auth` schema is not GoTrue; Supabase-specific permissions (for example whether the role may set `session_replication_role` there) remain unverified. The free plan allows two projects, so a real drill needs either a paid project, or pausing the preview project after the backup, creating a temporary project, restoring, then deleting it and resuming the preview.
2. Restoring **storage files** (this backup listed 0 files; run `--files` and `--with-files` to test).
3. **Signing in** as a restored user with their password, opening a project and loading a picture (needs the real Supabase auth server).
4. Auth provider settings, SMTP, redirects and secrets (never in a backup; see `NOT-INCLUDED.txt`).

**Repeating the drill locally.** Needs PostgreSQL 17 tools plus pgvector (this drill built PostgreSQL 17.12 from the official source with a checksum check, then pgvector 0.8.0). Point `PG_BIN` at the tools, start a scratch server, build the target from the migrations, then run `restore.mjs` with `ASSEMBLY_DEPLOY_DIR` pointing at a config whose project ref differs from the backup's. **Delete the scratch database afterwards: it contains your users' data and password hashes.**

## 5. Recovery scenarios

| What happened | What to do |
|---|---|
| A migration went wrong | Stop. `supabase/rollback_041_048.sql` removes what 041–048 added (read its header: it deletes data in the new tables); for 038 or 040, restore from your backup into a new project |
| Some rows were deleted by mistake | Restore the latest backup into a scratch project, copy the missing rows across with SQL, leave production as it is |
| The whole database is damaged or lost | Restore the latest backup into a new project (section 4), switch the app to it |
| An account was compromised | Disable the user in Authentication → Users; rotate keys if a key leaked; restore nothing |
| You deleted the project by mistake | Same as "lost": new project + latest backup. Without a backup there is nothing to restore, which is why section 2 comes first |

## 6. Recommended routine

Before every production change: backup + verify. Weekly during the beta: backup + verify, copy off-machine. Once a month: the restore drill on a preview project. If this routine feels like too much, that is the moment to consider the Pro plan's automatic daily backups; these tools still help for off-site copies.
