# Production runbook (Stages 10 and 11)

> **Update, 22 December 2026 (Stage 4):** see `docs/STAGE_4_DEPLOYMENT_REPORT.md` for the current status. New since this runbook was written: a production staging command (`node scripts/deploy/stage-vercel.mjs --env production`) that refuses a placeholder domain and adds SEO tags, sitemap and robots; new read-only production findings (migrations 022/023 objects not exposed, 049 absent, avatar listing); `docs/MONITORING.md`; `docs/LEGAL_REVIEW_DRAFT.md`.

*Prepared 21 December 2026. This is the one place that says exactly what is left to do to put Assembly on production, in order, and how to undo each step. It complements `docs/DEPLOY.md` (the command reference), `docs/LAUNCH_SETUP.md` (dashboard setup), `docs/RECOVERY.md` (backup and restore) and `docs/MIGRATION_STATE.md` (what each migration does). Nothing here has been run against production except read-only probes. **Every production step below needs the owner's explicit approval at the time.***

Status words: **DONE** (verified), **READY FOR OWNER ACTION** (prepared, needs the owner), **BLOCKED** (cannot proceed until something outside the code exists).

---

## 0. What was actually checked on 21 December 2026 (read-only, evidence)

| Check | Production (`alyvuuhcvqyugnphvton`) | Preview (`sohvuzsmqyadmrhkaccz`) |
|---|---|---|
| `health.mjs`: objects from migrations 041 to 048 present | Yes (all probed objects exist; `client_errors` exists, so 048 is there) | Yes |
| Migration 049 (`scoring_version` columns, `internal_email_rules`) | **Absent** (`column ... does not exist`, table not found) | **Present** |
| Signed-out visitors read no profiles (RLS) | Pass | Pass |
| Email sign-up / confirmation | Sign-up on, **confirmation OFF** (anyone can create accounts with fake addresses) | Sign-up on, confirmation required |
| GitHub provider | **OFF** | On |
| Edge Functions `embed`, `github-verify`, `github-activity` | **Not deployed** (HTTP 404) | Deployed; sign-in required (401/403), the site's origin passes preflight, other origins refused (403) |
| Site | **None.** `deploy/production.env` has the placeholder `SITE_URL=https://app.example.com` | https://assembly-preview.vercel.app: headers, CSP, HSTS, deep links, bundle free of secrets and source maps, `/.env` not served (smoke: all pass) |

Not checked (cannot be from outside): production's applied-migration list by name, backups and point-in-time recovery, SMTP, OAuth client settings, anything that needs a login or secret. Those are marked below as owner checks.

---

## 1. Blockers found, and their state

