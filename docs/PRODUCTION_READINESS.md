# Assembly web: production readiness report

**Date:** 19 December 2026 · **Scope:** the web app in `~/newApp1/engineered`, against PRD v3 · **Launch decision: NOT READY yet. Ready for a limited beta once the owner steps in section 10 are done and the manual checklist in section 7 passes.**

Nothing in this report was run against production. No migration was executed, no function was deployed, no site was published, and no account was created. Everything below was verified on the local build, an in-memory copy of Postgres that runs the real migrations (with RLS), and mock data in a browser.

---

## 1. Audit: what is actually in the code

- Expo SDK 58 app; the web build is a static single-page app (`npm run build:web` → `dist/`). Web-only code is in `.web.ts(x)` files; native bundles contain none of it.
- Backend: 46 migrations. Production is at 037 (per the PRD; not verified from here). 0038–048 are additive: new tables, columns, functions, policies, triggers. The only `delete` statements are inside application functions (disconnect GitHub, re-index search). Nothing drops a table, column or type, nothing rewrites existing rows, and every migration uses `if not exists` / `create or replace` / `drop … if exists`, so they can be re-run.
- Dependencies between migrations: 038 needs 037. **039 adds an enum value and must run alone**; 040 uses it. 042 needs the `vector` extension; 043 needs `pg_trgm` and `unaccent`; 040 and the sweeps need `pg_cron`; push and the embedding sweep need `pg_net`.
- Edge Functions: `embed`, `github-verify`, `github-activity`. All three check the caller's JWT. `embed`'s bulk sweep only accepts the service-role key. They need `GITHUB_TOKEN` for a usable GitHub rate limit.
- Secrets: the browser build contains only the public (publishable) Supabase key. The word "service_role" appears in the bundle only inside the Supabase client library's own key-prefix check. No GitHub token or service key is in `src/`, `dist/` or `.env`.

## 2. Fixes made in this pass (exact files)

| # | Severity | Finding | Fix |
|---|---|---|---|
| 1 | **Critical** | `supabase/migrations/046_priority_features.sql` rebuilt `push_notification()` from an *older* version (021). Running it would have replaced the wording for about 20 notification kinds (mentions, check-in reminders, contribution reviews, sprint start, task comments, replies, intro chats, expiry…) with a generic "You have a new notification". My earlier tests did not catch it. | 046 now starts from the latest definition (037) and adds only the mute check and direct messages. New test **N6** in `supabase/tests/priority.test.mjs` fails if any of those kinds loses its wording. |
| 2 | Medium | `supabase/functions/github-activity/index.ts` had no cool-down. GitHub's search API allows about 30 calls a minute for the whole token, so one project refreshing repeatedly could break verification for everyone. | Returns "Synced a moment ago" if the project was synced in the last 60 s. |
| 3 | Medium | `docs/WEB.md` omitted `https://<domain>/sign-in` from the Supabase redirect list. The app sends sign-up confirmation links to `/sign-in?mode=in` (`src/lib/auth.tsx`), so confirmation emails would have fallen back to the Site URL. | Added to the list. |
| 4 | Low | No way to check production before migrating. | New read-only `supabase/preflight.sql` (extensions available, 037 present, 039 done, row counts for before/after). Tested for syntax locally. |
| 5 | Test gap | No test that deleting an account works with the new tables. | New test **D1** (deletion cascades preferences, absences, reflections). |

## 3. Backend deployment guide (owner steps; none were run)

Do these in order. Stop if any step fails.

