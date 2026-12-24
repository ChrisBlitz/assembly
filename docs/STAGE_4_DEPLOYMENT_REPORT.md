# Assembly: Stage 4 deployment readiness report (website only)

**Date:** 22 December 2026 · **Scope:** the Assembly website. iOS, Android and store work are out of scope.
**Headline: the website is NOT deployed to production, and it cannot be yet.** Four things only you can provide are missing (a domain, a production hosting project, email sending, and your go-ahead for each change to the live database). Everything I could safely prepare and verify is done. Nothing in this report has changed production: the only production contact was read-only, signed-out requests using the public key.

> **Update, 23 December 2026:** the owner applied migration 049 to production. Read-only probes confirm it (new columns present; `rec_variant_of` no longer readable signed out). So the "049 is missing" items below are resolved. Still open: the 022/023 question, Edge Functions, email confirmation, providers, avatar listing (`proposed/050`), domain and hosting. See `docs/MIGRATION_STATE.md`.

## 1. Launch checklist (what a safe public launch needs)

Status words: **DONE** (verified), **READY** (prepared; needs you), **BLOCKED** (needs something only you can supply), **OPEN** (decision or work remaining).

| # | Requirement | Status | Evidence or what is needed |
|---|---|---|---|
| 1 | Production domain, DNS, HTTPS | **BLOCKED** | `deploy/production.env` still says `https://app.example.com`. No domain chosen. HTTPS is automatic once a domain is added to a Vercel project |
| 2 | Production hosting project (separate from `assembly-preview`) | **BLOCKED** | Needs your Vercel account action |
| 3 | Production web build | **DONE** (local) | `build-web.mjs --env production`: 109 files, points only at the production project, publishable key only, no secrets, no source maps, no demo data |
| 4 | Production staging and deploy folder | **DONE** (rehearsed locally) | `stage-vercel.mjs --env production` (new). Refuses the placeholder domain; rehearsed with a temporary domain, produced the right SEO tags, sitemap, robots, long-cache headers and no preview references; the rehearsal folder was deleted |
| 5 | Database migrations current | **OPEN** | See section 3. Migration 049 is missing; migrations 022 and 023 also look missing; the authoritative check needs you |
| 6 | Email: confirmation on, real sender | **BLOCKED** | Production has confirmation **OFF** (anyone can sign up with a fake address) and no email provider |
| 7 | OAuth: GitHub and Google | **READY** | Both providers are OFF on production. The sign-in page now hides Google until it is on, and no longer shows a GitHub button that did nothing |
| 8 | Edge Functions (`embed`, `github-verify`, `github-activity`) | **READY** | **Not deployed on production** (404). `ALLOWED_ORIGINS` also needs the real domain first |
| 9 | Storage, RLS, grants | **OPEN** | Probes pass (section 4); two Low fixes wait in `supabase/proposed/050_block_privacy.sql` and migration 049 |
| 10 | Backups and recovery | **OPEN** | Free plan: no automatic backups. Manual routine and restore drill exist (`docs/RECOVERY.md`); production backup before any change is **yours to confirm** |
| 11 | Monitoring and alerts | **READY** | Plan and exact checks in `docs/MONITORING.md`; none switched on (needs your accounts) |
| 12 | Privacy, terms, support contact | **OPEN** | `docs/LEGAL_REVIEW_DRAFT.md`: 12 gaps; no support email exists; the policy does not match the website |
| 13 | SEO, link previews, branding | **DONE** in code; **verified on preview** | Section 5 |
| 14 | Real-user workflow on real services | **BLOCKED** | Needs three real accounts. Not run (section 7) |
| 15 | Rollback | **DONE** (documented) | `docs/PRODUCTION_RUNBOOK.md` section 9; sequence below |

## 2. Infrastructure state

| Item | Production (`alyvuuhcvqyugnphvton`) | Preview (`sohvuzsmqyadmrhkaccz`) |
|---|---|---|
| Site | **none** | https://assembly-preview.vercel.app (deployed today with this stage's changes; smoke checks pass) |
| Domain / HTTPS | none | Vercel address, HTTPS |
| Environment separation | Enforced by scripts: every script needs `--env`; a production build refuses a preview ref and the reverse; staging checks that no file mentions the other project | same |
| Secrets in the browser bundle | None (build check passes) | None |
| Search engines | Not applicable yet. When deployed it will be indexable; the signed-in app is excluded in `robots.txt` | **Now blocked from search**: `X-Robots-Tag: noindex`, `robots.txt Disallow: /`, `noindex` meta tag (verified live) |
| Error logging | `client_errors` table exists; you must be an administrator to read it | same |
| Monitoring | none | none |

## 3. Database and backend (read-only evidence from production, 22 December)

Method: signed-out HTTP requests with the public key (the `health.mjs` script plus two small probes). No data was read or written; every table returned nothing to a signed-out visitor.

