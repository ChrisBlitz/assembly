# Deploying Assembly: preview first, then production

Everything here is scripted, repeatable, and safe by default. **Every script needs `--env preview` or `--env production` (there is no default), does nothing destructive without `--apply`, and needs `--confirm-production <ref>` on top of that for production.** A database URL for the wrong project is refused. Preview and production must use **different** Supabase projects.

Scripts live in `scripts/deploy/`. Run them from `engineered/`: `export PATH="$HOME/.local/node/bin:$PATH"`.

## Free plan, in one paragraph

You stay on the Free plan. That means **no automatic backups** (so `docs/RECOVERY.md` is your safety net: take a backup before any production change), a limit of two free projects (one production, one preview: exactly what we need), and the project pauses after a week of no activity. The database connection string for the scripts is the **Session pooler** one (Supabase → project → Connect), because the direct connection is IPv6-only on the Free plan. **Production already has data and an unclear migration state: do not run the "brand new project" steps above on it.** Use `docs/MIGRATION_STATE.md` and `supabase/diagnose.sql` first.

## 0. One-time setup

1. **A second Supabase project for previews** (free tier is fine). Everything below is rehearsed there first.
2. `cp deploy/preview.env.example deploy/preview.env` and `cp deploy/production.env.example deploy/production.env`; fill in the public values (project ref, URL, **publishable** key, site URL, allowed origins). These files hold no secrets and are git-ignored. `node scripts/deploy/check-env.mjs --env preview` (and `production`) validates them and prints exactly what to set in Vercel and as Supabase secrets.
3. Tools: Supabase CLI (`brew install supabase/tap/supabase`, then `supabase login`), `psql` (`brew install libpq && brew link --force libpq`), Vercel CLI (`npm i -g vercel`, then `vercel login`). None of the scripts needs a secret in a file: the database URL is passed on the command line for one run.
4. Secrets (you enter them yourself; this repo never sees them):
   ```bash
   supabase secrets set --project-ref <ref> ALLOWED_ORIGINS="https://your-site"      # exactly the SITE_URL origin
   supabase secrets set --project-ref <ref> GITHUB_TOKEN="<fine-grained, public-repo read only>"
   supabase secrets set --project-ref <ref> EMBED_SWEEP_SECRET="<24+ random characters>"
   # preview project only:  supabase secrets set --project-ref <ref> ALLOW_LOCALHOST=true
   ```

## 1. Preview, in this order

| Step | Command | What it does |
|---|---|---|
| 1 | `DATABASE_URL='<preview session-pooler URL>' node scripts/deploy/preflight.mjs --env preview --fresh` | The preview project is brand new, so this checks it is **empty** and the extensions are available. Saves a record. (For a database that already has data, leave out `--fresh`.) |
| 2 | `node scripts/deploy/migrate.mjs --env preview --full` | Prints the plan: **every** migration 001 → 048 in order (not 003, the demo seed), each on its own, so 008, 011, 020, 026, 028, 030, 032, 034, 036 and 039 (which add enum values) run alone as they must. Changes nothing. |
| 3 | `DATABASE_URL=… node scripts/deploy/migrate.mjs --env preview --full --apply` | Applies them one at a time and checks each. Stops at the first problem; resume with `--from <number>`. |
| 3b | `node scripts/deploy/diagnose.mjs --env preview` | **Read-only.** Every migration 038–048 must say APPLIED, and the whole public schema (tables, functions, triggers, policies, indexes) is compared with the expected inventory in `supabase/expected-schema.json`; Row Level Security on every table; a signed-out visitor reads nothing. Use it on production too. (Asks for the database password; or set `DATABASE_URL`.) |
| 4 | `node scripts/deploy/functions.mjs --env preview --apply` | Checks the secrets exist (names only), then deploys `embed`, `github-verify`, `github-activity`. |
| 5 | Dashboard steps in section 3 below (GitHub OAuth, redirect URLs, SMTP, embedding sweep). | |
| 6 | `node scripts/deploy/health.mjs --env preview` | Read-only: Auth up, every new table and function present, RLS on, functions locked down, CORS right. |
| 7 | `node scripts/deploy/build-web.mjs --env preview` | Builds locally with the preview settings only (ignores `.env`) and inspects the bundle. |
| 8 | In Vercel, set `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_KEY` for the **Preview** environment only, then `vercel deploy` (a preview deployment) | |
| 9 | `node scripts/deploy/smoke.mjs --env preview --url https://<the preview URL>` | Headers, CSP, deep links, assets, bundle scan. |
| 10 | Three confirmed accounts (below), then `BETA_FOUNDER_EMAIL=… BETA_FOUNDER_PASSWORD=… (builder, outsider too) node scripts/beta/acceptance.mjs --env preview --cleanup` | The whole journey through the real preview backend. |
| 11 | The manual checklist in section 4 (browser, two windows). | |

