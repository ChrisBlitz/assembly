# Beta QA checklist (22 December 2026)

No features were added for this. Everything below was run or inspected on this date. **Key:** ✅ verified (with the evidence named) · 🔧 fixed · ⬜ not tested · ⚙️ needs manual Supabase/Vercel/Google configuration · ⚠️ known limitation.

Evidence classes: **LOCAL** (automated here), **PREVIEW** (the real preview project, driven by `scripts/beta/acceptance.mjs` with three real confirmed accounts, 69 of 69), **PROBE** (signed-out read-only checks). Nothing was run against production except read-only probes, and no data or policy was modified.

## A. The twelve areas
| # | Area | Result | Evidence |
|---|---|---|---|
| 1 | Migrations and order | ✅ | There are **49** migrations (001 to 049), not 13. All apply in order on a database at 037 with data and lose no row (`upgrade.test`); all apply on real PostgreSQL 17.12 with pgvector; a second run changes nothing; 039 (enum value) must run alone before 040 and the deploy script does that. Production has 001 to 048 (PROBE); **049 is on preview only** (⚙️ production, owner approval) |
| 2 | Relationships and foreign keys | ✅ ⚠️ | 97 foreign keys (70 cascade, 27 set null), every table has a primary key, orphan and delete behaviour covered by the database suites (901 checks). ⚠️ 33 single-column foreign keys have no index (for example `contributions.project_id`, `milestones.assignee_id`): harmless at beta size, worth indexing before thousands of rows (needs a migration; not done) |
| 3 | Row Level Security | ✅ | 50 of 50 public tables have RLS, 100 policies, no policy that is open to everyone for writes, no SECURITY DEFINER function without a pinned search path. 174 security + 100 extended + 39 safety checks (LOCAL). On PREVIEW the outsider was refused at every step. PROBE: signed-out visitors read no profiles on preview or production |
| 4 | Storage buckets | ✅ | `avatars` and `project-covers` public by design, `project-files` private. PREVIEW: own-folder upload works, public URL serves, another user's upload and delete refused, a non-image refused, the outsider cannot list or download private team files |
| 5 | Auth and session persistence | ✅ ⚙️ ⬜ | Real sign-in works (PREVIEW); GitHub connect works (done by hand, proven server-side). Session storage and refresh are unit-tested. ⬜ session surviving a browser reload and expiry was not exercised in a real browser. ⚙️ email confirmation and reset need an email provider (SMTP is off); Google sign-in is not configured |
| 6 | Navigation routes | ✅ ⬜ | Static audit: 27 routes, 24 navigation targets in the code, **0 unmatched**. Deep links return the app on preview (smoke). ⬜ a signed-in click-through of every screen is the owner's manual review |
| 7 | CRUD | ✅ ⬜ | PREVIEW: create project, role, milestone, application, task, check-in, message, direct message; update profile, task status, contribution review; ship; delete the project. LOCAL covers edit and delete paths in the database suites. ⬜ through the screens (forms, validation messages) is manual |
| 8 | Realtime | ✅ ⬜ | PREVIEW: subscription connects, a founder's message reaches the builder without a refresh, the outsider receives nothing. 20 tables are published. ⬜ two browser windows with typing and presence |
| 9 | Notifications and triggers | ✅ ⚙️ | 31 database functions create notifications. PREVIEW: the founder is told of the application, the builder of the acceptance, the founder of the contribution and the ship. ⚙️ phone push needs an EAS build (not possible yet: no app IDs) |
| 10 | Acceptance and membership | ✅ | PREVIEW: only the founder accepts; an outsider and the applicant cannot; the builder lands on the team and is notified; only the founder starts a sprint |
| 11 | File upload and download permissions | ✅ ⬜ | As in 4. ⬜ a teammate downloading a private team file through the app, and the size limits, were not exercised |
| 12 | Two-user collaboration | ✅ ⬜ | PREVIEW: founder, builder and an outsider run the whole journey through the real API (69/69). LOCAL: `e2e_two_users` (45), `e2e_software` (34), `e2e_journey` (23). ⬜ the same journey through the screens with a friend |

## B. The scenarios you listed
| Scenario | Result |
|---|---|
| Account creation | ✅ accounts created in the dashboard and signed in (PREVIEW). ⚙️ self sign-up with an email link needs the email provider |
| Onboarding saves the profile | ✅ skills, interests, level, hours saved; nobody can edit someone else's profile (PREVIEW) |
| Feed and recommendations | ✅ ranking and filters (275 unit tests, real-vector tests); the real embedding data and affinity function work on preview. ⬜ embedding-ranked events appear after 00:00 UTC |
| Project creation | ✅ |
| Applications (and no duplicates) | ✅ duplicate and impersonated applications refused |
| Acceptance adds the person to the team | ✅ |
| Messaging | ✅ team discussion, direct messages and read receipts; the outsider reads nothing |
| Tasks | ✅ assign, In Progress, In Review, Done; only the founder marks done |
| Notifications | ✅ (see 9) |
| Shipping | ✅ only the founder, only once |
| Track record reflects contributions | ✅ the showcase lists the team and the **acknowledged** contribution; the author cannot acknowledge their own work |
| Two accounts at once, then logging back in | ✅ done by the script with separate sessions. ⬜ by hand in two browsers |

## C. Fixed during this beta preparation (nothing was weakened)
- 🔧 Edge Functions leaked raw database error text and accepted non-UUID ids (now a plain 400 and a generic message, logged server-side). Deployed to preview.
- 🔧 Anyone, even signed out, could read any user's experiment group (`rec_variant_of`); now a person sees only their own (migration 049, preview).
- 🔧 Role, "needs my skills" and time filters could pass on different seats, and the time filter used the project's hours while the card showed the seat's.
- 🔧 Impression tracking lost events on a network blip, and would have switched itself off before migration 049.
- 🔧 The semantic score treated unrelated projects as half-related (thresholds recalibrated with the real model; 25 test pairs only).
- 🔧 GitHub connect on the website returned to Settings mid-setup and lost progress; closing the tab mid-setup lost answers without a warning.
- 🔧 The preview smoke check falsely failed on cache headers; your local `.env` pointed at production and now points at preview.
- 🔧 Two FlatLists failed to typecheck (`item` implicitly any); annotated, typecheck is clean.

## D. Requires manual configuration (owner)
Email provider and confirmation on production · Google OAuth client and provider · production site address, Vercel project and variables · production Edge Functions, their secrets and the sweep schedule · migration 049 on production · backups and a restore into a real second Supabase project · Apple and Google developer accounts, app IDs and an EAS project. Exact steps: `docs/PRODUCTION_RUNBOOK.md`.

## E. Known limitations (documented, not hidden)
- 33 unindexed foreign keys (section A2); the teammate-match query does a full scan (fine at thousands of rows).
- Lint is at 42 errors against a baseline of 32 (compiler-style rules in the onboarding, welcome and sheet code); not suppressed.
- "Counted" stats treat three self-recorded actions across a week as a contribution without a second person (an old design choice, audited in `docs/TRACK_RECORD_AUDIT.md`); friends can still acknowledge each other's trivial work.
- Offline-queued messages are lost if the app is closed first; whole-catalogue loading is fine to about 10,000 projects.
- Dark mode is only partly built and switched off (it defaults to Light).

## F. Not tested at all
Real phones (both bundles compile; no device or store build) · push delivery · signed-in layouts at 1920, 1280, 1024, 768 and 390 · browser console and network behaviour on a slow connection · email delivery · Google sign-in · restoring into a real Supabase project.