| Finding | Meaning | Action |
|---|---|---|
| Objects from migrations 041 to 048 present (including `client_errors`) | Consistent with the earlier diagnostic | none |
| **Columns and tables from migration 049 absent** (`discovery_events.ranked_with`, `applications.source_scoring_version`, `internal_email_rules` and others) | 049 is not applied | Apply per runbook 3.2 after a backup |
| **Tables `project_parts`, `bench_requests` and columns `projects.kind`, `projects.sim_url`, `project_roles.layer`, `profiles.bench`, several `milestones` proof and preview columns are not exposed** | These come from migrations 022 and 023 (the hardware track). **The current web app never reads or writes them** (checked in `src/lib/api`; `createProject` is written to tolerate this), so no website flow breaks. But it means production's migration history is not what the repository assumes, which is exactly why "the migrations passed locally" is not evidence | **You run the two read-only scripts** (below) and send me the result; do not re-run migrations blindly |
| Edge Functions: all three return 404 | Not deployed | Deploy after secrets and the real domain are set |
| Email confirmation OFF; GitHub and Google providers OFF; email sign-up on | Anyone can create accounts with fake addresses; sign-in with GitHub/Google would fail | Turn on confirmation and connect an email sender **before** any sign-up |
| `rec_variant_of` answers a signed-out request with an experiment group | The privacy leak migration 049 fixed on preview | Fixed by 049 |
| Signed-out visitors can list avatar file names (they contain user ids) | Stage 3 finding S-L2, now confirmed on production | Fixed by `proposed/050_block_privacy.sql` |

**The one thing you must run (read-only, changes nothing):** in the production Supabase SQL editor, run `supabase/check_migrations.sql` and then `supabase/diagnose.sql`, and send me the output. It names exactly which of migrations 001 to 049 are applied.

### Deployment sequence (each production-changing step needs your explicit go-ahead)

1. Choose the domain; create the production Vercel project (not yet deployed).
2. **Backup** (`docs/RECOVERY.md`): `backup.mjs --env production --files`, then `verify.mjs`; keep a copy off this machine.
3. Run `check_migrations.sql` and `diagnose.sql` (read-only); decide the exact migration list from the result.
4. Apply what is missing, **in numeric order, one file at a time, 039 alone**, with `migrate.mjs` (dry run first), then 049; re-run `diagnose.sql` until everything says APPLIED. Consider `proposed/050_block_privacy.sql` as the last step.
5. Email: connect a real sender, turn on **Confirm email**, set Site URL and redirect URLs (do this before anyone can sign up).
6. Set function secrets (`ALLOWED_ORIGINS` = the real site only; no `ALLOW_LOCALHOST`; `GITHUB_TOKEN`; `EMBED_SWEEP_SECRET`), deploy the three functions, run `health.mjs --env production` (the 12 function checks must pass).
7. GitHub OAuth app and provider (and Google if wanted), with "Allow manual linking".
8. Set the real `SITE_URL` and `ALLOWED_ORIGINS` in `deploy/production.env`; build; `stage-vercel.mjs --env production`; deploy that folder to the production project.
9. `smoke.mjs --env production --url <site>` and `health.mjs --env production`; then the real-user pass (section 7).
10. Switch on monitoring (`docs/MONITORING.md`). Invite the first cohort only after all of the above.

**Rollback (summary):** web, promote the previous Vercel deployment (instant); functions, redeploy the previous files; 049, `supabase/rollback_049.sql` (keeps data); 041 to 048, `rollback_041_048.sql` (**deletes data, avoid**); configuration, re-enter the old values (a backup does not contain them, so note each setting before changing it).

## 4. Production security verification (signed out, read-only)

| Check | Result |
|---|---|
| 50 tables probed as a signed-out visitor | 47 refused or empty, 3 not present (the 022/023 tables), **0 returned any rows** |
| Signed-out inserts into `profiles`, `projects`, `messages`, `notifications` | refused (HTTP 401). `applications` returned 400 for an empty body, which proves nothing about permissions; the permission rules for it are covered by the 810 database checks |
| Signed-out call to `delete_my_account` | refused ("permission denied") |
| Storage lists as a signed-out visitor | `project-files` empty, `project-covers` empty, **`avatars` lists real file names (finding above)** |
| Secrets in the shipped bundle | none (production build check) |
| CORS on Edge Functions | cannot be checked: the functions are not deployed |
| Realtime and signed-in permissions | **not tested**: needs accounts; the database suite covers owner, member, applicant and outsider rules against the real migrations (810 checks, 0 failed) |

No real user account was used, and nothing was tested destructively.

## 5. Public website, branding and trust