Rehearsal without any account: `node scripts/deploy/serve-local.mjs dist 8080` serves a build with Vercel's headers; `npm run test:acceptance` runs the journey against the real SQL behind a stand-in API.

## 2. Production: only after preview is clean

Production staging: after `build-web.mjs --env production`, run `node scripts/deploy/stage-vercel.mjs --env production`; it refuses a placeholder `SITE_URL` and writes the SEO tags, `sitemap.xml` and `robots.txt` for the real domain. Repeat the table with `--env production`, and for every changing step add `--apply --confirm-production <production project ref>`. For an existing database (production) the order is always 038 → 039 (alone) → 040 → … → 048, applying only what the diagnostic shows is missing. Production is **not** a new project: do not use `--fresh` or `--full` (the scripts refuse). First run `supabase/diagnose.sql` (see `docs/MIGRATION_STATE.md`), take and verify a backup (`docs/RECOVERY.md`), then apply only what is missing with `migrate.mjs --from <number>` (dry run first). Before that step take or confirm a backup (section 5). Vercel: set the two variables for **Production** only, then `vercel --prod` only when you have approved it. Run `smoke.mjs` and `health.mjs` against production (both are read-only), and run the acceptance script against **preview**, not production (it writes test data). On production do the manual checklist with three real accounts you create and later delete.

## 3. Dashboard steps (no script can do these)

1. **Authentication → Sign In / Providers → GitHub:** enable; paste the Client ID and Secret from your GitHub OAuth app (GitHub → Settings → Developer settings → OAuth Apps; callback `https://<ref>.supabase.co/auth/v1/callback`). Turn on **Allow manual linking**.
2. **Authentication → URL Configuration:** Site URL = your site; Redirect URLs = `https://<site>/**`, `assembly://reset-password`, `assembly://github-linked` (and `http://localhost:8081/**` on the preview project only).
3. **Authentication → SMTP:** a real sender (Resend, Postmark, SendGrid…). Turn **Confirm email** on. Review the email texts.
4. **Authentication → Rate Limits and Bot protection:** review the limits; decide on CAPTCHA (Turnstile or hCaptcha). The app does not render a CAPTCHA widget yet, so turning it on needs a small code change first; for a 20–50 person invite-only beta, email confirmation plus the limits is reasonable.
5. **Database → Extensions:** `vector`, `pg_trgm`, `unaccent`, `pg_cron`, `pg_net`.
6. **Embedding sweep:** the SQL block in `docs/LAUNCH_SETUP.md` (uses the `embed_sweep_secret` Vault secret).
7. **Admin:** `insert into admins (user_id) values ('<your profile id>');`
8. **Backups:** Database → Backups: confirm daily backups; consider Point-in-Time Recovery before inviting people.

### GitHub OAuth, exactly

1. github.com → **Settings → Developer settings → OAuth Apps → New OAuth App**. Application name: Assembly. Homepage URL: your site. **Authorization callback URL: `https://<project-ref>.supabase.co/auth/v1/callback`** (the Supabase address, not your site). Create it, then **Generate a new client secret**.
2. Supabase → Authentication → Sign In / Providers → GitHub: enable, paste the Client ID and Client Secret (they live only there; never in this repo, in Vercel or in chat). Turn on **Allow manual linking** (connects GitHub to the existing account instead of creating a new one).
3. Scope: the app asks for `read:user` only (read the public profile and id). It never writes to GitHub.
4. **`GITHUB_TOKEN`** (a different thing, for the Edge Functions): github.com → Settings → Developer settings → **Fine-grained personal access tokens** → resource owner: you; repository access: **Public repositories (read-only)**; no other permissions. Set it with `supabase secrets set GITHUB_TOKEN=… --project-ref <ref>`. Without it GitHub allows only 60 calls an hour for everyone.
5. Redirects: `https://<site>/github-linked` is what the web app returns to; it is covered by `https://<site>/**` in Supabase's Redirect URLs. The phone app keeps `assembly://github-linked`.
6. Use one OAuth App for production and a separate one for the preview project (their callback URLs differ).