1. **Backup.** Supabase Dashboard → Database → Backups. Confirm a recent backup exists (and whether your plan includes point-in-time recovery). If you are on a plan without backups, export first: `supabase db dump --linked -f backup-$(date +%F).sql`. Do not continue without one.
2. **Preflight.** Run `supabase/preflight.sql` in the SQL Editor. Note the row counts. Enable any extension it reports missing (Database → Extensions): `vector`, `pg_trgm`, `unaccent`, `pg_cron`, `pg_net`.
3. **Migrations, each pasted and run separately, in this order:** `038`, then **`039` on its own**, then `040`, `041`, `042`, `043`, `044`, `045`, `046`, `047`, `048`. After each, run `supabase/check_migrations.sql`; each row should flip to done. Re-run preflight at the end and compare row counts (they should be equal or higher; nothing is removed).
4. **Edge Functions** (from `engineered/`): `supabase login`, `supabase link --project-ref <ref>`, then `supabase functions deploy embed`, `… github-verify`, `… github-activity`. Then `supabase secrets set GITHUB_TOKEN=<fine-grained token, public-repo read only>`. Never put this in the app or in `.env`.
5. **Embedding sweep:** make up a random secret of 24+ characters; store it in Vault as `embed_sweep_secret` and as the function secret `EMBED_SWEEP_SECRET`, then schedule the `cron.schedule('assembly-embed-sweep', …)` block in `docs/LAUNCH_SETUP.md` (it sends the secret in an `x-sweep-secret` header). Check `select * from cron.job;` and the function logs after 10 minutes.
6. **GitHub OAuth:** GitHub → Settings → Developer settings → OAuth Apps. Callback URL `https://<project-ref>.supabase.co/auth/v1/callback`. Put the Client ID and Secret only into Supabase → Authentication → Providers → GitHub. Turn on "Allow manual linking".
7. **Supabase URL Configuration:** Site URL `https://<your-domain>`. Redirect URLs: `https://<your-domain>/**` (or the three pages `/sign-in`, `/reset-password`, `/github-linked`), the same with `http://localhost:8081` for development, and keep `assembly://reset-password` and `assembly://github-linked` for the phone app.
8. **Email:** connect a real SMTP sender (the built-in one is heavily rate-limited) and review the confirmation and reset email text. Decide whether email confirmation is required.
9. **Moderation:** insert yourself into `admins` (see `docs/LAUNCH_SETUP.md`).
10. **If a migration fails:** the SQL Editor normally runs a pasted script as one batch, but check what a failed run left behind (`supabase/check_migrations.sql`) before re-running. The files are written to be re-run safely, so fix the cause and run the same file again. To undo a migration that succeeded, restore from the step 1 backup; there are no down-migrations. Migrations 041–048 only add objects, so the app keeps working if you stop part-way (the screens for preferences, retrospectives and availability show a plain "isn't switched on yet" message when their table is missing; this was checked in code, not against a database without those tables).

### 3a. Edge Function origins (CORS): set these secrets before deploying the functions

The functions answer only the browser origins you list. A browser request from any other origin (including the opaque origin `null`) is refused with 403 before any function code runs; an allowed origin gets its own origin echoed back (never `*`) with `Vary: Origin`, on success and error responses alike. Requests with no `Origin` header (the phone app, the database's scheduled embedding sweep, curl) are not browsers; they are not affected by these rules, and each function still authenticates them (a signed-in user's token, or the service-role key for the sweep). **CORS is a browser rule, not authentication.**

Settings (all are Supabase secrets; the values below are **examples only, replace them with your real domain**):

```bash
# Production: exact https origins only, comma-separated, no paths, no wildcards.
supabase secrets set ALLOWED_ORIGINS="https://app.example.com,https://www.example.com"
# Production: leave ALLOW_LOCALHOST unset (it is OFF unless it is exactly "true"). A typo such as "ture" also leaves it off.
supabase secrets unset ALLOW_LOCALHOST
# Do NOT set ALLOWED_ORIGIN_PATTERNS on production (see the warning below).
supabase secrets list        # shows names only
```

Development or a separate preview Supabase project only:

```bash
supabase secrets set ALLOW_LOCALHOST=true                                        # http://localhost[:port] and http://127.0.0.1[:port]
supabase secrets set ALLOWED_ORIGIN_PATTERNS="https://assembly-*-example.vercel.app"   # EXAMPLE: one "*" = one hostname label
```

