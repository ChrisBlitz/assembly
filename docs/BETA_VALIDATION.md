# Beta validation (Stage 12): what was tested, what was not

*21 December 2026. Evidence classes are kept apart on purpose:*
- **LOCAL**: automated, on this machine (mock data, in-memory or local PostgreSQL, mocked Supabase API / GitHub / embedding model).
- **PREVIEW-AUTO**: automated against the real preview project, signed out (no accounts needed).
- **PREVIEW-REAL**: needs real accounts and a person; **not done**.
- **PRODUCTION**: nothing was run against production except read-only, signed-out probes.

Words: **PASS** (shown by the stated evidence), **BLOCKED** (needs something outside the code, named), **NOT TESTED**.

## 0. Live acceptance run on the real preview (21 December 2026): PASS, 69 of 69

`node scripts/beta/acceptance.mjs --env preview --cleanup`, run by the owner in their own terminal with three real, confirmed preview accounts (founder, builder, outsider; created in the dashboard with Auto Confirm, so **no email was involved**). Evidence class: **PREVIEW-REAL** (real Supabase Auth, database, row-level security, Realtime, Storage and Edge Functions; driven through the API, not the screens).

What it proved, on the real preview:
- The full journey works: onboarding data saved, project and role created, discover, apply (duplicate and impersonated applications refused), accept, team messaging, sprint, task through In Progress, In Review and Done, weekly check-in with evidence, acknowledgement by the founder (not by the author), direct messages with read receipts, ship (only the founder, only once) and the showcase listing the team and the acknowledged contribution.
- An outsider was refused at every step (application, messages, tasks, check-ins, retrospectives, absences, preferences, notifications, project edits, showcase edits, team removal).
- Live services: Realtime delivered a message without a refresh and sent the outsider nothing; Storage accepted an avatar in the owner's own folder, served it publicly, refused another user's upload and delete, refused a non-image file, and kept private team files unreadable by the outsider; `embed` refreshed a profile and a project through the real function, refused another user's profile (403) and refused a user running the sweep (403); server search found the project; the personalised affinity function ran; `github-verify` and `github-activity` refused outsiders (403).
- Cleanup removed the test project. The three test accounts remain until deleted in Authentication, Users.

What it did **not** prove: anything through the screens (the web UI), email delivery and password-reset emails, the Google flow, push, a real two-window typing and presence check, behaviour at tablet and phone-browser sizes, and any phone app. The GitHub OAuth round trip was done separately by the owner by hand ("GitHub works"); the server-side record was not inspected. The Edge Functions exercised here were the versions deployed before today's error-message fix (not yet deployed to preview).

## 1. Regression results (actual, this run)