| Item | Result |
|---|---|
| What Assembly does | The sign-in page (the first thing a signed-out visitor sees) now says: *Build real projects with real teams*, one sentence, and the five steps: Discover projects → Apply to a role → Build together → Ship verified work → Showcase your contributions. Verified in a browser at 1440 and 390 |
| Page title, description, canonical, Open Graph, X card | Written into `index.html` at staging from the environment's address (`scripts/deploy/seo.mjs`, 5 unit tests). Verified live on preview |
| Social preview picture | New `public/og-image.png` (1200 × 630, on-brand), served as `image/png` |
| Favicon | The Assembly mark (16 and 32 px) |
| Touch icon | New `public/apple-touch-icon.png` from the website mark |
| Robots and sitemap | Production: public pages allowed, signed-in pages disallowed, `sitemap.xml` with the three public pages. Preview: everything blocked |
| Custom 404 | "Page not found. This link doesn't go anywhere" (verified on preview) |
| Noscript | Visitors without JavaScript and crawlers get a description of Assembly and links to the policies |
| **Branding mismatch** | The phone app icon (`assets/images/icon.png`) is a **blue "A"**, unlike the website's black-squares mark. Not used on the website; a decision for when mobile starts |
| Legal and trust | `docs/LEGAL_REVIEW_DRAFT.md`: no support email, no named owner, policy written for phones, undisclosed data uses, one inaccurate sentence, no moderation process. **Nothing published or claimed** |
| Sign-in buttons | GitHub stub removed; Google appears only when the project has it enabled (reads Supabase's public settings; 3 unit tests, 2 component tests). Reset-email notice now says "this device" instead of "this phone" |

## 6. Build and test results (final run, 22 December)

| Check | Result |
|---|---|
| TypeScript | clean |
| Lint | 52 errors, 68 warnings: **identical to before Stage 3** (none added) |
| Unit tests | 300 passed, 0 failed |
| Component tests | 298 passed, 0 failed (19 suites) |
| Database tests | 24 suites, 810 checks, 0 failed |
| Production web build (local) | succeeds; bundle checks pass |
| Preview deploy | succeeded on the second attempt (the first upload hung on a network error, so I stopped it and retried; nothing was half-published) |
| Preview smoke checks | all passed |
| Web end-to-end against real services | **not run**: needs accounts (section 7) |

## 7. Real-user workflow verification: not done

The brief asks for registration, login, onboarding, discovery, project creation, applications, acceptance, sprints, tasks, contributions, shipping, messaging, notifications and GitHub, verified against real services. **I could not do this.** It needs accounts I do not have, and production does not exist as a site. What I did verify against the real preview Auth service in Stage 3: protected-route redirects, wrong-credential and offline sign-in messages.

To do it (about 40 minutes), exactly as `docs/DEPLOY.md` section 4 lists: three confirmed preview accounts, then
`BETA_FOUNDER_EMAIL=… BETA_FOUNDER_PASSWORD=… node scripts/beta/acceptance.mjs --env preview --cleanup` (you type the passwords in your own terminal), then the browser checklist with two windows.

## 8. Monitoring and recovery

Written, not switched on. `docs/MONITORING.md` lists four uptime checks (site, assets, Auth, API), the daily and weekly routine, what each alert means, and the free-plan facts to verify (no backups, possible pausing after inactivity, rate-limited default email). Incident steps: `docs/INCIDENT_RESPONSE.md`. Backup and restore: `docs/RECOVERY.md` (a restore drill into a local copy passed on 21 December; a restore into a second Supabase project is still untested).

## 9. Outstanding issues

| # | Issue | Severity |
|---|---|---|
| 1 | No domain, no production hosting project | Blocker |
| 2 | Production email confirmation OFF; no email sender | Blocker before sign-ups |
| 3 | Migration state of production unknown beyond the probes (049 missing; 022 and 023 look absent) | Blocker for the database step |
| 4 | Edge Functions not deployed; origins not set | Needed for GitHub verification |
| 5 | No production backup confirmed; Free plan has none | High |
| 6 | No support contact; legal text not reviewed | Blocker for a public launch |
| 7 | No alerting | High |
| 8 | Real-user workflow unverified on real data | Blocker |
| 9 | Stage 3 open items: label-in-name, seat cards with a nested button, no `h1`, mobile LCP 3.6 s | Medium |
| 10 | Local `.env` points at **production** (runbook B8): a dev server reading it would use the live database | Safety |
| 11 | Phone icon and website mark differ | Later (mobile) |

## 10. Manual actions required, in order

1. **Choose the domain** and tell me (or put it in `deploy/production.env`); create a **production Vercel project**.
2. **Change `.env` to the preview values** (item 10 above) so nothing local touches production.
3. **Run `check_migrations.sql` and `diagnose.sql` on production** (read-only) and send me the output.
4. **Confirm a production backup** exists, or run the manual routine.
5. **Pick an email sender**; I will prepare the dashboard steps for it. Then turn on Confirm email.
6. **Decide the support email and who answers reports**; send them to me and I will update the policy text you approve.
7. **Reply "go" for each production step** you want me to prepare as an exact command (migrations, functions, deploy). I will not run any of them on production without that.
8. After steps 1 to 7, the three preview accounts and the acceptance run (section 7).

## 11. Completion assessment

**Stage 4 is not complete, and I am not claiming a production deployment.** The code, build, staging, security checks I could make, monitoring plan and legal review are ready; the live site, database, email and domain are blocked on you. The website is **not ready to launch publicly** today. It is **ready for you to begin the sequence in section 3**, starting with the domain and the read-only migration check.