How the rules behave (all covered by tests):
- **Nothing set = nothing allowed.** Fails closed, including localhost.
- `ALLOWED_ORIGINS` entries must be plain `https://host[:port]` origins. Entries with a path, a wildcard, `http://`, spaces or any other junk are **ignored**, never partly honoured. Matching is exact and case-insensitive (`https://app.example.com.evil.io`, `https://app.example.com@evil.com` and other port or scheme variants do not match).
- `ALLOW_LOCALHOST` is on only when it is exactly `true`. It matches `localhost` and `127.0.0.1` over `http` (any port) and nothing that merely contains those words.
- `ALLOWED_ORIGIN_PATTERNS` accepts only `https://<text>*<text>.vercel.app` with exactly one `*`, standing for one hostname label (no dots), no port, no path. Anything broader (`*`, `https://*`, other domains, two wildcards, `http`) is ignored.
- **Warning about patterns:** anyone can create a Vercel project whose name fits a pattern such as `assembly-*-example`, so a pattern is spoofable. Never use it on the production project. Use a separate Supabase project for previews and put the pattern there.
- A function that throws returns a JSON 500 that still carries the CORS headers, with no internal message.

Changing a secret takes effect when the function next starts; redeploy the functions after setting them. The rules are in `supabase/functions/_shared/origins.ts` and `_shared/cors.ts`, and the tests are in `tests/unit/origins.test.ts` (13 tests; I checked that they fail when the rules are weakened).

**Gateway and API keys (resolved by design, not by testing):** `embed` is deployed with `verify_jwt = false` (`supabase/config.toml`) and authenticates every caller itself: a signed-in user's token (checked with Supabase Auth) or the `x-sweep-secret` header. So it works whichever API-key format the project uses. `github-verify` and `github-activity` keep the gateway's JWT check; every browser call to them carries a signed-in user's token. The health script (`scripts/deploy/health.mjs`) checks that `embed` answers 403, not a gateway 401, to an unauthenticated request, which tells you the setting took effect.

## 4. Web deployment guide (Vercel; nothing deployed)

Needs from the owner: a Vercel account, a project linked to this code, and the domain.

```bash
cd ~/newApp1/engineered
export PATH="$HOME/.local/node/bin:$PATH"
npm install -g vercel
vercel link                                # create/link the project (Framework: Other)
vercel env add EXPO_PUBLIC_SUPABASE_URL production
vercel env add EXPO_PUBLIC_SUPABASE_KEY production   # the publishable key only, never service_role
vercel --prod                              # only after the owner approves
```

`vercel.json` already sets the build command, output folder `dist`, the single-page-app rewrite, one-year caching for hashed files, and security headers: a **Content-Security-Policy** (explained in `docs/WEB.md`), HSTS, `nosniff`, referrer policy, `X-Frame-Options: DENY` and a permissions policy.

**Environment variables (the complete list):**

| Where | Name | Value | Secret? |
|---|---|---|---|
| Vercel (build) | `EXPO_PUBLIC_SUPABASE_URL` | `https://<project-ref>.supabase.co` | No, it is in the browser |
| Vercel (build) | `EXPO_PUBLIC_SUPABASE_KEY` | the **publishable** key (`sb_publishable_…`) | No, designed to be public; RLS protects the data |
| Supabase secrets | `GITHUB_TOKEN` | fine-grained token, public-repo read only | **Yes** |
| Supabase secrets (production) | `ALLOWED_ORIGINS` | your real https origin(s), see 3a (example only: `https://app.example.com`) | No |
| Supabase secrets (dev or preview project only) | `ALLOW_LOCALHOST=true`, `ALLOWED_ORIGIN_PATTERNS` | see 3a | No; leave both unset on production |
| Supabase Vault | `service_role_key` | the service-role key, for the embedding sweep | **Yes**; never in Vercel, the app or `.env` |

Supabase provides `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` to the functions itself. The variables are inlined at build time, so redeploy after changing them. Then add the domain in Vercel → Domains, follow its DNS instructions, and confirm HTTPS. Roll back from Vercel → Deployments → "Promote" an earlier build.

Verify on the real URL: open `/`, `/discover`, a deep link such as `/project/<id>` in a fresh tab (should load, or go to sign-in and return), refresh on a nested page, and check the browser console for errors.

**Measured production bundle (local build):** `entry` 1.14 MB raw / 298 KB gzip, shared chunk 1.63 MB raw / 380 KB gzip (about 2.8 MB raw, about 680 KB gzipped for first load); route chunks are each under 120 KB raw. Fonts load only Geist (4 weights), Geist Mono (2) and Newsreader 500. The extra Newsreader files in `dist/assets` are never requested. Not yet done: Brotli measurement (Vercel serves Brotli), image optimization (project images are user uploads), and a Lighthouse run on the deployed URL.