| Check | Result | Earlier baseline you gave | Note |
|---|---|---|---|
| TypeScript (`npm run typecheck`) | clean | clean | |
| Unit (`npm run test:unit`) | **275 passed**, 0 failed | 224 | counts have grown with new suites (embeddings, scoring, filters, tracking) |
| Component (`npm run test:components`) | **258 passed** (14 suites), 0 failed | 232 | |
| Database (`npm run test:db`) | **26 suites, 901 checks, 0 failed** (includes `load.test`) | 778 | new: recommendation verification (54), 049 upgrade (9), rollback grew to 14 |
| Edge Functions (`npm run test:edge`, real Deno 2.9.9) | **33 passed** (31 before, plus 2 added today) | 31 | Supabase API, GitHub and the embedding model are mocked |
| Real PostgreSQL 16 (`npm run test:backup`) | **66 passed** | 66 | backup, restore, deploy scripts, diagnostic |
| Mock acceptance (`acceptance.mjs --env mock`) | **49 of 49** | 49 | real SQL behind a stand-in for the Supabase API |
| Lint (`npm run lint`) | **42 errors**, 57 warnings | 32 errors | **+10 over the PRD's baseline.** All are React-compiler rules (refs read during render, state set in an effect, value mutated in a callback) concentrated in `OnboardingWeb.web.tsx` (8), `Sheet.tsx` (8) and a few others, and `WelcomeWeb.web.tsx` (1). None is suppressed or hidden; none caused a test failure. Not fixed in this pass (they are patterns in animation and transition code that would need careful, tested changes). |
| iOS and Android JavaScript bundles (`expo export --platform ios --platform android`) | **both bundle** (iOS 8.8 MB, Android 9 MB Hermes) | n/a | This proves the code compiles for both phones. It is **not** a native app build or a test on a device (no `eas.json`, no app IDs: see runbook B6). |
| Production web build, local (`build-web.mjs --env production`) | **built**: 107 files, points at the production project, only the publishable key, no secrets, no source maps | n/a | Built and then deleted; not deployed. |
| Preview smoke (`smoke.mjs --env preview`) | **all pass** after a script fix (below) | n/a | headers, CSP without `unsafe-eval`, HSTS, 6 deep links, bundle free of secrets and of the other project, no source maps, `/.env` not served |
| Preview health (`health.mjs --env preview`) | **all pass** | n/a | RLS on, 22 object/function probes, three functions locked down, CORS correct. Auth: sign-up on, **confirmation required**, **GitHub provider on** |
| Production health (`health.mjs --env production`, read-only) | **12 fail, 2 warn** | n/a | the 12 are the three Edge Functions not deployed (404); the warns are email confirmation OFF and GitHub provider OFF. Expected before deployment; see the runbook |

Script fix made: `smoke.mjs` demanded year-long caching for hashed files on every environment, but the preview deliberately revalidates on every load (a stale cached bundle once hid a fix). It now requires long caching on production and revalidation on preview. The production check is unchanged.

## 2. User testing matrix

"Local evidence" means an automated test passes on mock or local data. Nothing in the PREVIEW-REAL column has been done: that needs the founder and a friend with real accounts, plus the configuration in the runbook (email, GitHub, Google).

### A. New student
| Step | Local evidence | Real preview | Status |
|---|---|---|---|
| Register, verify email, sign in | unit tests of the auth flow; acceptance sign-ups (mock) | needs email delivery (SMTP not chosen) | **BLOCKED** (email provider) |
| Onboarding, profile, skills, interests, availability | component tests; `OnboardingWeb` built | seen only in static mockups | **NOT TESTED** signed in |
| Recommendations, search, project view | 275 unit tests (ranking, search, filters); real-vector semantic tests | embedding data exists on preview; one account's Discover was used | **PARTIALLY TESTED** (one real account) |

### B. Project creator
| Step | Local evidence | Real preview | Status |
|---|---|---|---|
| Create, describe, set roles, publish | `create.test`, database apply/blueprint suites | not done | **NOT TESTED** (real) |
| Review applications, accept or decline, manage the team | database suites (`apply`, `e2e_*`), acceptance mock | not done | **NOT TESTED** (real) |
| Create tasks and sprints | database suites `sprint`, `roadmap`, `mvp` | not done | **NOT TESTED** (real) |

### C. Project builder
| Step | Local evidence | Real preview | Status |
|---|---|---|---|
| Discover, apply (no duplicate applications) | database and component suites; filter and attribution tests | not done | **NOT TESTED** (real) |
| Application updates, workspace after acceptance, tasks, check-ins, messaging, contributions | `e2e_two_users`, `e2e_software`, `e2e_journey`, `contrib`, acceptance mock | not done | **NOT TESTED** (real) |

### D. Existing team member
| Step | Local evidence | Real preview | Status |
|---|---|---|---|
| Roadmap, tasks, messaging, progress, contribution verification, milestones, ship and showcase | database suites `roadmap`, `ship`, `journey`, `contrib`; acceptance mock | not done | **NOT TESTED** (real) |