| # | Finding | Severity | State |
|---|---|---|---|
| B1 | No production site address. `SITE_URL` is `https://app.example.com`. Every auth redirect, CORS origin and OAuth callback depends on it. | P0 for launch | Owner decision: domain, or use the Vercel-generated production URL for the beta |
| B2 | Production email confirmation is OFF and no SMTP provider is configured (Supabase's default sender is heavily rate-limited). | P1 | READY FOR OWNER ACTION (section 6) |
| B3 | Production Edge Functions are not deployed, so "Connect GitHub verification" and the embedding sweep cannot work there. | P1 if GitHub is in the beta | READY FOR OWNER ACTION (section 5) |
| B4 | GitHub provider off on production; Google not configured anywhere. | P1 if those sign-ins are in the beta | READY FOR OWNER ACTION (section 6) |
| B5 | Migration 049 is not on production. The current app works without it (the tracking client falls back; tested), but the privacy fix for the experiment group and the scoring version only exist after it. | P2 | READY FOR OWNER ACTION (section 3) |
| B6 | No `eas.json`, no `ios.bundleIdentifier`, no `android.package` in `app.json`. Phone builds and store submission cannot start. | P1 for phones, none for a web beta | BLOCKED on owner decisions (Apple and Google developer accounts, app IDs) |
| B7 | CAPTCHA is not supported by the app. Turning it on in the Supabase dashboard would stop sign-ups. | Info | Leave CAPTCHA off until code supports it (`docs/BETA.md`) |
| B8 | The local `.env` points at **production**. A local dev server or script reading it would talk to the live database. `build-web.mjs` ignores `.env`, so builds are safe. | P2 safety | Owner: change `.env` to the preview values |
| B9 | Backups and point-in-time recovery on production are unconfirmed. The Free plan has none; the only backup is the manual one taken before 038. | P1 before migrations | READY FOR OWNER ACTION (section 2) |

---

## 2. Backup and recovery readiness (before any production migration)

1. **Check what exists (owner, dashboard):** open the production project, then Database, then Backups. Note the plan (the Free plan shows no scheduled backups and no point-in-time recovery). Do not assume Supabase keeps backups for you.
2. **Take a fresh backup of the production database before migration 049** (needs the owner's session-pooler connection string, which stays in their own terminal, never in chat):
   ```
   DATABASE_URL='<production session pooler string>' node scripts/backup/backup.mjs --env production
   node scripts/backup/verify.mjs backups/<the folder it printed>
   ```
   Add `--files` (and `SUPABASE_SERVICE_ROLE_KEY`) to include storage files. Expected: a folder with a schema dump, data dump, checksums; `verify.mjs` says every file is complete and unchanged. Read-only on production.
3. **A backup is only proven by a restore.** The restore drill has not been done (`docs/RECOVERY.md`, section 4: restore into a separate throwaway project and run `diagnose.mjs` against it). Do it before the beta, not after an incident.
4. **What the backup does not contain** (`scripts/backup/not-included.txt`): Auth provider settings, Site URL, redirect URLs, email templates, SMTP, secrets, Edge Function code (that is in git). After a restore these must be re-entered from section 6.
5. **Recovery if a migration goes wrong:** the migrations are additive and safe to re-run (tested). Fix the cause, then re-run from the failed file with `--from`. For 049 specifically `supabase/rollback_049.sql` restores the 048 definitions and keeps all data. Rolling back all of 041 to 049 is `supabase/rollback_041_048.sql` (deletes the new tables' data; take a backup first). If data itself is damaged, restore from the backup into a new project and re-point the app (a few hours of work).
6. **Consider the paid plan's daily backups once real users arrive.** The owner has said no Pro for now; this is the cost of that choice.

---

## 3. Database migrations

**Current state.** Production has 001 to 048. The earlier plan to apply 038 to 046 is obsolete: the read-only diagnostic recorded 038 to 048 as APPLIED, and today's probes confirm 041 to 048 objects exist. **Only 049 is pending.** Re-run the diagnostic before 049 to confirm (step 2).

### 3.1 Migration 049 (`supabase/migrations/049_scoring_version_and_account_kind.sql`): review

| Question | Answer |
|---|---|
| What it changes | Four nullable columns (`discovery_events.scoring_version`, `ranked_with`; `applications.source_scoring_version`, `source_ranked_with`) with CHECK constraints; table `internal_email_rules` (row security on, no policies, no grants to the app); functions `account_kind`, `set_account_kind`, `recommendation_report_by_scoring`; rewrites `guard_discovery_event`, `stamp_application_source`, `rec_variant_of`, `recommendation_report`, `recommendation_lift`. |
| Depends on | 041 (`discovery_events`, `applications.source*`), 031 (`admins`), `auth.users`. No enum changes, so it need not run alone. |
| Safe to repeat | Yes (`if not exists` and `create or replace` throughout). Tested: second run changes nothing (`supabase/tests/scoring_049_upgrade.test.mjs`). |
| Locks | Adding nullable columns is a brief metadata change. The two CHECK constraints scan the existing rows once (small tables). No table rewrite. Run it when few people are signed in. |
| Data-loss risk | None. Nothing is dropped or rewritten; old rows keep empty new columns (tested byte-for-byte on a 048 database with events and applications). |
| Production data assumptions | None beyond the tables above existing (confirmed by the probes). |
| Needs privileges | The SQL editor's `postgres` role (reads `auth.users`). Proven on preview. |
| App code depends on it | No. The client sends the new columns and falls back to the old ones if they are missing (regression-tested). Deploying the app before or after 049 is safe. |
| Rollback | `supabase/rollback_049.sql` (keeps data). Tested: `supabase/tests/rollback.test.mjs`, checks R9 to R14. |

### 3.2 Execution plan for 049 (owner approval required; modifies production)

1. **Backup** (section 2, step 2). Do not continue without a verified backup.
2. **Read-only state check.** In the production SQL editor (address bar must contain `alyvuuhcvqyugnphvton`): run `supabase/preflight.sql`, then `supabase/check_migrations.sql`. Expect 001 to 048 present, 049 "not yet run" (OK), and the row counts (note them).
3. **Apply.** New query, paste the whole of `supabase/migrations/049_scoring_version_and_account_kind.sql`, Run. Expected: "Success. No rows returned".
4. **Verify.** Run `supabase/preview_049_checks.sql` Part A (all PASS, counts match step 2's), Part B (an intentional error whose text lists PASS on every line; changes nothing), Part C after someone opens Discover (new events carry `scoring_version`).
5. **Record** the result in `docs/MIGRATION_STATE.md` and the PRD appendix (049 "Applied in production", with the date).

Alternative with the scripts: `DATABASE_URL=... node scripts/deploy/migrate.mjs --env production --from 049 --apply --confirm-production alyvuuhcvqyugnphvton` (needs the owner's connection string; applies one file and checks it).

**Not a substitute for testing:** a clean local run (in-memory Postgres and real PostgreSQL 16) shows the file is valid, not that production's data is fine. That is why steps 1, 2 and 4 exist.

### 3.3 Extensions the current code needs

| Extension | Needed for | Required? |
|---|---|---|
| `vector` (pgvector) | embeddings (042) | Yes; installed by the migration (preflight must say it is available) |
| `pg_trgm`, `unaccent` | search (043) | Yes |
| `pg_cron` | 48-hour application expiry, sprint-end notice, daily pruning of the error log, and the 10-minute embedding sweep | Without it the app still works (applications expire when opened), but reminders and the sweep do not run |
| `pg_net` | push alerts and the embedding sweep's HTTP call | Without it in-app notifications still work, phone alerts and the sweep do not |
| `supabase_vault` | holds `embed_sweep_secret` for the sweep | Needed only for the sweep |

---

## 4. Edge Functions: review (Stage 10.4)

All three authenticate every caller themselves; none is open.

| Function | Who may call | Findings |
|---|---|---|
| `github-verify` | A signed-in user (JWT checked by the gateway **and** `caller()`). The check-in author, or someone allowed to review it, as decided by the database function `github_check_context`. | 20-second cache per check-in protects GitHub's rate limit. Search paths are built from a parsed owner/repo (no free-form URL), so it can only ever call `api.github.com`. |
| `github-activity` | A team member of the project (database decides). | 60-second cool-down per project. Only members with an OAuth-proven GitHub account are counted. |
| `embed` | A signed-in user for their own profile or a project they own; or the sweep with a shared secret (`x-sweep-secret`, 24+ characters, constant-time comparison) or the service-role key. `verify_jwt = false` (deliberate, see below). | Skips the model when nothing changed. A user token cannot run the sweep (tested). |

**Why `embed` has `verify_jwt = false`.** The scheduled sweep has no user, and the gateway's JWT check depends on the project's API-key format. Instead the function checks every caller itself, and refuses everything else with 401/403. This is tested (edge tests E1 to E6, E13). It does not weaken sign-in for users.

**Fixed in this pass (P2, information exposure).** The functions returned raw database error text on a 500 (`error.message`), and `github-activity`/`embed`/`github-verify` accepted any string as an id, which turned bad input into a database error. Now: ids must be UUIDs (otherwise a plain 400), and a server failure returns "Something went wrong on our side" while the real reason goes to the function logs. Regression tests: `E10b` and `A2b` in `tests/edge/run.mjs`.

**Remaining notes.**
- GitHub calls use one shared `GITHUB_TOKEN`; per-check-in and per-project cool-downs limit abuse, but there is no per-user ceiling on `github-verify`. Low risk at beta size; revisit if GitHub rate-limit errors appear in the logs.
- `GITHUB_API_BASE` exists only for tests and must stay unset in every real project. `check-env`/`functions.mjs` should refuse it on production (it already refuses `ALLOW_LOCALHOST` and `ALLOWED_ORIGIN_PATTERNS`).
- Real integration (real GitHub, real tokens) is **unverified**: the edge tests mock GitHub and the embedding model. The `embed` function has run for real on preview through the scheduled sweep (10 projects and 10 profiles embedded).

**Deploy (owner approval; modifies production).**
```
node scripts/deploy/functions.mjs --env production            # dry run: checks secret NAMES exist, prints what it would deploy
node scripts/deploy/functions.mjs --env production --apply --confirm-production alyvuuhcvqyugnphvton
node scripts/deploy/health.mjs --env production              # read-only; the 12 function checks that fail today must pass
```
Secrets first (names only here; the owner enters values in Supabase, Edge Functions, Secrets): `ALLOWED_ORIGINS` (the production site), `EMBED_SWEEP_SECRET` (24+ characters you invent), `GITHUB_TOKEN` (a fine-grained GitHub token with read access to public repositories). Never set `ALLOW_LOCALHOST` or `ALLOWED_ORIGIN_PATTERNS` on production. Then store the same sweep secret in Vault as `embed_sweep_secret` and schedule the job (`docs/LAUNCH_SETUP.md`, "Edge Functions" section).
**Roll back:** redeploy the previous copy of the function files with `functions.mjs --apply`; secrets are unaffected. To stop the sweep: `select cron.unschedule('assembly-embed-sweep');`.

---

## 5. Authentication, OAuth and email (Stage 10.5 and 11.4)

What the app does today (read from the code, then confirmed on preview where noted):

| Flow | Implementation | Verified |
|---|---|---|
| Email and password sign-up | `auth.signUp` with `emailRedirectTo = <origin>/sign-in?mode=in` (web) | Preview: a real sign-up was tried; the confirmation link needed the redirect URLs set |
| Sign in / out, session | `persistSession`, keychain-backed storage on phones, `autoRefreshToken` (foreground only), `detectSessionInUrl: false` (the app parses the return itself, `src/lib/githubAuth.ts`) | Unit tests; not with a real provider |
| Password reset | `resetPasswordForEmail`, redirect `assembly://reset-password` (phone) and `<site>/reset-password` (web) | Not tested with real email |
| Google | `signInWithOAuth` (web redirects back to `<origin>/sign-in`; phone uses an in-app browser and `assembly://google-signed-in`) | **Not configured anywhere** |
| GitHub | `linkIdentity` (connects GitHub to an existing account; needs "Allow manual linking"), scope `read:user`; returns to `<origin>/github-linked` (web) or `assembly://github-linked` | Preview provider is on; the full flow is not yet seen with a real GitHub account |

### Preview versus production values

| Setting | Preview | Production |
|---|---|---|
| Supabase project | `sohvuzsmqyadmrhkaccz` | `alyvuuhcvqyugnphvton` |
| Site | `https://assembly-preview.vercel.app` | **to be chosen** (B1) |
| Provider callback (Google and GitHub both use it) | `https://sohvuzsmqyadmrhkaccz.supabase.co/auth/v1/callback` | `https://alyvuuhcvqyugnphvton.supabase.co/auth/v1/callback` |
| Auth, URL Configuration, Site URL | the preview site | the production site |
| Redirect URLs to allow | `<preview site>/sign-in`, `/github-linked`, `/reset-password`, plus `assembly://reset-password`, `assembly://github-linked`, `assembly://google-signed-in` | the same three web paths on the production site, plus the same three `assembly://` links. Do **not** include localhost or Expo-Go (`exp://**`) on production. |

### Google (owner, Google Cloud Console)
1. Create an OAuth client (type Web application). Authorised redirect URI: the provider callback above for that environment. Authorised JavaScript origin: the site.
2. **OAuth consent screen: user type External, and publish it ("In production").** While it says "Testing", only listed test users (maximum 100) can sign in, which would exclude most students. The default scopes (email, profile, openid) are non-sensitive and do not need Google's verification review.
3. Supabase, Authentication, Sign In / Providers, Google: enable, paste the client ID and secret (the owner enters them; never in chat or git).

### GitHub (owner)
1. GitHub, Settings, Developer settings, OAuth Apps, New OAuth App; callback = the provider callback above. Use a **separate OAuth app for preview and production**.
2. Supabase, Providers, GitHub: enable, client ID and secret. Authentication, Settings: turn on **"Allow manual linking"**.

### Email (owner)
1. Choose an email provider (Resend, Postmark, SendGrid, or similar) and verify a sending domain. Supabase, Authentication, SMTP Settings: connect it. The built-in sender is rate-limited and not for real users.
2. Turn **Confirm email ON** on production (it is OFF today). Customise the confirmation and reset-password text.
3. Review Authentication, Rate Limits (sign-ups, email sends, sign-in attempts per hour).
4. **CAPTCHA: leave off** until the app supports it; enabling it in the dashboard today would block sign-up.

**Do not call any of this ready until the real flow has been walked through once on that environment** (sign-up email arrives, link signs in, reset link works, Google and GitHub round trips return to the right page). Section 8 lists these as tests.

---

## 6. Configuration matrix (names only; never put values here)

| Name | Purpose | Public or secret | Where it belongs | Needed for | State |
|---|---|---|---|---|---|
| `EXPO_PUBLIC_SUPABASE_URL` | the project's API address | public (in the bundle) | Vercel (matching environment only); `.env` locally | local, preview, production | Preview set. **Production: no Vercel project yet** |
| `EXPO_PUBLIC_SUPABASE_KEY` | the publishable (anon) key; the app refuses `sb_secret_*` | public | same | same | Preview set. Production: not set |
| `EXPO_PUBLIC_RELEASE` | label on error-log entries | public | build environment | optional | optional |
| `SUPABASE_PROJECT_REF`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SITE_URL`, `ALLOWED_ORIGINS` | the deploy scripts' settings (`deploy/<env>.env`, git-ignored, no secrets) | public values | the owner's machine | scripts | Preview complete. **Production: `SITE_URL` and `ALLOWED_ORIGINS` are placeholders** |
| `ALLOW_LOCALHOST`, `ALLOWED_ORIGIN_PATTERNS` | extra allowed browser origins for testing | public | function secrets, **preview only** | preview | Preview. **Must never exist on production** (scripts refuse it) |
| `DATABASE_URL` | database connection for migrations, backups, diagnostics | **secret** | typed in the terminal at run time only; never saved, never in git | scripts | owner supplies per command |
| `SUPABASE_SERVICE_ROLE_KEY` | full database access | **secret** | only for `backup.mjs --files` at run time; inside Edge Functions it is provided by Supabase | scripts, functions | never in the browser or the repo (bundle scan: clean) |
| `EMBED_SWEEP_SECRET` | lets the scheduled job call `embed` | **secret** (24+ characters) | Supabase function secret **and** the same value in Vault as `embed_sweep_secret` | preview, production | Preview set 21 Dec. **Production: missing** |
| `GITHUB_TOKEN` | GitHub API calls from the functions (5,000/hour instead of 60) | **secret** | Supabase function secret | preview, production | Preview: not confirmed. Production: missing |
| `GITHUB_API_BASE` | points the functions at a test stand-in | not for real use | nowhere | tests only | **keep unset** |
| `ALLOWED_ORIGINS` (function secret) | which sites may call the functions | public value | function secret | preview, production | Preview set. Production: not set |
| Google client ID and secret | Google sign-in | **secret** | Supabase, Authentication, Providers | production (and preview if tested) | missing everywhere |
| GitHub OAuth client ID and secret | GitHub linking | **secret** | Supabase, Authentication, Providers | preview, production | Preview: provider on. Production: off |
| SMTP host, user, password | sign-up and reset emails | **secret** | Supabase, Authentication, SMTP | production | missing |

Validated: the app throws a clear message at start-up if the two public variables are missing (`src/lib/supabase.ts`); `build-web.mjs` ignores `.env`, checks the built bundle for secrets and the other environment's project, and `lib.mjs` refuses a secret-looking key as the publishable one.

---

## 7. Vercel (Stage 11.3)

| Item | Finding |
|---|---|
| Build | The repo's `vercel.json` uses `npm run build:web`, output `dist`, SPA rewrite to `/index.html`, immutable caching for `/_expo/static/*`, and the security headers below. The preview is **not** deployed that way: `stage-vercel.mjs` stages a prebuilt, checked build with revalidation on every load (a stale cached bundle once hid a fix). Production should use the same prebuilt-and-checked path, with long caching only for hashed files. |
| Headers (live on preview, confirmed) | `Content-Security-Policy` (no `unsafe-eval`; scripts only from the site; `connect-src` limited to the site, `*.supabase.co` and `api.github.com`; `frame-ancestors 'none'`), `Strict-Transport-Security` (max-age one year; no `includeSubDomains` or `preload`, consider adding once the domain is final), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`. |
| CSP versus real content | `img-src` allows only the site, `data:`, `blob:` and `*.supabase.co`. Avatars and covers come from Supabase Storage, so they load. Any image from another host (for example GitHub avatars) would be blocked: check on the signed-in pass. `scripts/csp-check.mjs` needs `playwright-core` (not installed) and was not run. |
| Environments | Preview variables must be set for the Preview environment only and production's for Production only (`check-env.mjs` prints exactly which). `build-web.mjs --env production` refuses a preview project ref (and the reverse). |
| Domain / HTTPS | None yet for production (B1). Vercel provides HTTPS and a certificate automatically for a domain added to the project. |
| Production build, locally | Run in this pass: see `docs/BETA_VALIDATION.md`, section 4. |

**Production deploy procedure (owner approval; modifies production):**
1. Create the production Vercel project (separate from `assembly-preview`), under the same team, and (when chosen) add the domain.
2. `node scripts/deploy/check-env.mjs --env production`, then set the two public variables in Vercel, Production environment only.
3. `node scripts/deploy/build-web.mjs --env production`, then `node scripts/deploy/stage-vercel.mjs --env production` (new; it only prepares `.deploy/vercel-production/site`), then deploy that folder to the new project.
4. `node scripts/deploy/smoke.mjs --env production --url https://<the production site>` and `health.mjs --env production`. Both must pass (production smoke expects long caching of hashed files).
5. Walk the sign-up, sign-in, reset and (if enabled) GitHub flows once by hand.
**Roll back:** in Vercel, Deployments, promote the previous deployment (instant, nothing is rebuilt). Keep the last known-good deployment until the new one has passed step 5.

---

## 8. Deployment sequence (dependency-aware)

Each production-changing step needs approval. Do them in this order; do not start a step before the one above passes.

1. **Decide the production address** (B1) and create the Vercel project.
2. **Backup and drill** (section 2).
3. **Read-only state check** (section 3.2, step 2).
4. **Apply 049** and verify (section 3.2). It can safely come before or after the functions.
5. **Enable email confirmation and connect SMTP**; set Site URL and redirect URLs (section 5). Do this before any user can sign up.
6. **Set function secrets, then deploy the three functions**; verify with `health.mjs --env production` (section 4).
7. **Store `embed_sweep_secret` in Vault and schedule the sweep**; run it once; check embeddings exist.
8. **Configure the GitHub provider and Allow manual linking** (and Google if it is in the beta); walk each flow once.
9. **Set the production Vercel variables and deploy the web app** (section 7).
10. **Verify the production site** (smoke, health, a manual pass), then record everything in the PRD (status words: Production configured, then Production verified only after real accounts).
11. Invite beta users only after the P0/P1 checks in `docs/BETA_VALIDATION.md` pass.

---

## 9. Rollback summary

| Layer | How to undo | Notes |
|---|---|---|
| Web deployment | Vercel, Deployments, promote the previous one | Instant. Database and functions are independent of it. |
| Edge Functions | Redeploy the previous files (`git` or a saved copy) with `functions.mjs --apply` | Secrets are not touched. Unschedule the sweep with `cron.unschedule('assembly-embed-sweep')`. |
| Configuration (Auth, SMTP, redirects, secrets) | Re-enter the previous values; the backup does **not** contain them, so keep a private note of each setting before changing it | Changing the Site URL or redirects can lock users out of email links, so change one thing at a time. |
| Migration 049 | `supabase/rollback_049.sql` | Keeps data. Restores the 048 definitions (including the less private `rec_variant_of`). |
| Migrations 041 to 048 | `supabase/rollback_041_048.sql` | **Deletes the new tables' data.** Backup first. Not recommended once users have used messaging or retrospectives; prefer fixing forward. |
| Anything involving data corruption | Restore the verified backup into a new project and re-point the app | Not instant. This is why the drill matters. |