## 5. Testing report (actual results, 19 Dec 2026)

| Check | Result |
|---|---|
| TypeScript | clean |
| Unit tests | 236 pass (13 for the origin and CORS rules, 12 for the deployment safety rules) |
| Component tests | 232 pass (12 suites) |
| Database tests | 24 suites, 818 checks, 0 failed (new: abuse limits, the 037→048 upgrade path, the rollback) |
| Edge Function integration (`npm run test:edge`) | 31 checks: the real function code on Deno, with the real SQL functions in PGlite. **Mocked:** the Supabase API layer, GitHub, the embedding model |
| Beta acceptance, mock mode (`npm run test:acceptance`) | 49 checks of the whole founder / builder / outsider journey through supabase-js. **Mocked:** the Supabase API layer (the SQL behind it is real) |
| Edge Functions under Deno 2.9.9 (local, temp copy, fake Supabase address) | CORS layer and unauthenticated paths of all three functions exercised with real HTTP requests: no Origin, allowed origin, preflight, disallowed origin, `null`, lookalike, localhost on/off/typo, nothing configured, malformed lists. All behaved as specified. |
| CSP check (`scripts/csp-check.mjs`) | 12 policy probes (fetch, WebSocket, image allow/deny) and 21 pages: no violations |
| Bundle scan | no JWTs, tokens, private keys, `.env`, source maps or demo-backend data; only the Supabase URL and the publishable key |
| Lint | 32 errors, identical to the known baseline; none new |
| Web, iOS, Android exports | all three succeed |
| Browser scan, mock data | the scan's page list (main screens plus the new ones) × 5 widths (1920, 1280, 1024, 768, 390): no horizontal overflow and no page errors |
| Responsive spot checks | Home 1920, Discover 1280/1024/768, Home 390 (phone layout), Board with task dialog at 1440/768/390 |

### 5a. What is and is not verified for the Edge Functions

- **Executed under the real Deno runtime:** the shared CORS wrapper and the early, unauthenticated paths of `embed`, `github-verify` and `github-activity` (they start, answer, refuse and return the right headers).
- **Not executed:** anything that talks to Supabase (the signed-in paths, RLS interaction, `record_github_check`, `store_embedding`), GitHub API calls, the `embed` model (`Supabase.ai` is a stub in my test), the function cool-down against a real `github_activity` table, and Supabase's own Edge Runtime and gateway (plain Deno was used). **The functions are therefore not fully tested.** Test them after deploying, on the preview project.

Not run: any test against production, a signed-in browser test, a physical phone, keyboard-only and screen-reader passes beyond the earlier focus-ring check, a reduced-motion check in a real browser.

## 6. Security report

### 6.0 Issues found in the final audit (ranked) and what was done

| # | Severity | Issue | Resolution |
|---|---|---|---|
| 1 | High | `ALLOW_LOCALHOST` failed **open**: any value other than `false` (for example `0`, `no`, or a typo) kept localhost allowed, and leaving it unset allowed it too. | It is now off unless exactly `true`; unset or malformed means off. 3 tests, mutation-checked. |
| 2 | High | A wildcard preview pattern such as `https://assembly-*-team.vercel.app` can be matched by anyone who creates a Vercel project with a fitting name. The first version also accepted patterns on any domain. | Patterns are limited to `*.vercel.app`, one `*`, no port or path; docs say never to use them on production. |
| 3 | Medium | A handler that threw returned a 500 with no CORS headers, so the browser would show a CORS failure instead of the error. | `withCors` catches it and returns a JSON 500 with the CORS headers and no internal detail. |
| 4 | Medium | `img-src https:` let any user-controlled image URL load from any host (the showcase API accepts any `https://` screenshot URL), which is a tracking-pixel route. The app itself only ever shows images it uploaded to Supabase Storage. | `img-src` is now `'self' data: blob: https://*.supabase.co`. Unneeded `data:` removed from `font-src`. |
| 5 | Medium | Malformed `ALLOWED_ORIGINS` entries (`*`, `http://…`, paths) were kept as exact strings. | Entries are validated; invalid ones are dropped. |
| 6 | Low | Origin and setting comparison was case-sensitive. | Both sides are lower-cased (fails closed before, and now matches correctly). |
| 7 | Info | The embedding sweep returns the database error text to its (service-key) caller. | Left as is: only the service-role key can reach it. |