### E. Outsider / unauthorised user
| Check | Evidence | Status |
|---|---|---|
| Cannot read private data or edit another user's data (profiles, applications, messages, tasks, uploads, reviews) | **LOCAL:** 174 security checks, safety suite, and an outsider in the acceptance run at every step. **PREVIEW-AUTO:** signed-out visitors read no profiles; embeddings, notification tables, retrospectives, absences return 401; function and RPC probes refuse signed-out calls; the three Edge Functions refuse no-sign-in and wrong origins | **PASS**: signed-out access (preview, real), signed-in cross-user access on **LOCAL** (174 checks) and on the **real preview** (the 21 Dec live run, section 0) |

## 3. Feature-by-feature (from the PRD)

| Area | LOCAL | PREVIEW-AUTO | PREVIEW-REAL |
|---|---|---|---|
| Authentication: register, login, logout, reset, session | unit tests | auth settings read (confirmation required, GitHub provider on) | **BLOCKED** (SMTP; Google not configured) |
| OAuth (Google, GitHub) | unit tests of URL parsing and redirects | GitHub provider reported on | **BLOCKED**: no round trip seen. Google not configured. |
| Discovery, search, filters, recommendations | unit + component tests (275 / 258), real-vector embedding tests, filter correctness tests | embeddings present (10 and 10); the scheduled sweep ran | **PARTIAL**: one signed-in Discover visit recorded impressions with the scoring version |
| Projects and applications | database + component | n/a | **NOT TESTED** |
| Build workspace (sprints, tasks, roadmap, check-ins, reviews, health) | database suites | n/a | **NOT TESTED** |
| Messaging, realtime, notifications | database + component; mocked realtime | publication of the chat tables is probed | **NOT TESTED**: real Realtime connections, push (needs an EAS build) |
| Proof of work: GitHub connect, verification, sync, ship, showcase, My Progress, retrospectives | database + edge (mocked GitHub) | functions refuse unauthorised calls | **BLOCKED**: needs a real GitHub account and token |
| Files and media (avatars, covers, uploads, invalid files) | storage policy tests in the security suite | buckets exist; `project-files` is private, `avatars` and `project-covers` are public by design | **NOT TESTED**: real uploads |
| Responsive web (desktop, tablet, phone browser), keyboard, modals | component tests; static mockups | page loads; deep links return the app | **NOT TESTED** signed in at 1920, 1280, 1024, 768, 390 |

## 4. Integration status

| Integration | Status | What would settle it |
|---|---|---|
| Real Supabase authentication | **BLOCKED** | a real sign-up with email delivery |
| Database reads and writes, RLS | **PASS local** (901 checks); **PREVIEW-AUTO** signed-out checks pass | `acceptance.mjs --env preview` with three accounts |
| Realtime | **NOT TESTED** (real) | two browsers in one project |
| Storage | **NOT TESTED** (real) | upload an avatar and a cover |
| GitHub OAuth and API, verification function | **BLOCKED** | a real GitHub account linked on preview; `GITHUB_TOKEN` confirmed |
| Embedding and recommendation | **PASS on preview** (sweep, similarities returned to a real account); embedding-ranked **events** pending the new UTC day | open Discover after 00:00 UTC |
| Search RPC | **PASS local**; used by Discover | confirmed visually by the owner |
| Notification delivery (push) | **BLOCKED** | an EAS build on a real phone |

How the owner can run the live check (nothing is pasted anywhere; the variables stay in their terminal):
```
BETA_FOUNDER_EMAIL=… BETA_FOUNDER_PASSWORD=… BETA_BUILDER_EMAIL=… BETA_BUILDER_PASSWORD=… BETA_OUTSIDER_EMAIL=… BETA_OUTSIDER_PASSWORD=… \
  node scripts/beta/acceptance.mjs --env preview --cleanup
```
It needs three existing, email-confirmed preview accounts, writes test data to **preview only**, and `--cleanup` removes the project it created.

## 5. Performance and reliability

