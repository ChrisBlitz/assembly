# Assembly: PRD v4 implementation and testing audit

**Date:** 23 December 2026 · **Scope:** the web launch of `https://www.assemblyapp.dev` · **Method:** every PRD v4 requirement was compared with the code, with the automated tests (run today), and with read-only probes of Production and Preview. **Nothing was fixed, deployed or changed.** Production was read-only. The only writes were failed signed-out write attempts and one failed login on Preview (all refused; row counts unchanged). No accounts or data were created anywhere.

## 1. Executive summary

**Is Assembly ready for its first 5 to 10 real users? Not yet, but it is close. What blocks it is mostly things only a person can check, not failing tests.**

**What is solid (executed today):** typecheck clean; 361 component tests, 323 of 324 unit tests (the one failure is a speed test that fails only under machine load; it passes alone), 967 database checks on real PostgreSQL across 31 suites, 33 Edge Function checks on Deno, 66 backup/restore checks, and a 49-check acceptance journey: all passed. Live and read-only: row-level security is on for all 49 Production and 51 Preview tables, a signed-out visitor could read no row from any table and write to none, and the Production schema matches Preview except for two unused hardware migrations. A real browser found no layout overflow, blank page or console error on the sign-in and legal pages at five widths, and the sign-in page now fits the window.

**What is NOT proven:** no signed-in flow has been run in a real browser against a real backend, in this audit or earlier. Everything signed-in (onboarding, creating and joining projects, sprints, tasks, messaging, notifications, shipping, reports, deleting an account) is covered only by (a) real-PostgreSQL rule tests, (b) component tests against a mock backend and (c) a mock acceptance run. I had no real test accounts and could not create any safely (sign-up sends real email; Production is read-only), so those flows are PARTIAL or MANUAL below. **Realtime messaging, image uploads on Production, Google and GitHub sign-in completion, email delivery, and GitHub verification have never been observed working end to end on Production.**

**Counts (127 requirement rows):** PASS — Tested: 53 · PARTIAL: 45 · NOT IMPLEMENTED: 16 · MANUAL TEST REQUIRED: 7 · IMPLEMENTED — NOT TESTED: 4 · NOT APPLICABLE: 1 · FAIL — Tested: 1.