### 6.1 Verified locally

In-memory Postgres with RLS and simulated users:
- Every public table has RLS enabled; every `SECURITY DEFINER` function pins `search_path`; functions callable by signed-out users are trigger functions or return only a boolean.
- Signed-out users read **zero** rows from `profiles`; the "readable" policies on profiles, projects, members, vouches, roles, updates and similar tables are for signed-in users only.
- Outsiders cannot read team-only data, other people's retrospectives or absences, or other people's notification preferences (priority suite, 26 checks); earlier suites cover messages, tasks, contribution review fields and impersonation.
- Account deletion cascades through the new tables (D1).

Open concerns (none confirmed as exploited, all need a decision or a setting):
- **Sign-up and message abuse:** no CAPTCHA, and rate limits depend on Supabase Auth settings I cannot see. Any signed-in account can read all profiles by design. Report and block exist; there is no per-user rate limit on applications or messages beyond the 48-hour expiry and one application per role.
- **Edge Functions:** no per-user rate limit on `embed` (cheap) or `github-verify` (one GitHub call per request, and the shared token can be exhausted). CORS is now restricted to the origins you configure (section 3a).
- **Content-Security-Policy added** (`vercel.json`) and tested with 12 allow/deny probes and 21 pages under that exact policy with the demo backend: no violations. Still to confirm on a Vercel preview with the real Supabase: Realtime (WebSocket), uploads, GitHub connect.
- **Unverified here:** that production is really at 037, that backups and point-in-time recovery are enabled, SMTP and Auth rate-limit settings, uptime monitoring, error logging (the app has none beyond the browser console), the GitHub OAuth app.

## 7. Manual test checklist (needs real accounts; not done)

Use three accounts: A founder, B builder, C outsider. Test on the deployed URL.

1. A signs up (confirmation email arrives, link lands on `/sign-in`, signs in). 2. A finishes onboarding. 3. A creates and publishes a project with two roles. 4. B signs up and onboards (try the GitHub step too, then also skip it on another account). 5. B finds A's project in Discover and sees a match %. 6. B applies with a first-week plan; applying twice is refused. 7. A opens the application, sees hours and fit, accepts. 8. Both open the workspace. 9. A and B exchange a direct message and a team discussion post with an @mention; unread counts and read receipts update live in both windows. 10. A creates tasks and assigns one to B. 11. B moves it to In Review. 12. B submits a weekly check-in (Completed with a link and "my part"). 13. A acknowledges it. 14. The contribution shows Acknowledged, and a GitHub link shows the right verdict. 15. A starts the next sprint after a review; both write a retrospective. 16. A ships the project; both see the showcase with who acknowledged what. 17. Check My progress, notification preferences, availability and planned absences for both. 18. Delete the throw-away account and confirm sign-out works.

Boundaries (C must fail each): read the project's discussion; read A and B's messages; edit a task; change a contribution's status; post as B; read B's retrospective or absences; open the workspace by URL. Also: let an application expire (or ask the owner to set a short one in a test project), refresh on every main page, open each deep link in a new tab signed out and signed in, browser back/forward, go offline and send a message then reconnect, expire the session, fail the GitHub connection, and check empty states on a brand-new account.

## 8. Feature audit summary