## 4. Manual checklist for the preview (about 40 minutes, two browser windows)

The acceptance script covers the database and API rules. These need a browser:
- [ ] Sign up with a new email, confirm it from the email, land on `/sign-in`, sign in; reload: still signed in; sign out and in.
- [ ] Forgot password: the email arrives, the link opens `/reset-password`, the new password works.
- [ ] Onboarding (six steps on desktop). Skip GitHub once; connect it on another account (you return to the app, the profile shows the account).
- [ ] Discover: scores, filters, search a typo ("reakt"), save a project, open it by pasting its URL in a new tab.
- [ ] Create a project (4 steps), publish, see it in Discover from the second account.
- [ ] Apply (with Save draft), then accept from the founder window; both open the workspace.
- [ ] Two windows: a direct message and a team message each way arrive **live** (no refresh), unread counts and "online" update, a send while offline shows "Not sent" and retries.
- [ ] Tasks: create, assign, move through the board, a blocked task; weekly check-in with a real GitHub PR link and "Check on GitHub".
- [ ] Contribution review: acknowledge, ask to clarify, answer. Retrospective, notification preferences, planned absence.
- [ ] Upload an avatar and a project cover: both render after reload. (CSP: watch the browser console for "Refused to…".)
- [ ] Ship, open the showcase from both accounts; the Verified Builder badge rules.
- [ ] Outsider account: open a private workspace URL, a private conversation URL, a task URL: nothing is shown.
- [ ] Refresh on every page; back and forward; open each deep link in a fresh tab signed in and out; go offline mid-session; let a session expire (sign out in another tab).
- [ ] Delete a throw-away account (Settings → Delete account); sign-in is gone and nothing breaks for its former team.
- [ ] Mobile browser at 390px and a tablet at 768px: no clipped or overlapping content.

## 5. Backups, rollback and recovery

- **Before production migrations:** on the Free plan the dashboard offers no backups, so use ours: `node scripts/backup/backup.mjs --env production --files`, then `verify.mjs`, then store a copy off the machine (`docs/RECOVERY.md`). Do not migrate without one.
- **A migration fails:** `migrate.mjs` stops at that file. The files are additive and safe to re-run (tested, including on a 037 database with data, `supabase/tests/upgrade.test.mjs`). Fix the cause, run again with `--from <number>` (that file and every later one).
- **You need to undo 041–048:** `supabase/rollback_041_048.sql` (read its header first). It drops the new tables, triggers and functions, **deleting their data**, and keeps the added columns. It is tested: older data and functions survive and 041–048 apply again afterwards (`supabase/tests/rollback.test.mjs`). It does not undo 038 or 040: restore from the backup for those.
- **Restore from backup:** Dashboard → Database → Backups → Restore (this replaces the project's data with the backup; do it on a copy first if you can).
- **A bad web deploy:** Vercel → Deployments → pick the last good one → **Promote to Production** (instant, no rebuild).
- **A bad function deploy:** redeploy the previous version of the file (`git`/your copy) with `functions.mjs --apply`; function secrets are unaffected.
- **Leaked key:** rotate it in the dashboard (publishable key rotation needs a new web deploy; the service-role key and `GITHUB_TOKEN` are server-side and never in the web build, which the build script checks).

## 6. Monitoring (decisions for you)

The app writes nothing to a remote log today. Before the beta: an uptime check on the site and on `https://<ref>.supabase.co/auth/v1/health` (UptimeRobot or Better Stack, free); read **Edge Function logs** in the dashboard after each deploy; Supabase **Logs → Postgres / API** for errors; and decide on a browser error reporter (Sentry needs an account and a DSN, which I cannot create; once you have one, adding it is a small change).