**Bugs found (section 5):** none that lose data or expose private data. Three accessibility defects on the public pages (the Terms and Privacy links on the sign-up form cannot be reached with the keyboard; the legal text scroll area is not explicitly keyboard-focusable (it works in Chromium after a second Tab, but not guaranteed elsewhere); the Google button's accessible name does not match its visible text) and one defence-in-depth gap (tables grant TRUNCATE, and most grant INSERT, UPDATE and DELETE, to signed-out and signed-in roles; only row-level security stops them).

**Top actions before real users (section 9):** (P0) run the two-account end-to-end journey with real accounts, name the operator and test the support mailbox, and put two or three real launch-ready projects on Discover; (P1) fix the three accessibility defects, revoke the excess table privileges, and decide how reports and feedback are actually reviewed.

## 2. How to read the statuses

The PRD itself separates implemented, tested, production configured and production verified (section 5). This report keeps that strictness:

| Status | What I required |
|---|---|
| **PASS — Tested** | Proven by tests I executed today at the layer where the requirement lives: rules by real PostgreSQL tests, pure logic by unit tests, signed-out screens by a real browser, configuration by live read-only probes. It does not mean a real person has used it on Production. |
| **FAIL — Tested** | I executed a test and it failed. |
| **PARTIAL** | Some of it is proven, but a layer is missing: usually the flow was tested only against a mock backend, or only at the database, and the real browser plus real backend path was never run; or only some acceptance criteria are covered. |
| **IMPLEMENTED — NOT TESTED** | Code exists and no test proves it. |
| **NOT IMPLEMENTED** | The PRD says not built, or I found nothing. |
| **MANUAL TEST REQUIRED** | Needs a real person, account, inbox, OAuth login or two clients. Steps are in section 7. |
| **NOT APPLICABLE** | Not part of the web launch (phone-only). |

The **Automated tests found** column counts test titles that mention the topic (keyword match across all suites). It points to where evidence lives; it is not an exact coverage figure. The **Evidence and gaps** column says what actually backs the status.

## 3. Tests executed today, with exact results

| Check | Command | Result |
|---|---|---|
| TypeScript | `npm run typecheck` | **Clean** (exit 0) |
| Lint | `npm run lint` | 52 errors, 68 warnings: **the same as the baseline** of every earlier stage. The errors are React-compiler rules (refs, set-state-in-effect, static-components, immutability, purity), not failing behaviour |
| Unit | `npm run test:unit` | 324 tests: **323 passed, 1 failed** (`ranking 5000 projects… under 400 ms`: 455 ms while other suites ran). Re-run alone on an idle machine: **6 of 6 passed** |
| Components | `jest` (23 suites) | **361 of 361 passed** (mock backend) |
| Database | `npm run test:db` | **31 suites, 967 checks, 0 failed** (real PostgreSQL via PGlite, real migrations, role-based test users) |
| Edge Functions | `npm run test:edge` | **33 of 33 passed**, after I put Deno 2.9.10 in a scratch folder (the command fails on a machine without Deno). Real functions on Deno, real SQL, **mock** Supabase API, GitHub and embedding model |
| Backup and restore | `npm run test:backup` | **66 of 66 passed** (real PostgreSQL 16, pg_dump, pg_restore) |
| Acceptance journey | `npm run test:acceptance` | **49 of 49 passed** (real SQL behind a stand-in for the Supabase API) |
| Real browser (Brave via Playwright), signed out, local build against Preview, and live Production | 20 page loads per site: sign-in (both modes) and legal pages at 1920, 1280, 1024, 768, 390 | **0 horizontal overflow, 0 blank pages, 0 console errors, 0 HTTP errors** on both sites |
| Browser: accessibility | axe-core, WCAG 2.0 to 2.2 A and AA, 4 pages × 2 widths × 2 sites | **2 rules fail**: label-content-name-mismatch (Google button) and scrollable-region-focusable (legal pages). Everything else passes |
| Browser: behaviour | local build against Preview | Empty and invalid sign-up show errors and stay put; wrong credentials give 'Wrong email or password.' in 333 ms; offline gives 'Can't reach the server…'; Forgot password with no email gives the right message; the Google and GitHub buttons reach accounts.google.com and github.com; input and button focus indicators are visible; the page fits the window at 1920×1080, 1280×720 and 1280×600 |
| Browser: routes | both sites | 9 protected routes redirect to sign-in; an unknown route shows 'Page not found' with a way home |
| Browser: keyboard | live Production | **Terms and Privacy links on sign-up are not focusable** (B1); the legal scroll area is reachable only by auto-focus in Chromium (B2, corrected) |
| Live row-level security | signed-out REST read of every public table, anon key only | Production, 49 tables: 35 answered empty, 14 refused, **0 returned a row**. Preview, 51 tables with real data: 36 empty, 15 refused, **0 returned a row** |
| Live signed-out writes | Preview, POST, PATCH and DELETE on all 51 tables | 0 inserts accepted (50 refused with 401, 1 with 400); PATCH and DELETE changed nothing (counts unchanged afterwards: 10 projects, 19 profiles, 1 feedback, 0 reports, 0 messages) |
| Live catalog | both projects, read-only | 0 tables without RLS. No policy for signed-out roles on public tables. Signed-out-executable functions: 8 STABLE or IMMUTABLE helpers (harmless) |
| Live schema drift | 8 object classes compared (columns, functions, policies, triggers, indexes, RLS flags, cron jobs, buckets) | Nothing exists only on Production. Preview-only: the objects of migrations 022/023 (`project_parts`, `bench_requests`, milestone proof functions). All shared policies and function bodies are identical |
| Live search | the matching logic of `search_projects` run on both | Preview: 'kiln', 'kil' (prefix), 'kilm' (typo) and 'ledger' found the right project; nonsense found nothing. Production: found its one project. (The function is granted to signed-in users only, so I ran its logic, not the RPC) |
| Live embeddings | both projects | Preview 10/10 projects and 13/19 profiles, 384-d normalised vectors, sensible nearest neighbours, sweep every 10 minutes succeeding. Production 1/1 and 1/1 (set up today); the scheduled sweep answered 200 |
| Health checks | `scripts/deploy/health.mjs` | Preview: all passed. Production: 18 ok; the only failures are the two GitHub functions, not deployed by design |
| Page weight, Production sign-in | Playwright | 20 requests, about 1.26 MB encoded, DOM ready in 0.6 s on a fast connection |
| Dependencies | `npm audit --omit=dev` | 41 advisories (1 critical, 15 high, 24 moderate, 1 low). The critical one is `cross-spawn` (a Windows build-tool issue); the high ones are Expo build tooling, `ws`, `domutils` and `css-select`. I did not prove that none reaches the browser bundle |

**Not run, and why:** any signed-in flow in a real browser (no real accounts; sign-up emails real inboxes; Production is read-only), Realtime across two clients, push (phone-only), real GitHub and Google logins, uploads on Production, Lighthouse, a screen-reader pass, and the 140-page responsive audit of the signed-in screens (done in Stage 3 on a demo backend, not repeated today).

## 4. PRD v4 requirement-by-requirement status

Source: `docs/PRD.md` sections 5, 8, 9, 10, 11, 12, 13 and 14. Where the PRD lists a feature as proposed or not started, it is recorded as NOT IMPLEMENTED, not as a failure.

| ID | PRD § | Requirement | Status | Automated tests found | Evidence and gaps |
|---|---|---|---|---|---|
| AU1 | 5.1/8.20 | Sign-up and log-in forms validate required fields and show useful errors | **PASS — Tested** | database 2 · component 1 · backup 1 | Real browser (today): empty and malformed sign-up shows 'Enter your name', 'Enter a valid email address', 'at least 6 characters' and does not navigate; empty log-in shows the email error. |
| AU2 | 8.20 | Wrong credentials give a clear message; the form recovers | **PASS — Tested** |  | Real browser against Preview Auth (today): 'Wrong email or password.' in 333 ms, form usable again. |
| AU3 | 8.20/9 | Network error gives a readable message, never a raw error | **PASS — Tested** | database 12 · unit 10 · component 7 · edge 3 · backup 3 | Real browser, network switched off (today): 'Can't reach the server. Check your connection and try again.' |
| AU4 | 8.1 | Sign-up requires a confirmed email; confirmation link returns to the site, not localhost | **MANUAL TEST REQUIRED** |  | Production Auth settings read-only: Confirm email ON. The email itself and the link target need a real sign-up (never done on Production). |
| AU5 | 8.1 | Duplicate email is handled without revealing whether an account exists | **PARTIAL** | database 7 · unit 2 · component 2 · backup 2 | Wording exists in the sign-up notice (code review); the real duplicate-email flow was not run. |
| AU6 | 8.1/8.20 | Password reset works end to end | **MANUAL TEST REQUIRED** | unit 3 · database 1 · component 1 | Owner reported Preview and Production reset emails arrive. Not re-run in this audit. 'Forgot password?' with an empty email shows the right message (real browser, today). |
| AU7 | 8.20 | Protected routes redirect signed-out visitors | **PASS — Tested** | database 23 · unit 1 · backup 1 | Real browser on the local build and the live Production site (today): /discover, /workspace/x, /profile, /inbox, /notifications, /create, /edit-profile, /progress, /applications all land on the sign-in page. |
| AU8 | 8.20 | Sign-out works, including when the network call fails | **PARTIAL** | component 1 | 2 component tests (mocked client). Signed-in sign-out in a real browser, and across tabs, was not run. |
| AU9 | 8.20 | Sessions are kept securely and expiry is handled | **PARTIAL** | unit 8 · component 2 · backup 1 | 9 unit tests of the session store and token handling. Expiry and refresh against the real service were not run; localStorage is used on the web (documented). |
| AU10 | 5.1/8.20 | Google sign-in: button appears only when the provider is on; starts the flow | **PASS — Tested** | component 4 · unit 1 | Real browser on Preview (today): button visible, click goes to accounts.google.com. Production authorize endpoint answers 302 to Google with the Production callback (read-only). 8 component tests of the provider logic. |
| AU11 | 5.1/8.20 | Google sign-in completes, creates the account, lands in onboarding | **MANUAL TEST REQUIRED** |  | Needs a real Google login. |
| AU12 | 5.1/8.20 | GitHub sign-in: button appears only when the provider is on; starts the flow | **PASS — Tested** | component 9 · unit 3 | Real browser on Preview (today): button visible, click goes to github.com. Production authorize endpoint answers 302 to GitHub (read-only). |
| AU13 | 8.16/8.20 | GitHub sign-in completes and records the proven GitHub account | **PARTIAL** | component 4 · database 1 · edge 1 | Recording step covered by component and database tests (mock); the real OAuth round trip needs a real GitHub login. |
| AU14 | 8.20 | Provider sign-in links to an existing account with the same verified email safely | **MANUAL TEST REQUIRED** |  | Supabase behaviour; Confirm email is ON. Needs the owner's two-account test. |
| AU15 | 5.1/9 | Delete account: projects handed to the longest-standing teammate, sole-member projects deleted, data cascades | **PARTIAL** | database 4 | Real PostgreSQL tests (security, safety, feedback). The per-table retention review the PRD asks for is not done; image removal is best-effort and untested; the UI path was not run in a browser. |
| AU16 | 5.1 | Choose your own handle in onboarding | **NOT IMPLEMENTED** |  | PRD: not started. Handles are generated from the email. |
| ON1 | 5.1/8.1 | Onboarding saves skills, experience, weekly hours (1–30), interests; starter matches with reasons | **PARTIAL** | database 10 · unit 2 · component 2 | Logic tested (unit: starter picks, profile strength; database: onboarding event). The web onboarding page itself has NO component test and was not run in a browser signed in. |
| ON2 | 8.1 | The hours control never shows NaN (range slider) | **IMPLEMENTED — NOT TESTED** |  | Fixed per PRD; no test asserts it. |
| ON3 | 5.1 | Profile fields: headline, bio, skills, interests, education, location, time zone, languages, past projects | **PARTIAL** | database 25 · unit 11 · component 10 · edge 1 | Database tests: only the owner can edit; guard limits. The edit form was not exercised in a real browser. |
| ON4 | 8.1 | Only the owner of a profile edits it | **PASS — Tested** | database 25 · unit 11 · component 10 · edge 1 | Real PostgreSQL tests (security suite, 172 checks). |
| ON5 | 5.1/8.16 | Connect and disconnect GitHub from Settings (OAuth proof, not a typed name) | **PARTIAL** | component 20 · unit 14 · database 8 · edge 6 | Gating tested (39 component tests across all connect/verify/sync combinations); the real connect round trip needs a real GitHub login. |
| DI1 | 5.2 | Match % is deterministic and uses the documented weights | **PASS — Tested** | unit 43 · component 12 · database 7 · backup 4 | Unit tests (recommend, scoring_config, smart_discovery). |
| DI2 | 5.2/8.10 | Ranking: joinable first, then %, ties by activity; never recommends a project that cannot take members | **PASS — Tested** | unit 12 · database 10 · component 2 | Unit tests. |
| DI3 | 5.2/8.10 | 'Why it fits' explanations reflect real signals only | **PASS — Tested** | component 3 · backup 2 · database 1 · unit 1 | Unit tests. |
| DI4 | 5.2/8.10 | Filters (combined), useful empty state | **PARTIAL** | component 28 · unit 15 · database 10 · backup 3 | 15 unit tests of filters plus component tests; not exercised in a real browser. |
| DI5 | 5.2/8.10 | Saved and recently viewed: instant update, persists, no duplicates, handles deleted projects | **PARTIAL** | component 7 · database 6 · unit 6 · edge 1 · backup 1 | Saved: database and component tests. 'Recently viewed' has no test with that name. |
| DI6 | 5.2 | Home 'Seats for you' and suggested teammates for founders | **PARTIAL** | component 10 · unit 7 · database 1 | 6 Home component tests; suggestion logic unit-tested; not run signed in. |
| DI7 | 5.2/8.12 | Embeddings (gte-small, 384-d) are generated for profiles and projects and kept fresh | **PARTIAL** | database 5 · unit 5 · component 1 · edge 1 | Live (today, read-only): Preview 10/10 projects and 13/19 profiles embedded, 384 dimensions, normalised, sweep job every 10 min all 'succeeded'; Production 1/1 and 1/1 after setup this session, scheduled sweep answered 200. Edge function suite (33 checks) passes on Deno with a MOCK model. The 6 of 19 Preview profiles without one have no text to embed (never finished onboarding), which the design skips on purpose. 'Retried on failure' and 'never trusted when stale' are only partly tested. |
| DI8 | 8.12 | Experiment: stable server-side 50/50 split; impressions/opens once per user, project, place and day; application source | **PASS — Tested** | database 16 · component 3 · unit 2 | 54 database checks (recommendation_verify) plus 15 component tests; Preview holds real events (49 embedding, 19 weighted). No winner is declared (by design). |
| DI9 | 5.2 | Move ranking to the server | **NOT IMPLEMENTED** |  | PRD: not started (only needed past about 10,000 projects). |
| SE1 | 5.3/8.11 | On-device search: prefix, accent-insensitive, one typo | **PASS — Tested** | component 8 · unit 7 · database 5 · backup 1 | 11 unit tests. |
| SE2 | 5.3/8.11 | Server search: full-text plus typo tolerance, filters, paging, indexed | **PASS — Tested** | component 8 · unit 6 · database 5 · backup 1 | Database tests, plus a live read-only check today of the exact matching logic on Preview (kiln, kil, kilm, ledger find the right project; nonsense finds nothing) and on Production (finds its single project). |
| SE3 | 8.11 | Empty query does not run an expensive search; server failure falls back gracefully | **PARTIAL** | unit 6 · database 2 · component 1 · edge 1 | Empty/symbol-only tested in the database; the fallback on server failure has no test that I could find. |
| SE4 | 8.11 | Search respects visibility and permissions | **PARTIAL** | component 8 · unit 6 · database 4 · backup 1 | The function is granted to signed-in users only (checked live). Not tested with a blocked or private project. |
| PR1 | 5.4/8.13 | Create wizard: Details, Roles (1–4), Roadmap (suggested, editable), Review and publish | **PARTIAL** | database 55 · component 16 · unit 14 · backup 4 | 34 component tests (mock backend), 10 roadmap unit tests, database limits. Not run in a real browser against a real backend. |
| PR2 | 5.4/8.13 | Project page shows pitch, scope, plan, roles, team, updates, timeline, health, similar projects | **PARTIAL** | unit 4 · database 1 | 24 component tests (mock). Not run in a real browser signed in. |
| PR3 | 8.13 | Updates with replies; author permissions; team-only updates hidden from outsiders | **PASS — Tested** | database 40 · unit 5 | Real PostgreSQL tests. |
| PR4 | 8.13 | Team capacity: role full refuses acceptance; simultaneous acceptances safe | **PARTIAL** | component 14 · unit 8 · database 7 · backup 1 | Full-role refusal tested; no test of truly simultaneous acceptances. |
| PR5 | 5.4 | Edit and delete own project; others cannot | **PASS — Tested** | database 103 · component 9 · unit 5 · edge 2 · backup 2 | Real PostgreSQL tests (also in the 49-check mock acceptance run). |
| PR6 | 8.13 | Draft state (not discoverable until published) | **NOT IMPLEMENTED** |  | PRD: proposed. |
| AP1 | 5.5/8.3 | Apply: first-week plan (≤100 words) required, hours 1–80, skills and work | **PASS — Tested** | database 29 · component 10 · backup 5 · unit 4 | Component and real PostgreSQL tests. |
| AP2 | 8.3/8.14 | Cannot apply twice, as owner, as member, when blocked | **PASS — Tested** | database 43 · component 13 · unit 3 · backup 3 | Real PostgreSQL tests (also in the mock acceptance run). |
| AP3 | 5.5/9 | Applications expire after 48 h unless an interview is ahead; applicant and owner notified | **PASS — Tested** | database 6 · unit 1 | Real PostgreSQL tests (49 h expires, 47 h does not); the hourly job exists on Production and Preview (verified today). |
| AP4 | 8.14 | Withdraw: only the applicant, only while pending | **PASS — Tested** | database 5 · component 1 | Real PostgreSQL tests. |
| AP5 | 8.14 | Accept/decline: only the owner; no double acceptance; decision updates capacity and notifies | **PASS — Tested** | database 31 · unit 5 · component 1 · edge 1 | Real PostgreSQL tests. |
| AP6 | 8.3 | Ten applications an hour ceiling (047) | **PASS — Tested** | database 16 · unit 6 · component 2 · backup 1 | 9 database limit checks (flood refused with a plain message). |
| AP7 | 5.5 | Message an applicant directly | **PARTIAL** | database 53 · component 5 · unit 4 | Eligibility rules tested in PostgreSQL; the UI path was not run. |
| AP8 | 8.14 | Founder review compares hours with the role, track record, team fit | **PARTIAL** | database 31 · component 22 · unit 11 · edge 1 | Component tests (mock). |
| AP9 | 8.14 | Drafts: web Save draft on the device | **PARTIAL** | unit 8 · component 6 | Component tests. Cross-device drafts are not implemented (see AP10). |
| AP10 | 8.14/5.13 | Team invitations; cross-device drafts; application status history | **NOT IMPLEMENTED** |  | PRD: not built / proposed. |
| SW1 | 8.4 | Sprint cannot start with fewer than two members; length 7–30 days else 30 | **PASS — Tested** | database 33 · component 14 · unit 12 · backup 1 | 53 database checks (sprint suite). |
| SW2 | 8.4/8.15 | A second sprint needs a review of the first; unfinished work never silently erased | **PASS — Tested** | database 60 · component 33 · unit 23 · edge 1 · backup 1 | Real PostgreSQL tests. |
| SW3 | 8.4/8.15 | Task board: To Do, In Progress, In Review, Done, Blocked; invalid transitions rejected; owners, due dates | **PASS — Tested** | database 89 · component 20 · unit 7 | 89 task-related tests across database and component suites. |
| SW4 | 8.4/8.15 | Milestones complete when their tasks do; dependencies refuse cycles | **PASS — Tested** | database 42 · component 13 · unit 8 | Real PostgreSQL tests. |
| SW5 | 8.4 | Non-members cannot read or write any workspace data | **PASS — Tested** | database 56 · edge 3 | Real PostgreSQL tests; the mock acceptance run shows outsiders and the founder's other private data blocked. |
| SW6 | 8.4/5.6 | Board views By teammate / By status / List; task drawer | **PARTIAL** | database 9 · component 2 · unit 1 | Component tests; Stage 3 browser audit (previous session, demo backend, not today). Not re-run today. |
| SW7 | 8.15 | Task comments and @mentions | **PARTIAL** | database 10 · component 2 · unit 1 | Database tests for permissions and notifications; UI untested in a real browser. |
| CK1 | 8.5 | Check-in rules: Completed needs link, evidence type and 'my part'; Blocked needs help request ≤200 chars | **PASS — Tested** | database 43 · component 18 · edge 3 · unit 2 | Real PostgreSQL and component tests. |
| CK2 | 8.5 | Prompt due Sunday 12:00 UTC; reminders | **PARTIAL** | database 7 · unit 4 · component 3 | Job exists on both projects (0 12 * * 0, verified today); delivery to a real person was never observed. |
| CK3 | 8.5/8.15 | Consistency (On track / Needs a nudge / Gone quiet); founder can reinstate or re-open the role | **PASS — Tested** | database 5 · component 2 · unit 1 | Real PostgreSQL tests. |
| CK4 | 8.15 | Sprint-end reminder to the founder (040) | **PARTIAL** | database 48 · component 18 · unit 16 · backup 1 | Database test; job exists on both projects; not yet seen by a real founder. |
| CK5 | 8.15 | Retrospectives (five answers, team-only, action items) | **PARTIAL** | database 2 | 26 database checks (priority suite). Not run with real accounts. |
| CR1 | 8.6/8.16 | Only an eligible teammate who is not the author can Acknowledge or Ask to clarify; history is append-only | **PASS — Tested** | database 36 · component 9 · unit 5 | 27 contribution checks on real PostgreSQL. |
| CR2 | 8.6/8.16 | Verified Builder badge: 7+ days on the team and one contribution acknowledged by someone else | **PASS — Tested** | database 28 · component 11 · unit 4 | Real PostgreSQL tests. |
| CR3 | 8.16 | Nobody can change attribution or review outcomes by hand (guard triggers) | **PASS — Tested** | database 4 | Real PostgreSQL tests. |
| GH1 | 8.16 | GitHub proof: link parsing is strict; forged links cannot redirect the server's request | **PASS — Tested** | component 22 · unit 15 · database 11 · edge 6 | Unit tests (parser) and edge tests. |
| GH2 | 8.16 | GitHub verification: server checks repo, authorship, after-joining, no double claim; fails closed | **PARTIAL** | component 23 · unit 15 · database 8 · edge 6 · backup 3 | Edge suite (33 checks) on Deno with a MOCK GitHub; unit tests. Never run against real GitHub. Functions are NOT deployed on Production (buttons hidden). |
| GH3 | 8.16 | Per-member merged PR and commit counts (sync) | **PARTIAL** | component 19 · unit 14 · database 8 · edge 6 | Database and component tests; the real sync was never run. Not deployed on Production. |
| GH4 | 8.16/9 | Revoked OAuth, renamed or deleted repositories, forks fail closed | **IMPLEMENTED — NOT TESTED** |  | PRD marks this 'to design and test'; no tests. |
| GH5 | 8.16 | Plain GitHub username/link and public repo display on profiles | **PARTIAL** | component 19 · unit 14 · database 8 · edge 6 | Unit tests (parsing, offline cache) and gating tests; live GitHub calls not exercised. |
| MS1 | 8.7/8.17 | Team discussion and direct messages: only participants can read; eligibility enforced in the database | **PASS — Tested** | database 100 · component 11 · unit 7 · edge 3 · backup 2 | 32 direct-message and 58 message-related tests on real PostgreSQL. |
| MS2 | 8.7 | Messages arrive in real time; reconnect fetches missed messages | **MANUAL TEST REQUIRED** | database 1 · unit 1 · backup 1 | Merge logic unit-tested and tables published for realtime (database test); live Realtime delivery across two clients was never tested. |
| MS3 | 8.7 | A retry never posts twice | **PARTIAL** | database 17 · component 4 · unit 2 · backup 2 | Unit and database tests of idempotence; real network retry untested. |
| MS4 | 8.17 | Unread counts, read receipts | **PARTIAL** | database 79 · unit 22 · component 10 · backup 3 | Database tests; UI untested. |
| MS5 | 8.17 | Presence (online) and offline queue | **IMPLEMENTED — NOT TESTED** | no test title matches | Code exists (presence.tsx); no tests. The queue is lost on close (known limit). |
| MS6 | 8.7 | Sending is rate limited (30 a minute) | **PASS — Tested** | database 17 · unit 6 · component 2 · backup 1 | Database and mock acceptance run. |
| NO1 | 8.8 | Every key event creates an in-app notification with a deep link; inbox filters | **PASS — Tested** | database 18 · unit 7 · backup 2 | 27 tests on real PostgreSQL plus components. |
| NO2 | 8.8 | Push notifications (Expo) and mute by kind | **NOT APPLICABLE** |  | Phone-only; not part of the web launch. Preferences storage is tested (26 checks). |
| SH1 | 8.9 | Only the owner ships, with a link and a note; cannot ship twice; shows 'Shipped N days ago' | **PASS — Tested** | database 57 · component 17 · unit 6 | 80 ship-related tests incl. real PostgreSQL. |
| SH2 | 8.9/8.19 | Showcase lists each person's acknowledged work and who acknowledged it; signed-in only | **PASS — Tested** | database 9 · component 4 · unit 2 | Database and component tests. |
| SH3 | 5.8 | Profile/portfolio, Demo Day, share sheet, GitHub stats | **PARTIAL** | database 8 · backup 4 · unit 3 · component 3 | Few direct tests; not run in a real browser. |
| SH4 | 5.8/8.19 | Public showcase URL, public builder profile, case studies, team-vs-person attribution | **NOT IMPLEMENTED** |  | PRD: not started. The PRD calls team attribution 'the most important requirement' in 5.15. |
| TS1 | 5.10 | Role matrix enforced in Postgres (Outsider, Applicant, Member, Owner) | **PASS — Tested** | database 154 · component 11 · edge 6 · unit 5 · backup 2 | 172-check security suite and the 49-check mock acceptance run. |
| TS2 | 5.10/10 | Row-level security on every table; signed-out visitors read nothing | **PASS — Tested** | database 36 · unit 2 · backup 1 | Live today: 0 of 49 (Production) and 0 of 51 (Preview) public tables lack RLS; signed-out reads of every table returned no rows (Preview has real data); signed-out inserts on all 51 Preview tables refused. Only 8 harmless STABLE/IMMUTABLE helper functions are executable by signed-out visitors. |
| TS3 | 5.10 | Report and block; what a block prevents | **PASS — Tested** | database 64 · component 19 · unit 11 · backup 2 | 39-check safety suite. The block leak (S-L1) is fixed by migration 050, applied on both. |
| TS4 | 5.10 | Admins review reports; admin operations are restricted | **PARTIAL** | database 9 | Admin functions refuse non-admins (tested). There is no admin screen and the SQL editor cannot call them, so review is by plain queries; no admin row exists. |
| TS5 | 5.10/8.x | Client error log (048) | **PARTIAL** | database 12 · unit 9 · component 6 · edge 3 · backup 3 | 11 database checks, 3 unit tests; no real error report was sent or read. |
| TS6 | 5.10 | Abuse limits (047) | **PASS — Tested** | database 16 · unit 6 · component 2 · backup 1 | 9 database checks. |
| TS7 | 5.10 | Paged loading beyond the 1,000-row limit; load test at 3,000 users and 5,000 projects | **PASS — Tested** | database 7 · backup 3 · unit 2 · component 2 | Executed today: load suite and index assertions pass. |
| TS8 | 8.x | In-app feedback (051): private, own-row read, 10 an hour, admin-only list | **PASS — Tested** | database 4 · unit 1 · component 1 | 19 database checks; a real submission on Preview was stored correctly (earlier today); table, grants and policies verified on Production. |
| TS9 | 10 | Image uploads and storage: own folder only, public images load, bucket listing blocked | **PARTIAL** | database 17 · unit 10 · component 1 · edge 1 · backup 1 | Preview (earlier today, real): upload, replace, old file deleted, public URL loads, listing refused. Production has no files and no real upload was done. Cover upload and failure cases (size, type) untested. |
| TS10 | 10 | Storage private bucket project-files: members only | **PARTIAL** | database 10 · backup 4 · unit 3 | Policies verified; few tests; no real file upload on any environment. |
| WB1 | 5.11 | Responsive: no horizontal overflow at 1920, 1280, 1024, 768, 390 | **PARTIAL** |  | Today, real browser: sign-in (both modes) and legal pages at all five widths on the local build and live Production: 0 overflow, 0 blank pages, 0 console errors, 0 HTTP errors (40 loads). Signed-in pages were audited in Stage 3 on a demo backend, not today. |
| WB2 | 5.11 | Sign-in page fits the window without scrolling on desktop | **PASS — Tested** |  | Real browser (today): fits at 1920×1080, 1280×720 and 1280×600; scrolls on a 390×844 phone width by design. |
| WB3 | 6 | Accessibility (WCAG 2.2 AA) on signed-out pages | **PARTIAL** |  | axe-core on the LIVE site found 2 failing rules and a keyboard failure (B1 to B3). All three are fixed in the working tree and re-checked in a real browser (0 axe violations on sign-in and legal pages), but the live site still has them until deployed. Signed-in pages and a screen-reader pass are untested. |
| WB4 | 5.11 | Shell, command palette, overlays, toasts, one toast host | **PARTIAL** | component 2 | Component tests (incl. the new toast-host test); not run signed in in a browser. |
| WB5 | 5.11 | Empty, loading and error states | **PARTIAL** | component 22 · database 8 · unit 8 · backup 3 | 8 empty-state component tests; signed-out error states verified in the browser (404 page, offline message). |
| WB6 | 12 | Unknown routes show a friendly page | **PASS — Tested** |  | Real browser: 'Page not found' on /nonexistent-page (local and Production). |
| WB7 | 14 | Security headers and HTTPS on the production site | **PASS — Tested** |  | Read-only today: HSTS, CSP, X-Frame-Options, nosniff present; certificate valid to 22 Mar 2027; apex redirects to www; indexable; no source maps or secrets in the bundle. |
| P1a | 5.12 | My progress page | **PARTIAL** | database 21 · unit 13 · component 9 | Component and unit tests; not run in a real browser. |
| P1b | 5.12/8.18 | Project health card from fixed rules | **PASS — Tested** | component 6 · unit 3 | 7 unit tests. |
| P1c | 5.12/8.18 | Team composition: skills have, missing, builders who fill the gap (weights 40/25/15/10/10) | **IMPLEMENTED — NOT TESTED** |  | Component exists (TeamComposition.tsx); no test asserts the weights or suggestions. |
| P1d | 5.12 | Notification preferences; availability and planned absences (teammates-only) | **PASS — Tested** | database 6 · unit 1 · component 1 | 26 database checks (own-row write, teammates-only reads, guards). |
| P1e | 8.18 | Teammates' absences card | **NOT IMPLEMENTED** |  | PRD: not built. |
| LC1 | 5.13 | Idea, Active, Shipped transitions | **PASS — Tested** | database 85 · component 30 · unit 17 · backup 1 | Database tests. |
| LC2 | 5.13 | Archived state | **NOT IMPLEMENTED** |  | PRD: not built. |
| LC3 | 5.13 | Member management: remove, reinstate, re-open role, transfer, leave | **PASS — Tested** | database 14 · unit 3 · component 2 | Database tests. |
| LC4 | 5.13 | Change a member's role title; named shortlists; team activity feed | **NOT IMPLEMENTED** |  | PRD: to confirm / partial; no dedicated implementation found. |
| BX1 | 5.14 | Milestone outcome field; task-to-task dependencies; per-member summary; weekly team summary | **NOT IMPLEMENTED** |  | PRD: not built. |
| BX2 | 5.15 | Case studies, contribution history record, public builder profile, team attribution | **NOT IMPLEMENTED** |  | PRD: not built. |
| BX3 | 5.16 | Dismiss recommendations with a reason; feedback loop from outcomes | **NOT IMPLEMENTED** |  | PRD: not built. |
| BX4 | 5.17/5.18 | The 24-idea backlog and the six priority features (invitations, decision log, passport, etc.) | **NOT IMPLEMENTED** |  | PRD: proposals, not launch requirements. Partial building blocks are covered in the rows above. |
| BX5 | 8.21 | AI Project Copilot | **NOT IMPLEMENTED** |  | PRD: future; needs a provider and key. |
| ED1 | 9 | Founder inactive: At risk then Inactive; nightly job | **PARTIAL** | component 10 · unit 8 · database 3 | Database test covers the sweep; the nightly job exists on both projects. |
| ED2 | 9 | GitHub disconnected: past work stays, verification unavailable until reconnected | **NOT IMPLEMENTED** |  | PRD: to confirm / not built. |
| ED3 | 9 | Sending twice (double tap) posts once | **PASS — Tested** | database 17 · component 2 · backup 2 · unit 1 | Unit and database tests. |
| PV1 | 10 | Privacy matrix: profiles, projects, showcases, workspace, absences, DMs, applications, notification prefs, reports, error log | **PASS — Tested** | database 59 · component 3 · edge 3 · backup 2 · unit 1 | Real PostgreSQL tests plus today's live signed-out probes; two-user and mock acceptance journeys check that one person cannot read another's private data. |
| PV2 | 10 | One signed-in user cannot read another user's private information (cross-user) | **PARTIAL** | database 41 · component 3 · edge 3 | Strong at the database level (security 172, e2e two-user 45, acceptance 49). NOT run against a real deployed backend with two real accounts. |
| AN1 | 11 | Activation funnel and launch-watch reports | **PARTIAL** | database 5 | 21 + 6 database checks on synthetic data; no real numbers exist. |
| AN2 | 11 | Visitor counter | **NOT IMPLEMENTED** |  | Implemented but switched off (needs approval). |
| DP1 | 13/14 | Production has migrations 038–051 and matches Preview apart from 022/023 | **PASS — Tested** |  | Read-only today: every policy, function, trigger, index, cron job and bucket on Production exists on Preview with the same definition; the only differences are the hardware tables and functions of migrations 022/023 (not exposed on Production, unused by the web app). |
| DP2 | 13 | Edge Functions are represented in the environments | **PARTIAL** |  | Preview: github-verify, github-activity, embed pass the health checks. Production: only embed deployed (health passes for it); the two GitHub functions return 404 by design. |
| DP3 | 14 | Backups and restore | **PARTIAL** | backup 13 · database 1 · unit 1 · component 1 | Backup suite: 66 checks pass on real PostgreSQL 16 with pg_dump/pg_restore. A restore drill on a copy of production data was not run; retention is not implemented. |
| DP4 | 14 | Email: confirmation and reset delivered from the domain | **MANUAL TEST REQUIRED** |  | Resend DNS (SPF, DKIM, DMARC) present; reset delivery reported by the owner; confirmation on Production not run. |
| DP5 | 14 | Support address receives mail | **MANUAL TEST REQUIRED** |  | MX records present (Porkbun forwarding); inbound delivery untested. |
| DP6 | 14 | Legal pages accurate, operator named | **FAIL — Tested** | unit 1 | Launch gate lists OPERATOR_NAME as unset. Text is a draft not reviewed by a qualified person. |
| DP7 | 14 | Monitoring and uptime alerts | **NOT IMPLEMENTED** |  | Not switched on. |

## 5. Bugs and defects found, ranked by severity

None of these loses data or exposes private data. **Update, same day:** B1 to B3 are fixed in the working tree and verified in a real browser (not deployed); B2 was overstated in the first version of this report; B4 has a tested, unapplied proposal; B5 is not a defect; B7 is classified. Details in `docs/P1_FIXES_REPORT_2026-12-23.md`.

| # | Severity | Finding | How to reproduce | Where |
|---|---|---|---|---|
| B1 | **Medium. FIXED in the working tree, not deployed** | The **Terms** and **Privacy Policy** links in 'By creating an account you agree to…' cannot be reached with the keyboard and are not exposed as links to screen readers. People who cannot use a mouse cannot open the documents they are agreeing to | On `/sign-in` press Tab repeatedly: focus goes Full name, Email, Password, Create Account, Google, GitHub, Log in, then leaves. The two words are `SPAN` elements with `tabindex=-1` and no role | `src/app/(auth)/sign-in.tsx` (a `Text` with `onPress`) |
| B2 | Low. **Corrected; FIXED in the working tree, not deployed** | **Correction:** my first test pressed Tab once (focus on Back) and PageDown; a second Tab reaches the scroll area in Chromium, which makes scrollers keyboard-focusable, and PageDown then works (verified on live Production). The real defect is that the scroll area was not explicitly focusable or named, so axe fails it (scrollable-region-focusable) and browsers that do not auto-focus scrollers (notably Safari) leave keyboard users unable to scroll | axe-core on `/legal/privacy`; Production before the fix: second Tab focuses an unnamed `DIV` with the browser's default ring | `src/app/legal/[doc].tsx` |
| B3 | Low. **FIXED in the working tree, not deployed** | The **Continue with Google** button's accessible name does not contain its visible text ('G Google'), so voice-control users saying 'click Google' fail (WCAG 2.5.3). Introduced with the Google/GitHub button work | axe-core, rule label-content-name-mismatch, on `/sign-in` | `src/app/(auth)/sign-in.tsx` |
| B4 | Medium (hardening). **Proposal ready, NOT applied** | **Excess table privileges.** `anon` can SELECT on 35 of 49 Production tables, INSERT, UPDATE and DELETE on 31, and TRUNCATE on 35; `authenticated` can TRUNCATE 40. Row-level security stops the data API from using these (verified live), and TRUNCATE is not exposed by the API, but a missing or wrong policy in a future migration would become a data leak. The feedback table was already hardened this way (051) | Read-only query: `has_table_privilege('anon', table, 'truncate')` over every public table | Supabase default grants on every table (Preview: 36, 32, 36 and 41) |
| B5 | **Not a defect** | 6 of 19 Preview profiles have no embedding. Explained: every one of them has no headline, bio, skills or interests (accounts that never finished onboarding), and the backlog function deliberately skips a profile with no text to embed. The other 13 are embedded | Compare `profiles` with `profile_embeddings` on Preview | Preview data |
| B6 | Info | `npm run test:edge` fails on a computer without Deno, and one unit test (`ranking 5000 projects`) fails when the machine is busy, so a plain `npm test` can fail for reasons unrelated to the product | Run the suites without Deno or under load | `tests/` |
| B7 | Info. **Reviewed** | 41 dependency advisories. None of the vulnerable packages is inside the browser bundle (checked against a development build's module list); they are build, test and dev-server tooling, or sit under a runtime package only through nested tooling. No action is urgent | `npm audit --omit=dev` | `package.json` |
| B8 | Info | 52 lint errors from React-compiler rules in about ten files (`apply/[id].tsx`, `OnboardingWeb.web.tsx`, `Sheet.tsx`, `PressableScale.tsx`). Unchanged since Stage 3; they can hide real risks such as reading refs during render | `npm run lint` | `src/` |

## 6. Implemented but not adequately tested

The status table lists these as PARTIAL or IMPLEMENTED — NOT TESTED:

1. **Team composition** (weights 40/25/15/10/10, suggested builders): no test asserts it (P1c).
2. **Presence and the offline message queue**: no tests (MS5).
3. **The web onboarding page**, including the GitHub step variants added this week: no component test (the page cannot be rendered in the test harness) and never run signed in in a browser (ON1, ON2).
4. **GitHub failure modes** (revoked OAuth, renamed or deleted repositories, forks): the PRD itself says 'to design and test' (GH4). The whole verification path has only ever run against a mock GitHub.
5. **Real-time delivery** (MS2) and **simultaneous acceptances** of one role (PR4): logic tested, real behaviour never exercised.
6. **Search fallback on server failure** (SE3), **recently viewed** (DI5), **cover and private-file uploads and upload failures** (TS9, TS10).
7. **Account deletion end to end**: the database function is tested; the per-table retention review, image removal and the UI path are not (AU15).
8. **Every signed-in page** in a real browser against a real backend, including responsive layout and keyboard behaviour of the workspace (WB1, SW6).
9. **Admin and moderation**: the functions are tested; there is no screen and no admin row, and the SQL editor cannot call them, so how a report is read and acted on has never been exercised (TS4).

## 7. Manual tests for you, step by step

Use **two** email addresses you control (for example `you+a@gmail.com` and `you+b@gmail.com` reach the same inbox). Run these on **Preview first** (https://assembly-preview.vercel.app, which has Google and GitHub on and data you can throw away), then repeat the core ones on **Production**. Write down anything odd, with a screenshot.

**M1. Sign-up and confirmation (AU4, AU1, ON1).** Sign out. Create an account with address A. One email from Assembly should arrive within about a minute. Click the link: you land on the site (never on localhost) and can log in. Finish onboarding: pick skills and experience, drag the hours slider (it must show a number, never NaN), pick interests, and see starter matches with reasons.

**M2. Password reset (AU6).** Log out, click Forgot password, enter A. The email arrives, the link opens a set-new-password screen, the new password works and the old one does not.

**M3. Google sign-in (AU11).** With a Google account never used on Assembly, click Continue with Google, approve, and confirm you arrive signed in, in onboarding. Delete that account afterwards (M11).

**M4. GitHub sign-in and account linking (AU13, AU14).** Do the same with GitHub; Settings should then show the GitHub account as connected. Then try Continue with Google using a Google account whose email equals an existing Assembly account, and note whether you end up in that account.

**M5. The two-account journey (the core product).** Account A creates a project (four steps, two roles, a roadmap). Account B, in another browser or a private window, finds it in Discover, opens it and applies (first-week plan under 100 words, honest hours). A sees the application, reviews it and accepts. Both see each other on the team. A starts a sprint, adds three tasks and assigns one to B. B moves it To Do, In Progress, In Review, Done, then submits a weekly check-in with a link and 'my part'. A acknowledges it. B messages A and A replies. Both open Notifications: every step produced one notification that opens the right page. A ships the project with a link and note. Check the showcase and each person's profile.

**M6. Real-time messaging (MS2, MS5).** With A and B in two windows side by side, send messages both ways: they should appear within about a second without refreshing. Turn off Wi-Fi on B, send a message (it must show as failed or queued, not vanish), turn Wi-Fi back on and retry: exactly one copy arrives. Check unread counts and the online indicator.

**M7. Uploads (TS9).** Change your avatar twice (the old file must disappear and the picture must show everywhere), set a project cover, then try an oversized file and a non-image file: each should give a plain message.

**M8. Feedback, report, block (TS3, TS8).** Send feedback from Settings (one 'Thank you' toast, the sheet closes). From B, report A's project and block A: B no longer sees A in Discover or messages, and A cannot message B. Decide how you will read the report (see P1).

**M9. Privacy between users (PV2).** As B, paste the web address of one of A's private pages (A's workspace before B joined, or A's direct message thread) into the browser: you must see a refusal or a not-found page, never A's data. Signed out, open a project address: you must be sent to sign-in.

**M10. Keyboard-only pass (B1, B2).** On the sign-up page use only Tab, Shift+Tab, Enter and Space to reach and open Terms and Privacy Policy, create an account and log in. On the legal page press Tab until the text area is focused (it shows a ring) and scroll with PageDown. On the live site the first check fails until the fix is deployed.

**M11. Delete account (AU15).** In Settings delete account B after M5: you are signed out, A's project is unaffected, B's avatar file is gone from storage, and B cannot log in again. Delete A too: a project with nobody else on it is deleted.

**M12. Phone-size pass (WB1).** On your phone, open the site, sign in and repeat a short version of M5. Check nothing is cut off, buttons are tappable and the keyboard does not hide the fields.

**M13. Support mailbox (DP5).** Send an email to `support@assemblyapp.dev` from a different address. It should reach your inbox within about ten minutes (check Spam). Reply to it.

## 8. Not ready for real users

- **GitHub verification, sync and 'Check on GitHub':** never run against real GitHub, and the Production functions are not deployed, so the buttons are hidden. That is the right state for launch; do not announce it.
- **Anything the PRD marks not built:** team invitations, the Archived state, public showcase links, the public builder profile and portfolio, case studies, a per-person contribution history, choosing your own handle, task dependencies, an admin screen. The PRD calls separating what the team built from what a person contributed 'the most important requirement'; it is not built.
- **Push notifications:** phone-only; not part of the web launch.
- **Moderation:** no admin screen and no admin row, and the SQL editor cannot run the admin functions, so reports and feedback are read with plain queries. Acceptable for 5 to 10 trusted users if you check daily; not for more.
- **Discover is nearly empty:** Production has one account and one project that is not launch-ready. New users would see almost nothing.
- **Legal:** operator name unset, support mailbox untested, text not reviewed by a qualified person.

## 9. Recommended next actions

**P0: before inviting anyone**
1. Run M1, M5, M6, M8, M9 and M11 with real accounts (Preview first, then Production). No signed-in flow has been verified end to end.
2. Name the operator (`OPERATOR_NAME`), test the support mailbox (M13), then rebuild and redeploy; have the legal text reviewed.
3. Put two or three genuinely launch-ready projects on Production (a defined V1, two or more roles, three or more milestones, an active founder), created by real people, so Discover is not empty.
4. Switch on uptime monitoring and keep a fresh, verified, encrypted backup before the first invite.

**P1: soon after**
5. Deploy the B1 to B3 fixes (done in the working tree and verified locally; see section 10), then re-run axe and M10 on the live site.
6. Revoke the excess privileges on all public tables (B4) with a migration tested locally, then on Preview, then on Production.
7. Decide and document how reports, feedback and error logs are reviewed (an admin row plus a small admin screen, or a daily SQL routine).
8. Add tests for team composition, presence, the search fallback, simultaneous acceptance, and a component test for the web onboarding page.
9. Explain the six unembedded Preview profiles (B5) and watch the Production sweep once real profiles exist.

**P2: later**
10. Clear the React-compiler lint errors (B8); update dependencies (B7); make the Edge test command skip or install Deno and make the speed test load-tolerant (B6).
11. Build the PRD's not-built features in the PRD's order (moderation tools, invitations, case studies and public profiles), each with its privacy review.
12. Consider PKCE for sign-in returns (it also changes the password-reset link flow, so it needs its own tests).

## 10. Update after the P1 fixes (same day)

Re-run after the changes: typecheck clean; lint 52 errors, 68 warnings (unchanged); unit 323 of 324 (the same load-sensitive speed test; 6 of 6 alone); components **366 of 366** (24 suites, +5 new accessibility tests); database **978 checks, 0 failed** (32 suites, +11 new privilege checks). In a real browser, axe now reports **0 violations** on the sign-in page (both modes, two widths) and on both legal pages; the Terms and Privacy Policy links are real links reached by Tab and opened with Enter; the legal text scrolls with the keyboard and shows a focus ring. These fixes exist only in the working tree: the live site still has B1 to B3 until you approve a deploy.

## 11. What I could not do

I could not sign in as a real user anywhere, so I could not click through any signed-in screen in a real browser. I did not touch Production data, settings, secrets or users, did not run migrations, and did not deploy. I installed Playwright, axe-core and Deno only in a scratch folder outside the repository. I did not fix anything I found.

## 12. Update after real Preview end-to-end testing (23 December 2026, later)

This section **supersedes** sections 10 and 11 and any "IMPLEMENTED, NOT TESTED" or "MANUAL TEST REQUIRED" status below for the rows listed here. Section 10's remark that the B1 to B3 fixes are not deployed is out of date: they were deployed to Preview and Production after approval. Full evidence and the complete 98-line ledger are in `docs/FINAL_PRELAUNCH_QA_REPORT.md`. Method: three disposable accounts through the real UI on Preview, backend state checked by read-only queries, accounts deleted afterwards (0 residue).

### Status changes (PASS means executed against real Preview data with recorded evidence)
| PRD v4 area | New status | Evidence |
|---|---|---|
| Sign-up, email confirmation, login, logout, protected redirect | PASS | confirmation email delivered, link returns to Preview and signs in |
| **Password reset** | **FAIL** | email delivered, but the new-password form disappears about 150 ms after it appears (see N1 in the final report) |
| Onboarding (8 steps), handles, completion recorded | PASS | profile columns verified |
| Profile edit, avatar upload/replace/delete | PASS | storage object and public URL checked; project cover upload not exercised (PARTIAL) |
| Create project (5-stage wizard), roles, milestones, tasks, search index, edit and re-index | PASS | 2 roles, 4 milestones, 13 tasks verified |
| Discover, match %, command-palette search | PASS | |
| Apply, accept, decline, member added, notifications | PASS | |
| Sprint start, task lifecycle, blocked flag, task comments | PASS | note N3 (rapid synthetic clicks duplicate comments) |
| Check-in with evidence, acknowledgement, update post, ship, showcase | PASS | |
| Team chat, DM, presence, read receipts, reconnect | PASS | realtime timings 0.3 to 0.9 s |
| Notifications and deep links | PASS | |
| Feedback, report, block | PASS | |
| Authorization boundaries (31 checks with real tokens) | PASS (30), NOT TESTED (1: retros) | |
| Account deletion, cascade | PASS | 0 residual rows in all public tables |
| Embeddings (profile and project) via real function | PASS | within about 1 minute |
| Responsive layout, signed in (16 pages x 5 widths) | PASS | 0 overflow, blank, console or HTTP errors |
| Accessibility, signed in | FAIL | axe violations on 24 of 32 combinations (N2) |
| Google/GitHub sign-in start and error handling | PASS (start only) | completion needs a real provider account: MANUAL |
| GitHub verify and sync | MANUAL / not deployed on Production | |
| Time-based jobs, second sprint review, saved projects/filters | IMPLEMENTED, NOT TESTED live | database-tested only |

### Bugs added to the table in section 5
N1 password reset cannot be completed (High); N2 signed-in accessibility violations (Medium); N3 duplicate comments on rapid synthetic clicks (Low); N4 raw OAuth error wording (Low); N5 stage not advancing / showing "Idea" after ship (Low); N6 assignee can reopen a Done task (Low, decide intent).
B5 (six profiles without embeddings) is **not a defect**; B4 SQL is prepared and **not applied**.

### Final regression after all changes
Typecheck clean; lint 52 errors / 68 warnings (baseline); unit 323 of 324 (load-sensitive speed test, 6 of 6 alone); components 366 of 366; database 978 checks, 0 failed; Edge 33 of 33; backup/restore 66 of 66; acceptance 49 of 49.

### Update: password reset fixed on Preview (23 December 2026, later)
**Password reset: FAIL becomes PASS on Preview** (22 of 22 real-email checks; root cause was the root layout swapping the reset screen for a splash when the link signed the person in; see `docs/FINAL_PRELAUNCH_QA_REPORT.md` section 10). **Production is not yet fixed or deployed.** Suites after the fix: unit 324/324, components 376/376, database 978/0, Edge 33/33, backup 66/66, acceptance 49/49.

## 13. Final readiness classification (23 December 2026, end of day)

Every row of section 4 re-classified using all evidence to date: the real Preview two-account journey, the Production sign-up/onboarding/deletion smoke test (13 of 13), the Production password-reset test (19 of 19 checks, which include the 13 core steps), and the regression suites. "Built and tested" means exercised on real PostgreSQL or in a real browser against a real backend, with recorded evidence; mocked-only results do not qualify. Support forwarding is treated as done and tested per the owner.

**Totals (127 requirements):** Built and tested: 68, Built, not fully tested: 38, Not implemented: 16, Partially implemented: 4, Not applicable (phone only): 1.

| ID | Requirement | Final class | Basis / gap |
|---|---|---|---|
| AU1 | 5.1/8.20 | Built and tested | Real PostgreSQL and/or real Preview journey |
| AU2 | 8.20 | Built and tested | Real PostgreSQL and/or real Preview journey |
| AU3 | 8.20/9 | Built and tested | Real PostgreSQL and/or real Preview journey |
| AU4 | 8.1 | Built and tested | Production sign-up and confirmation, 23 Dec (PS-1 to PS-4) |
| AU5 | 8.1 | Built, not fully tested |  |
| AU6 | 8.1/8.20 | Built and tested | Preview 22/22 and Production 19/19 real-email checks |
| AU7 | 8.20 | Built and tested | Real PostgreSQL and/or real Preview journey |
| AU8 | 8.20 | Built and tested | Real Preview two-account journey, 23 Dec (offline send queue is lost on close: known limit) |
| AU9 | 8.20 | Built, not fully tested |  |
| AU10 | 5.1/8.20 | Built and tested | Start of the provider flow only; completing it is manual |
| AU11 | 5.1/8.20 | Built, not fully tested | needs a real Google login |
| AU12 | 5.1/8.20 | Built and tested | Start of the provider flow only; completing it is manual |
| AU13 | 8.16/8.20 | Built, not fully tested | needs a real GitHub login |
| AU14 | 8.20 | Built, not fully tested | needs two real provider accounts |
| AU15 | 5.1/9 | Built and tested | UI deletion on Preview (3 accounts) and Production (2): 0 residue, other accounts untouched |
| AU16 | 5.1 | Not implemented | Outstanding or deferred per the PRD |
| ON1 | 5.1/8.1 | Built and tested | Real Preview E2E; Production for sign-up, onboarding and email (create wizard has 5 stages, PRD says 4) |
| ON2 | 8.1 | Built, not fully tested | no test |
| ON3 | 5.1 | Built, not fully tested | time zone, languages and past projects not exercised |
| ON4 | 8.1 | Built and tested | Real Preview E2E; Production for sign-up, onboarding and email (create wizard has 5 stages, PRD says 4) |
| ON5 | 5.1/8.16 | Built, not fully tested |  |
| DI1 | 5.2 | Built and tested | Real PostgreSQL and/or real Preview journey |
| DI2 | 5.2/8.10 | Built and tested | Real PostgreSQL and/or real Preview journey |
| DI3 | 5.2/8.10 | Built and tested | Real PostgreSQL and/or real Preview journey |
| DI4 | 5.2/8.10 | Built, not fully tested |  |
| DI5 | 5.2/8.10 | Built, not fully tested |  |
| DI6 | 5.2 | Built, not fully tested |  |
| DI7 | 5.2/8.12 | Built and tested | Real Preview E2E; Production for sign-up, onboarding and email (create wizard has 5 stages, PRD says 4) |
| DI8 | 8.12 | Built and tested | Real PostgreSQL and/or real Preview journey |
| DI9 | 5.2 | Not implemented | Outstanding or deferred per the PRD |
| SE1 | 5.3/8.11 | Built and tested | Real PostgreSQL and/or real Preview journey |
| SE2 | 5.3/8.11 | Built and tested | Real Preview E2E; Production for sign-up, onboarding and email (create wizard has 5 stages, PRD says 4) |
| SE3 | 8.11 | Built, not fully tested |  |
| SE4 | 8.11 | Built, not fully tested |  |
| PR1 | 5.4/8.13 | Built and tested | Real Preview E2E; Production for sign-up, onboarding and email (create wizard has 5 stages, PRD says 4) |
| PR2 | 5.4/8.13 | Built, not fully tested |  |
| PR3 | 8.13 | Built and tested | Real PostgreSQL and/or real Preview journey |
| PR4 | 8.13 | Built, not fully tested |  |
| PR5 | 5.4 | Built and tested | Real Preview E2E; Production for sign-up, onboarding and email (create wizard has 5 stages, PRD says 4) |
| PR6 | 8.13 | Not implemented | Outstanding or deferred per the PRD |
| AP1 | 5.5/8.3 | Built and tested | Real PostgreSQL and/or real Preview journey |
| AP2 | 8.3/8.14 | Built and tested | Real PostgreSQL and/or real Preview journey |
| AP3 | 5.5/9 | Built and tested | Real PostgreSQL and/or real Preview journey |
| AP4 | 8.14 | Built and tested | Real PostgreSQL and/or real Preview journey |
| AP5 | 8.14 | Built and tested | Real PostgreSQL and/or real Preview journey |
| AP6 | 8.3 | Built and tested | Real PostgreSQL and/or real Preview journey |
| AP7 | 5.5 | Built, not fully tested |  |
| AP8 | 8.14 | Built, not fully tested |  |
| AP9 | 8.14 | Built, not fully tested |  |
| AP10 | 8.14/5.13 | Not implemented | Outstanding or deferred per the PRD |
| SW1 | 8.4 | Built and tested | Real PostgreSQL and/or real Preview journey |
| SW2 | 8.4/8.15 | Built and tested | Real PostgreSQL and/or real Preview journey |
| SW3 | 8.4/8.15 | Built and tested | Real PostgreSQL and/or real Preview journey |
| SW4 | 8.4/8.15 | Built and tested | Real PostgreSQL and/or real Preview journey |
| SW5 | 8.4 | Built and tested | Real PostgreSQL and/or real Preview journey |
| SW6 | 8.4/5.6 | Built, not fully tested |  |
| SW7 | 8.15 | Built, not fully tested |  |
| CK1 | 8.5 | Built and tested | Real PostgreSQL and/or real Preview journey |
| CK2 | 8.5 | Built, not fully tested | job exists; delivery to a real person not seen |
| CK3 | 8.5/8.15 | Built and tested | Real PostgreSQL and/or real Preview journey |
| CK4 | 8.15 | Built, not fully tested | job exists; not seen by a real founder |
| CK5 | 8.15 | Built, not fully tested | database-tested only |
| CR1 | 8.6/8.16 | Built and tested | Real PostgreSQL and/or real Preview journey |
| CR2 | 8.6/8.16 | Built and tested | Real PostgreSQL and/or real Preview journey |
| CR3 | 8.16 | Built and tested | Real PostgreSQL and/or real Preview journey |
| GH1 | 8.16 | Built and tested | Real PostgreSQL and/or real Preview journey |
| GH2 | 8.16 | Built, not fully tested | only run against a mock GitHub; functions not on Production |
| GH3 | 8.16 | Built, not fully tested | never run against real GitHub |
| GH4 | 8.16/9 | Built, not fully tested |  |
| GH5 | 8.16 | Built, not fully tested |  |
| MS1 | 8.7/8.17 | Built and tested | Real PostgreSQL and/or real Preview journey |
| MS2 | 8.7 | Built and tested | Real Preview two-account journey, 23 Dec (offline send queue is lost on close: known limit) |
| MS3 | 8.7 | Built and tested | Real Preview two-account journey, 23 Dec (offline send queue is lost on close: known limit) |
| MS4 | 8.17 | Built and tested | Real Preview two-account journey, 23 Dec (offline send queue is lost on close: known limit) |
| MS5 | 8.17 | Built and tested | Real Preview two-account journey, 23 Dec (offline send queue is lost on close: known limit) |
| MS6 | 8.7 | Built and tested | Real PostgreSQL and/or real Preview journey |
| NO1 | 8.8 | Built and tested | Real PostgreSQL and/or real Preview journey |
| NO2 | 8.8 | Not applicable (phone only) | Phone-only |
| SH1 | 8.9 | Built and tested | Real PostgreSQL and/or real Preview journey |
| SH2 | 8.9/8.19 | Built and tested | Real PostgreSQL and/or real Preview journey |
| SH3 | 5.8 | Built, not fully tested |  |
| SH4 | 5.8/8.19 | Not implemented | Outstanding or deferred per the PRD |
| TS1 | 5.10 | Built and tested | Real PostgreSQL and/or real Preview journey |
| TS2 | 5.10/10 | Built and tested | Real PostgreSQL and/or real Preview journey |
| TS3 | 5.10 | Built and tested | Real PostgreSQL and/or real Preview journey |
| TS4 | 5.10 | Partially implemented | admin functions tested; no admin screen |
| TS5 | 5.10/8.x | Built, not fully tested |  |
| TS6 | 5.10 | Built and tested | Real PostgreSQL and/or real Preview journey |
| TS7 | 5.10 | Built and tested | Real PostgreSQL and/or real Preview journey |
| TS8 | 8.x | Built and tested | Real PostgreSQL and/or real Preview journey |
| TS9 | 10 | Built, not fully tested | avatar tested; project cover and failure cases not |
| TS10 | 10 | Built, not fully tested |  |
| WB1 | 5.11 | Built and tested | Real Preview E2E; Production for sign-up, onboarding and email (create wizard has 5 stages, PRD says 4) |
| WB2 | 5.11 | Built and tested | Real PostgreSQL and/or real Preview journey |
| WB3 | 6 | Partially implemented | signed-out pages 0 axe violations; signed-in pages have axe violations (Edit project names, Discover nested controls, label/name mismatch) |
| WB4 | 5.11 | Built, not fully tested |  |
| WB5 | 5.11 | Built, not fully tested |  |
| WB6 | 12 | Built and tested | Real PostgreSQL and/or real Preview journey |
| WB7 | 14 | Built and tested | Real PostgreSQL and/or real Preview journey |
| P1a | 5.12 | Built, not fully tested |  |
| P1b | 5.12/8.18 | Built and tested | Real PostgreSQL and/or real Preview journey |
| P1c | 5.12/8.18 | Built, not fully tested | no test of weights |
| P1d | 5.12 | Built and tested | Real PostgreSQL and/or real Preview journey |
| P1e | 8.18 | Not implemented | Outstanding or deferred per the PRD |
| LC1 | 5.13 | Built and tested | Real PostgreSQL and/or real Preview journey |
| LC2 | 5.13 | Not implemented | Outstanding or deferred per the PRD |
| LC3 | 5.13 | Built and tested | Real PostgreSQL and/or real Preview journey |
| LC4 | 5.13 | Not implemented | Outstanding or deferred per the PRD |
| BX1 | 5.14 | Not implemented | Outstanding or deferred per the PRD |
| BX2 | 5.15 | Not implemented | Outstanding or deferred per the PRD |
| BX3 | 5.16 | Not implemented | Outstanding or deferred per the PRD |
| BX4 | 5.17/5.18 | Not implemented | Outstanding or deferred per the PRD |
| BX5 | 8.21 | Not implemented | Outstanding or deferred per the PRD |
| ED1 | 9 | Built, not fully tested |  |
| ED2 | 9 | Not implemented | Outstanding or deferred per the PRD |
| ED3 | 9 | Built and tested | Real PostgreSQL and/or real Preview journey |
| PV1 | 10 | Built and tested | Real PostgreSQL and/or real Preview journey |
| PV2 | 10 | Built and tested | Real Preview two-account journey, 23 Dec (offline send queue is lost on close: known limit) |
| AN1 | 11 | Built, not fully tested | synthetic data only |
| AN2 | 11 | Not implemented | Outstanding or deferred per the PRD |
| DP1 | 13/14 | Built and tested | Real PostgreSQL and/or real Preview journey |
| DP2 | 13 | Partially implemented | only `embed` deployed on Production; GitHub functions deliberately absent |
| DP3 | 14 | Built, not fully tested | 66 backup checks pass; no restore drill; no retention |
| DP4 | 14 | Built and tested | Real Preview E2E; Production for sign-up, onboarding and email (create wizard has 5 stages, PRD says 4) |
| DP5 | 14 | Built and tested | Owner confirmed forwarding was set up and tested; not independently verified by me |
| DP6 | 14 | Partially implemented | operator name unset; legal text is an unreviewed draft |
| DP7 | 14 | Not implemented | Outstanding or deferred per the PRD |


## 14. Final recommendation (23 December 2026, end of day)

### Verdict
**Ready for the first supervised group of 5 to 10 testers.** No technical launch blocker remains. It is **not ready for public promotion** until the owner decisions below are made.

Evidence behind the verdict: live Production deployment verified (6 of 6 checks); Production sign-up, confirmation, onboarding, login and deletion **13 of 13**; Production password reset **19 of 19** (the 13 core steps plus the expired, reused and invalid link cases); real Preview two-account journey and 31 authorization checks; regression suites all green (unit 324/324, components 376/376, database 978/0, Edge 33/33, backup 66/66, acceptance 49/49). Production was restored to exactly 1 user, 1 profile, 0 projects, 1 stored file after each test. Per-requirement classification: `docs/PRD_V4_VERIFICATION_REPORT.md` section 13 (127 requirements: 68 built and tested, 38 built but not fully tested, 4 partially implemented, 16 not implemented, 1 phone-only).


See `docs/FINAL_PRELAUNCH_QA_REPORT.md` section 13 for blockers versus optional items, the GitHub console error, SQL 052 and the legal decisions.

## 15. Update after the Preview-only verification of the remaining testable features (23 December 2026)

76 new real-Preview checks (see `docs/FINAL_PRELAUNCH_QA_REPORT.md` section 14). Requirement changes:

| ID | Before | Now | Evidence |
|---|---|---|---|
| AU5 | Built, not fully tested | Built and tested | Duplicate sign-up creates no second account, signs nobody in, and shows a neutral notice (DUP-1, DUP-2) |
| ON3 | Built, not fully tested | Built and tested | Time zone, languages, degree saved and persisted; past project added and shown (PF-1,2,4; PP-1..3). PF-3: these fields are not shown on the public profile |
| DI4 | Built, not fully tested | Built and tested | Real Preview 23 Dec: Beginner, combined and impossible filter sets, counts equal the list and the database; clear and empty state (DI4-1..5) |
| DI5 | Built, not fully tested | Built and tested | Saved: save, reload, list, unsave, double click, deleted project (SV-1..6). Recently viewed: newest first, no duplicates, per user on the device (RV-1..3) |
| DI6 | Built, not fully tested | Built and tested | Home Seats for you equals Discover for founder and teammate (HM-1); founder project page shows Team composition and Suggested teammates matching the database (HM-3). Low finding HM-2: count differs by one after you apply to a seat |
| SE3 | Built, not fully tested | Built and tested | Server search blocked: on-device fallback finds the project and tolerates one wrong letter (SE3-1, SE3-2) |
| PR4 | Built, not fully tested | Partially implemented | FAIL: two pending applications for one seat can BOTH be accepted, at the same moment or one after the other; the seat is not protected (PR4-1) |
| AP7 | Built, not fully tested | Built and tested | Founder messaged a pending applicant from the review page; real-time both ways; third parties blocked (DM-1..6) |
| AP8 | Built, not fully tested | Built and tested | Review page shows seat hours, time zone overlap, track record, answers, pipeline stage, private note, Message (FR-1..4) |
| SW6 | Built, not fully tested | Built and tested | By teammate, By status and List views and the task drawer exercised on real data (BV-1, TD-1, TD-2) |
| SW7 | Built, not fully tested | Built and tested | Mentions notify exactly the mentioned teammates once; not the author, not outsiders (MN-1..5) |
| CK5 | Built, not fully tested | Built and tested | Three real accounts wrote retrospectives; action items; outsider boundary tested (RT-1..5, SEC-5, SEC-5b) |
| TS9 | Built, not fully tested | Built and tested | Cover upload through the real file chooser, wrong-type and oversized files refused, other folders and listing refused (CV-1..4) |
| TS10 | Built, not fully tested | Partially implemented | Team-only rules verified at storage level (PFI-1, PFI-2), but no screen in the app uploads to the private bucket |
| P1a | Built, not fully tested | Built and tested | My progress numbers equal the database; deadlines, accomplishments, applications (MP-1..3) |

**Revised totals (127 requirements):** Built and tested: 81, Built, not fully tested: 23, Not implemented: 16, Partially implemented: 6, Not applicable (phone only): 1.

Also changed: SEC-5 (outsider cannot read retrospectives) moved from NOT TESTED to PASS. Items still not testable here: founder-inactive state change (needs 45 quiet days), real delivery of time-based reminders, Google/GitHub completion, phone and other browsers.

## 16. Role capacity fix prepared (23 December 2026)
PR4 stays **Partially implemented** until the fix is applied and re-tested on Preview. The fix (`supabase/proposed/053_role_capacity.sql`) is written and passes 16 in-process and 10 real-concurrency checks, with controls that fail on the old database; it is NOT applied to Preview or Production. Evidence: `docs/FINAL_PRELAUNCH_QA_REPORT.md` section 15.

## 17. Role capacity fix verified on Preview (23 December 2026)
PR4 (team capacity: a full role refuses acceptance; simultaneous acceptances are safe) is now **Built and tested on Preview** (13 hosted checks plus 6 simultaneous rounds, restored baseline). **Production still has the defect** until `supabase/proposed/053_role_capacity.sql` is applied there with approval. Revised totals if Production is counted as pending: 82 built and tested, 23 built but not fully tested, 5 partially implemented, 16 not implemented, 1 phone-only (of 127). Evidence: `docs/FINAL_PRELAUNCH_QA_REPORT.md` section 16.

## 18. Role capacity fix on Production (23 December 2026)
PR4 is now **Built and tested on Preview and Production** (8 real Production checks, baseline restored). Totals of 127 requirements: 82 built and tested, 23 built but not fully tested, 5 partially implemented, 16 not implemented, 1 phone-only. Evidence: `docs/FINAL_PRELAUNCH_QA_REPORT.md` section 17.

## 19. Group A results (23 December 2026, night)
Of the 11 "built, not fully tested" requirements tested on Preview: **AU9, ON2, PR2, AP9, TS5, WB4, WB5, AN1, DP3 and P1c now PASS (Built and tested)**; **SH3 stays Built, not fully tested** (share finding, GitHub stats blocked). New totals of 127: **92 built and tested, 13 built but not fully tested, 5 partially implemented, 16 not implemented, 1 phone-only.** Evidence and the six new low findings: `docs/FINAL_PRELAUNCH_QA_REPORT.md` section 18. 3 test rows remain in the Preview error log until the 30-day clean-up.

## 20. SE4 proposed fix (23 December 2026)
SE4 stays **Built, not fully tested** until applied. Finding: `search_projects` (migration 043, identical on Preview and Production) ignores blocks while the app hides the owners you blocked. **Chosen behaviour: one direction only**: the person who blocked stops seeing the blocked person's projects in search; the blocked person still sees the blocker's projects (as in Discover), so a block is never revealed. Proposed one-condition fix `supabase/proposed/054_search_respects_blocks.sql` (`not exists` on the caller's own blocks): 16 of 16 local tests pass (6 fail on the old function), output identical to the old function when nobody has blocked anyone, full regression green. NOT applied; waiting for approval. Details: `docs/FINAL_PRELAUNCH_QA_REPORT.md` section 19.

## 21. SE4 verified on Preview (23 December 2026)
SE4 (search respects blocks, one direction only) is **Built and tested on Preview** (10 hosted checks plus restored baseline). **Production still has the old function** until `supabase/proposed/054_search_respects_blocks.sql` is applied there with approval. Totals if counted on Preview: 93 built and tested, 12 built but not fully tested, 5 partially implemented, 16 not implemented, 1 phone-only (of 127). Evidence: `docs/FINAL_PRELAUNCH_QA_REPORT.md` section 20.

## 22. SE4 on Production (23 December 2026)
SE4 is now **Built and tested on Preview and Production** (8 real Production checks, baseline restored). Totals of 127 requirements: 93 built and tested, 12 built but not fully tested, 5 partially implemented, 16 not implemented, 1 phone-only. Evidence: `docs/FINAL_PRELAUNCH_QA_REPORT.md` section 21.