| Area | Verified against production? | Verified locally | Needs production setup | Known gaps |
|---|---|---|---|---|
| Sign-up, sign-in, reset, delete | No | DB tests, forms in browser (mock) | Redirect URLs, SMTP | |
| Onboarding (web 6 steps) | No | Browser (mock) | | Handle can't be chosen (PRD) |
| Home, Discover, match, saved, search | No | Unit/DB tests, browser (mock) | 041, 042 and 043 for measurement and server search | Fallback on-device search stays |
| Embeddings / A/B | No | DB tests | 042, `embed`, sweep | No real traffic, so no data |
| Projects, Apply, Applications | No | DB + browser (mock) | | |
| Build: board, roadmap, tasks, team, contributions | No | DB + browser (mock) | | Task dialog is a centred form, not the design's side drawer |
| GitHub verification | No | Unit + DB | 044, functions, OAuth, token | |
| Messaging, discussion, presence | No | DB tests; realtime only in mock | 045, Realtime enabled | Offline outbox is lost if the tab closes |
| Ship, showcase, badge | No | DB + browser (mock) | 038 | Showcases are signed-in only |
| My progress, health, team composition | No | Unit + browser (mock) | | |
| Retrospectives, notification prefs, availability | No | 26 DB checks | **046** | No card for teammates' absences; retrospective sits on the overview page |
| Push notifications | No | | EAS build | Not available in browsers |

## 9. Remaining blockers

**Critical (before anyone uses it):** (1) migrations 0038–048, Edge Functions, OAuth and redirect URLs are not on production; (2) there has been no signed-in test against real data, so production behaviour is unproven; (3) no confirmed backup.
**High:** (4) Supabase Auth rate limits, CAPTCHA and SMTP not configured or verified; (5) no error logging or uptime monitoring; (6) Edge Function abuse limits (medium-high with only 20–50 users, higher later).
**Medium:** (7) task dialog differs from the design's side drawer; (8) CSP and CORS need one preview-deployment check with real Supabase (section 3a, WEB.md); (9) teammates' absences card, retrospective sub-page; (10) Lighthouse/Brotli/accessibility passes not done; (11) the privacy policy and terms need a lawyer's review and public URLs (`src/lib/legal.ts` support email unset).
**Low:** (12) Demo Day in the Discover sub-nav and other small design differences listed in PRD §5.11; (13) unused Newsreader font files in `dist`.

## 10. Launch decision and next exact actions

**Decision: Not ready today.** The code builds, tests pass and the issues I found are fixed, but the product has never run against production data. After steps 1–9 below and a passing manual checklist it is **ready for a limited beta (20–50 students)**.

Owner actions, in order:
1. Confirm a backup exists (section 3, step 1). 2. Run `supabase/preflight.sql` and send me the output. 3. Approve running migrations 0038–048 (or run them yourself per section 3). 4. Deploy the three functions and set `GITHUB_TOKEN`. 5. Create the GitHub OAuth app and enable the provider. 6. Choose and add the domain; set Supabase Site URL and redirect URLs. 7. Connect SMTP; review Auth rate limits and decide on CAPTCHA. 8. Create three test accounts (or approve me creating them) and run the checklist. 9. Approve the Vercel production deploy with the real environment variables. 10. Decide on monitoring (for example Sentry and an uptime check) and on the task-drawer redesign.


---

## 11. Final preparation pass (19 December 2026): what changed

| Finding | Severity | Resolution |
|---|---|---|
| The embedding sweep authenticated with the service-role key, which may not match what Vault holds or what the gateway accepts when a project uses the newer API keys. | High | The sweep now proves itself with a shared secret header (`x-sweep-secret` / `EMBED_SWEEP_SECRET`, constant-time compare, 24+ characters); the service-role key still works as a fallback. `embed` is deployed with `verify_jwt = false` (`supabase/config.toml`) because it checks every caller itself. |
| No ceiling on messages, replies, comments, updates or applications from a signed-in account. | High | Migration **047**: 30 messages or comments a minute, 20 updates and 10 applications an hour per person, API requests only (server inserts are never limited). 9 tests. |
| `github-verify` asked GitHub again on every press; `embed` recomputed unchanged text. | Medium | A verdict from the last 20 seconds is returned from the database; `embed` skips the model when the source text is unchanged. Both tested against the real function code. |
| No test of the real upgrade (a 037 database with data receiving 038–048), and no rollback. | Medium | `supabase/tests/upgrade.test.mjs` (12 checks: no row lost or changed, push wording intact, safe to run twice) and `supabase/rollback_041_048.sql` with `supabase/tests/rollback.test.mjs` (8 checks). |
| Deployment was a list of manual steps that could be pointed at the wrong project. | Medium | `scripts/deploy/*` and `docs/DEPLOY.md`: explicit `--env`, dry run by default, production needs its project ref typed back, database URLs and `--url` are checked against the chosen environment, preview and production must differ, builds ignore `.env`. 12 unit tests. |
| The journey and the outsider boundaries existed only as database tests. | Medium | `scripts/beta/acceptance.mjs`: 49 checks through supabase-js with a founder, a builder and an outsider. Runs against a real preview project or, with `--env mock`, against the real SQL behind a stand-in API. |
| No error logging. | Medium | Migration **048** adds a small error log; the web app reports uncaught errors and render crashes to it (signed-in users only, credentials and emails blanked, throttled). You read it with `admin_list_client_errors()`. 11 database tests and 3 unit tests. Phones have none yet. Uptime monitoring still needs an account (`docs/BETA.md` §3). |