| Item | Evidence |
|---|---|
| Initial load | PRD records about 2.8 MB raw; the production build is 107 files. Not measured in a browser this pass |
| Ranking and search at scale | `load.test`: 6 checks pass (large project lists, embedding similarity over every project, event reads by index, admin report runs in seconds) |
| Embedding similarity query | 1,500 projects in about 4 ms and 2,000 profiles in about 2 ms on a local database; the pgvector index is not used for the teammate query (full scan, correct at this size) |
| Browser console and network, session expiry, slow network, image loading | **NOT TESTED**: needs a signed-in browser session |
| Secrets in logs and bundles | **PASS**: the bundle holds only the publishable key; no source maps; `/.env` not served; no `console.log` in `src`; no `innerHTML`, `eval` or parameter-driven redirects in `src` |

## 6. Findings

**P0: critical security, data loss, or total failure.** None found in the code or the signed-out probes.

**P1: core path broken or launch-blocking (all are configuration or missing real-world validation, not code defects).**
1. No production site address (`SITE_URL` is a placeholder). 
2. Production email confirmation is OFF and no SMTP provider is chosen.
3. Production Edge Functions are not deployed (needed for GitHub verification and the embedding sweep).
4. No full real-account run of the core journey on web or phones.
5. Phone builds cannot start (no `eas.json`, no `bundleIdentifier`/`package`).

**P2: important, workaround exists.**
1. *Fixed:* the Edge Functions returned raw database error text on a 500 and accepted non-UUID ids (now a plain 400 and a generic message; logged server-side; tests `E10b`, `A2b`).
2. *Fixed:* `smoke.mjs` reported a false failure on preview for cache headers.
3. Lint is 42 errors against a baseline of 32 (compiler-rule errors in the onboarding and welcome web files and `Sheet.tsx`).
4. Migration 049 is not on production (the app works without it).
5. Backups and restore are unproven (no restore drill; production plan backups unconfirmed).
6. The local `.env` points at production (builds ignore it; a dev server would not).
7. CAPTCHA is unsupported by the app: do not enable it in the dashboard.
8. CSP `img-src` allows only the site, `data:`, `blob:` and `*.supabase.co`; an image from any other host would be blocked. Unchecked in a signed-in browser (`scripts/csp-check.mjs` needs `playwright-core`).

**P3.**
1. HSTS has no `includeSubDomains` or `preload` (consider once the domain is final).
2. No per-user ceiling on `github-verify` (cool-downs per check-in and per project exist).
3. A signed-out visitor can call four non-trigger SECURITY DEFINER helper functions (`can_message`, `is_project_member`, `is_project_member_text`, `owns_project`); they only answer about the caller and return false when signed out (required for row-level policies).

## 7. Beta launch acceptance criteria (PRD and your list)

| Criterion | State |
|---|---|
| A new user can register and complete onboarding | **NOT VERIFIED** (real); mock passes |
| A project can be created and published | **NOT VERIFIED** (real); mock passes |
| A second user can discover and apply | **NOT VERIFIED** (real); mock passes |
| The creator can accept the applicant; the accepted user reaches the workspace | **NOT VERIFIED** (real); mock passes |
| Both collaborate: tasks, progress, messaging, notifications | **NOT VERIFIED** (real); mock passes; realtime and push untested |
| GitHub integration works (if enabled for the beta) | **BLOCKED** |
| Proof of work works | **NOT VERIFIED** (real); mock passes |
| Unauthorised access is blocked | **PASS** locally (901 checks) and for signed-out access on preview; signed-in cross-user on real data **BLOCKED** until three accounts exist |
| Works on supported screen sizes | **NOT TESTED** signed in |
| No critical production errors | n/a: production not deployed |
| Required migrations and configuration confirmed | **NOT YET**: 049 pending; production configuration listed in the runbook |
| The mobile app remains functional | **PARTIAL**: both bundles compile and the shared code is tested; no device test |

**Conclusion: not beta-ready** (the core server-side journey and the security rules are now confirmed on the real preview; the screens, email, phones and production are not). Engineering work that can be done without real users and the owner's accounts is done; what remains is configuration and real-user validation, listed in `docs/PRODUCTION_RUNBOOK.md`.