**What is real and what is mocked in each test:** database tests, upgrade and rollback: real migrations in PGlite (an in-memory Postgres, not Supabase's Postgres: extensions, roles and RLS are the same engine, but not Supabase's own setup). Edge test: real function code on Deno, real SQL, **mocked** Supabase API, GitHub and embedding model. Acceptance in mock mode: real SQL, real supabase-js, **mocked** API server. Nothing here exercised Supabase's gateway, PostgREST, Auth, Realtime, Storage or GitHub. **No Docker is installed on this machine, so the Supabase CLI's local stack could not be started.** The first real-runtime test will be the preview deployment.

**Storage review:** avatars and covers are public-read buckets limited to 5 MB and JPEG/PNG/WebP, writable only in your own folder; team files are private, 15 MB, members only (migrations 001, 012, 017). Nothing to change.

**Access found on this machine:** no Supabase CLI, no Vercel CLI, no `psql`, no Docker, no connected accounts. Nothing was deployed or contacted.


---

## 12. Infrastructure pass (19 December 2026): production state, backups, preview

**Production migration state:** known only in part (`docs/MIGRATION_STATE.md`). Confirmed: 037 applied, 039 not applied, existing data (15 profiles, 13 projects, 9 applications, 2 check-ins), Free plan with no backups. Unknown: which of 038 and 040–048 exist. The earlier preflight row only said that *some* object from 041–048 exists. New `supabase/diagnose.sql` answers it per migration and per object (also by the exact text of rewritten functions); tested on states from 037 to 048, on drift, and on real PostgreSQL 16. **Next: run it and send the result.** No migration reads, updates or deletes existing rows (scan of every statement plus the upgrade test).

**Backups without Pro:** `scripts/backup/` (backup, verify, restore with count comparison) and `docs/RECOVERY.md`. **Tested end to end on a real PostgreSQL 16 server with the real `pg_dump`, `pg_restore` and `psql`** (33 checks, `npm run test:backup`): backup, tamper detection, restore into a second empty database built from the migrations, 14 tables compared with the backup, password hashes and identities restored, triggers not re-fired, files re-uploaded with matching contents, refusal of non-empty targets, the wrong project, and production. **Not tested:** Supabase's own permissions for restoring (`session_replication_role`) and a real Supabase project; the drill in `docs/RECOVERY.md` §4 is where that gets proven.

**Real-PostgreSQL evidence gained** (the other tests use an in-memory Postgres): migrations 001–048 except 042 apply cleanly on PostgreSQL 16; `preflight.mjs` and `migrate.mjs` ran for real through `psql` (refusals, per-file application, a second safe run); `diagnose.sql` and its function fingerprints agree on real PostgreSQL. **042 could not be run for real** (needs the pgvector extension, absent from the test server).

**Preview infrastructure (prepared, not created):** a brand-new preview project is built with `preflight.mjs --fresh` then `migrate.mjs --full --apply` (all 001–048, enum migrations each alone; refused on production). `acceptance.mjs --env preview` now has a section of **LIVE checks** (Realtime delivery and outsider isolation, Storage uploads, public URLs, folder and type rules, the three Edge Functions through the real gateway, server search, matching). **These live checks have never run** and are the first real test of Supabase itself; email confirmation and GitHub OAuth stay manual.

**Test totals now:** unit 247, component 232, database 25 suites, edge 31 (real functions on Deno, mocked Supabase API), acceptance 49 (mock mode), backup and deploy scripts 33 (real PostgreSQL 16).
