# Assembly: final pre-launch technical QA report (23 December 2026)

Scope: website only. Real end-to-end tests ran against **Preview** (`assembly-preview.vercel.app`, Supabase `sohvuzsmqyadmrhkaccz`) with disposable accounts. **Production was read-only** (no records, accounts, settings, migrations or emails touched; the only Production action in this QA stretch was the already-approved deploy of the three accessibility fixes). No secrets, passwords or personal emails are in this report. Nothing was marked passed without recorded evidence.

> **Update, same day: N1 (password reset) is fixed and verified on Preview — see section 10.** Production still has the bug until you approve a deploy. Where this report says the reset flow fails (sections 3, 4 and 8, ledger AU-E2E-8a/8), that was the result *before* the fix; the new RS-* entries supersede it. Totals now: 120 recorded checks, 116 PASS, 3 FAIL (the two reset entries now superseded by RS-* passes, plus the synthetic triple-click), 1 NOT TESTED.

## Recommendation (section 9, first)

**Not ready for unattended launch. Ready for a small, supervised first group of 5 to 10 testers once the reset fix is deployed to Production and smoke-tested there.**

1. **P0, fix first: password reset cannot be completed.** The emailed reset link signs the person in, shows "Choose a new password" for under a second, then sends them to Home. They can never set a new password. A tester who forgets a password is locked out (their only route is the support address, which is untested). Production almost certainly has the same defect (the redirect allow-list behaves the same; I cannot prove it without touching Production).
2. Once that is fixed and re-tested on Preview, a supervised launch is reasonable: sign-up, confirmation email, onboarding, projects, applications, teams, tasks, check-ins, chat, notifications, uploads, feedback, reporting, blocking and account deletion all passed with real data, and every authorization boundary tested held.
3. Before inviting anyone outside your own circle: operator name, working support mailbox, and a qualified legal review are still blockers (section 7).

## 1. Every test executed

| Area | What ran | Environment |
|---|---|---|
| Type check | `npm run typecheck` | local |
| Lint | `npm run lint` | local |
| Unit | node test runner, 324 tests | local |
| Component | jest, 24 suites | local (mocked backend) |
| Database | 32 PGlite suites (policies, RPCs, triggers, privileges, proposed 052) | local disposable Postgres |
| Edge functions | 33 checks, real functions on Deno | local, mocked Supabase/GitHub/model |
| Backup/restore | 66 checks, real PostgreSQL 16 `pg_dump`/`pg_restore` | local |
| Acceptance | 49 checks | local, mocked API over real SQL |
| Browser, signed out | sign-in and legal pages, 5 widths, local build and live Production | Brave headless via Playwright |
| Browser, signed in | 16 pages x 5 widths = 80 loads on Preview with real data; axe-core on 32 page/width combinations | Preview |
| Real two-user journey | 98 recorded checks (table in section 4), backend state verified by read-only queries after each step | Preview, 3 disposable accounts (+1 for embeddings) |
| Dependency advisories | `npm audit`, development-bundle module list | local |
| Provider reachability | Google/GitHub authorize endpoints, redirect allow-list probes | Preview and Production (read-only) |

## 2. Exact counts

| Check | Result |
|---|---|
| Typecheck | clean |
| Lint | 52 errors, 68 warnings (unchanged baseline, none from new files) |
| Unit | **323 of 324**. The one failure, `ranking 5000 projects` (500 ms vs 400 ms budget), is load-sensitive: **6 of 6 pass alone** |
| Component | **366 of 366** (24 suites) |
| Database | **978 checks, 0 failed** (32 suites) |
| Edge | **33 of 33** |
| Backup/restore | **66 of 66** |
| Acceptance (mock) | **49 of 49** |
| Browser, signed out | 40 loads, 0 overflow/blank/console/HTTP errors; axe 0 violations |
| Browser, signed in | 80 loads: 0 overflow, 0 blank, 0 not-found, 0 console errors, 0 HTTP>=400. axe: only 8 of 32 combinations clean (section 3) |
| Real E2E ledger | **98 recorded: 94 PASS, 3 FAIL, 1 NOT TESTED** |

Mocked suites (component, Edge, acceptance) prove logic, not production behaviour; the real-Preview ledger is what supports "built and tested".

## 3. Bugs found and fixes

### Fixed (approved, deployed to Preview and Production)
| ID | Issue | Fix | Proof |
|---|---|---|---|
| B1 | Terms/Privacy on sign-up not links | real `<a>` links, client-side navigation | 5 component tests fail on old code, pass on new; keyboard test in browser |
| B2 | Legal scroll area not explicitly focusable/named (originally overstated, corrected) | `tabindex=0`, region, focus ring | browser: Tab reaches it, PageDown scrolls |
| B3 | Google button name did not contain visible text | SVG mark instead of letter "G" | axe 0 violations |
| (extra) | Duplicate "Profile photo updated" toast | single toast host on web | FB-E2E-2: max 1 toast |

### Open, not fixed (outside approved scope; need your approval)
| ID | Severity | Finding |
|---|---|---|
| **N1 (P0)** | High | Password reset cannot be completed (AU-E2E-8a, AU-E2E-8). Hypothesis: root layout's protected-route swap in `src/app/_layout.tsx` (~lines 113 to 139) navigates away once the link signs the person in. A signed-in person who opens `/reset-password` by hand stays there, so the bounce is triggered by the link sign-in. |
| N2 | Medium | Signed-in accessibility: `label-content-name-mismatch` (22 combinations), `button-name` (critical, 5 nodes) and `label` (critical, 3 nodes) on edit-project, `nested-interactive` on Discover (10 nodes), `aria-prohibited-attr` on /apply at 390 px |
| N3 | Low | Three rapid synthetic clicks on Send in a task comment store 3 copies (a real double-click stores one; MS-E2E-4 FAIL is the synthetic case) |
| N4 | Low | Raw provider wording shown on an invalid OAuth code ("invalid request: both auth code and code verifier should be non-empty") |
| N5 | Low | Project stage stays `idea` after sprint start (PRD says building) and edit-project shows "Idea" after ship |
| N6 | Low | An assignee can reopen a Done task to Review (by design? decide) |
| N7 | Info | Reports you sent are deleted with your account (documented in legal text) |
| B4 | Medium | Excess database privileges (anon holds rights on 35 tables, etc.). RLS blocks all of it today. Exact SQL prepared, **not applied**: `supabase/proposed/052_revoke_unneeded_privileges.sql` (recommended), `052b_...` (optional, not recommended) |
| B5 | None | Six Preview profiles without embeddings: not a defect (empty profiles never finished onboarding; the backlog skips empty text) |
| B7 | Low | 41 npm advisories (1 critical Windows-only `cross-spawn`). None of the vulnerable packages ships to the browser; no production runtime risk found |

## 4. End-to-end journeys completed with real Preview data

Three disposable accounts were created through the real UI: A (founder), B (applicant who became a member), C (outsider/decline). Confirmation emails really arrived from the Assembly sending domain to disposable inboxes.

1. **Sign-up to onboarding:** sign-up, confirmation link returns to the Preview site and signs in, 8-step onboarding saves skills, level, hours, interests, headline, bio, country, university, records completion.
2. **Founder:** create project (the real wizard has **5 stages**: Idea, Vision, Team, Collaboration, Launch), 2 roles, 4 milestones, 13 tasks; found in Discover with match %; found by the command palette; edit saved and re-indexed.
3. **Applying:** B and C apply (4-step form); founder notified; accept B (member added, role filled); decline C via confirm dialog.
4. **Execution:** start sprint; assign, start, review, done, block-flag, comment on tasks; check-in with evidence; teammate acknowledges (history recorded); update posted with notification; ship via Edit project (shipped, notifications, contributions, no second ship; showcase shows acknowledgement).
5. **Messaging:** team chat and DM realtime (about 0.3 to 0.9 s), presence, read receipts, catch-up after going offline (about 0.5 s), single storage of each message, real double-click posts once.
6. **Profile and files:** profile edit, avatar upload through a real file chooser (stored in own folder, public URL works, replacement deletes the old file), feedback (stored once, one toast), report project with "also block" (blocking prevents DMs both ways and hides the project from the blocker).
7. **Authorization:** 31 checks with real user tokens, all PASS except SEC-5 (not testable: no retrospectives exist). Outsiders cannot read team tasks, messages, check-ins, comments, files; third parties cannot read DMs, notifications, preferences, absences, feedback or reports; nobody can self-accept, spoof a sender, upload into another's folder, list the private bucket, or run an owner-only RPC; signed-out cannot delete an account.
8. **Account lifecycle:** logout (the button is on the Profile page), protected-route redirect, re-login; password-reset email delivered; **reset completion FAILS (N1)**.
9. **Deletion:** C, B and A each deleted through the two-step UI: 0 residual rows in every uuid column of all public tables, 0 auth users/identities/sessions, avatar files removed, sole-member project removed. Preview returned to 19 users, 19 profiles, 10 projects, 0 storage test objects (CLEAN-1, CLEAN-2).
10. **Embeddings:** a new profile and a new project each got an embedding through the real `embed` function within about a minute; the project entered the search index.

### Full ledger
| ID | What was checked | Result |
|---|---|---|
| AP-E2E-1 | two users apply through the real UI; applications stored (pending, with first-week plan and hours) | PASS |
| NO-E2E-1 | the founder receives one in-app notification per application | PASS |
| AP-E2E-2 | founder accepts one applicant and rejects the other through the UI; statuses and team stored | PASS |
| TS-E2E-1 | founder assigns a task to a teammate (UI), assignment stored | PASS |
| TS-E2E-2 | teammate moves the task To Do -> In Progress (UI); stored as status "doing" | PASS |
| TS-E2E-3 | teammate comments on a task (UI), comment stored | PASS |
| TS-E2E-4 | teammate sends the task for review (UI) | PASS |
| TS-E2E-5 | founder marks the task Done (UI); completion time stored | PASS |
| TS-E2E-6 | a task can be flagged blocked with a reason (UI) | PASS |
| TS-E2E-5b | task is Done again with a completion time | PASS |
| CK-E2E-1 | teammate submits a Completed check-in with link, evidence type and own part (UI); stored as pending review | PASS |
| CR-E2E-1 | a teammate (not the author) acknowledges the contribution through the UI; reviewer and time stored | PASS |
| CR-E2E-2 | every review step is appended to the contribution history | PASS |
| MS-E2E-1 | real-time: founder message appears in the teammate's open page without a reload | PASS |
| MS-E2E-2 | real-time: teammate reply appears in the founder's open page without a reload | PASS |
| MS-E2E-3 | both messages stored once each with the right sender | PASS |
| MS-E2E-4 | three rapid clicks on Send post the message once | **FAIL** |
| MS-E2E-4b | a realistic double click (two real mouse clicks) on Send posts once | PASS |
| MS-E2E-5 | presence: each person sees the other as Online while both have the chat open | PASS |
| MS-E2E-6 | real-time direct message: delivered to the open chat without a reload | PASS |
| MS-E2E-7 | real-time direct message reply arrives | PASS |
| MS-E2E-8 | direct messages are stored once each and marked read when the other person has the chat open (read receipts) | PASS |
| MS-E2E-9 | after a dropped connection the missed message is fetched on reconnect (no reload) | PASS |
| AU-E2E-3 | password login works for all three test accounts (token endpoint) | PASS |
| SEC-1 | outsider cannot read tasks of a team they are not on (real rows exist: 13) | PASS |
| SEC-2 | outsider cannot read messages of a team they are not on (real rows exist: 9) | PASS |
| SEC-3 | outsider cannot read pulse_checkins of a team they are not on (real rows exist: 1) | PASS |
| SEC-4 | outsider cannot read task_comments of a team they are not on (real rows exist: 1) | PASS |
| SEC-5 | outsider cannot read sprint_retros of a team they are not on (real rows exist: 0) | NOT TESTED |
| SEC-6 | outsider cannot read project_files of a team they are not on (real rows exist: 0) | PASS |
| SEC-7 | a team member CAN read the team tasks (control: the block above is not just an empty table) | PASS |
| SEC-8 | an applicant sees only their own application, not other applicants' | PASS |
| SEC-9 | a member who applied sees only their own application | PASS |
| SEC-10 | a third person cannot read A and B's direct messages | PASS |
| SEC-11 | nobody can read another person's notifications | PASS |
| SEC-12 | nobody can read another person's notification_prefs | PASS |
| SEC-13 | nobody can read another person's planned_absences | PASS |
| SEC-14 | nobody can read another person's feedback | PASS |
| SEC-15 | nobody can read another person's reports | PASS |
| SEC-16 | outsider cannot change tasks | PASS |
| SEC-17 | outsider cannot create a task in someone else's project | PASS |
| SEC-18 | outsider cannot post in the team chat | PASS |
| SEC-19 | non-owner cannot rename someone else's project | PASS |
| SEC-20 | a team member (not the owner) cannot rename the project either | PASS |
| SEC-21 | an applicant cannot accept their own (declined) application | PASS |
| SEC-22 | only the owner can decide an application: the applicant calling decide_application is refused and the status is unchanged | PASS |
| SEC-23 | a direct message cannot be sent in someone else's name | PASS |
| SEC-24 | a contributor cannot acknowledge their own contribution by editing the row | PASS |
| SEC-25 | a report cannot be filed in someone else's name | PASS |
| SEC-26 | feedback cannot be filed in someone else's name | PASS |
| SEC-27 | a profile can be edited only by its owner | PASS |
| SEC-28 | a signed-out call cannot delete an account | PASS |
| SEC-29 | a signed-out visitor reads no profiles | PASS |
| SEC-30 | a person cannot upload into another person's avatar folder | PASS |
| SEC-31 | an outsider cannot list the private project-files bucket of a team | PASS |
| SEC-22b | a team member who is not the owner cannot decide applications either | PASS |
| SEC-22c | an outsider cannot reverse another applicant's accepted application | PASS |
| NO-E2E-2 | every event for the teammate produced an in-app notification, and the inbox shows them (accepted, sprint started, task assigned, acknowledged, direct message) | PASS |
| NO-E2E-3 | a notification deep link opens the right place (task assigned -> the project workspace) | PASS |
| NO-E2E-4 | "Mark all as read" marks every notification read in the database | PASS |
| ON-E2E-1 | profile edit through the Settings form is saved (headline and bio) | PASS |
| IMG-E2E-1 | avatar upload through a real file chooser: stored in the person's own folder, profile points at it, and the public address loads signed out | PASS |
| IMG-E2E-2 | replacing the avatar deletes the old file and the new one loads | PASS |
| FB-E2E-1 | feedback sent from Settings: stored once with the right topic, sender, page (no ids) and consent flag | PASS |
| FB-E2E-2 | exactly one "Thank you" toast is shown after sending feedback (duplicate-toast fix, real browser) | PASS |
| FB-E2E-3 | the feedback sheet closes after a successful send | PASS |
| RP-E2E-1 | a project report sent through the UI is stored (kind, reason, open status, reporter) | PASS |
| RP-E2E-2 | "Also block this person" blocks the project owner in the database | PASS |
| RP-E2E-3 | after blocking, the blocker cannot message the blocked person | PASS |
| RP-E2E-4 | the blocked person cannot message the blocker either | PASS |
| RP-E2E-5 | a blocked person's project disappears from the blocker's Discover | PASS |
| PR-E2E-1 | project edit through the UI is saved (pitch changed) | PASS |
| PR-E2E-2 | the search index follows the edit (the new word is now matched by full-text search) | PASS |
| UP-E2E-1 | a project update posted through the UI is stored with the right author | PASS |
| UP-E2E-2 | team members are notified of the update | PASS |
| UP-E2E-3 | the teammate sees the update on the project page | PASS |
| SH-E2E-1 | a team member who is not the owner cannot ship the project | PASS |
| SH-E2E-2 | the owner ships the project through the UI with a link and a note; shipped state is stored | PASS |
| SH-E2E-3 | team members are notified that the project shipped | PASS |
| SH-E2E-4 | each member's contribution record is marked shipped | PASS |
| SH-E2E-5 | a shipped project cannot be shipped again (no Ship button; database refuses) | PASS |
| SH-E2E-6 | the showcase page of the shipped project loads for a signed-in teammate and shows the shipped work and who acknowledged it | PASS |
| AU-E2E-4 | logout from the Profile page ends the session: lands on sign-in and the stored session token is removed | PASS |
| AU-E2E-5 | after logout, a protected page redirects to sign-in | PASS |
| AU-E2E-6 | logging in again with the password works and restores the session | PASS |
| AU-E2E-7 | password-reset email is delivered (from the Assembly domain) after Forgot password | PASS |
| AU-E2E-8a | password reset: after the emailed link the person can choose a new password | **FAIL** |
| AU-E2E-8 | password reset completes: a new password can be set and the old one stops working | **FAIL** |
| DEL-E2E-1 | deleting an outsider account through the UI removes the sign-in account and every row referencing it; the other team's project is untouched | PASS |
| DEL-E2E-2 | deleting a team member removes their account, rows and avatar file; the project and the founder remain | PASS |
| DEL-E2E-3 | deleting the owner when nobody else is on the project removes the account, the project and everything inside it | PASS |
| CLEAN-1 | all disposable test data is gone from Preview after the run (accounts, identities, sessions, embeddings, search rows, storage files, and every row in every public table that referenced them) | PASS |
| EMB-E2E-1 | a new profile gets a recommendation embedding shortly after its owner saves it (real embed function on Preview) | PASS |
| EMB-E2E-2 | a newly published project gets an embedding shortly after it is created | PASS |
| SE-E2E-1 | a newly published project is added to the server search index | PASS |
| CLEAN-2 | the extra embedding-test account and project were deleted through the UI and left nothing behind (account, project, both embeddings, search row) | PASS |
| OA-E2E-1 | provider sign-in return, provider denied access: a readable message, still signed out, address bar cleaned | PASS |
| OA-E2E-2 | provider sign-in return, returned with an invalid code: a readable message, still signed out, address bar cleaned | PASS |

## 5. Integrations genuinely verified

| Integration | Evidence |
|---|---|
| Preview email delivery (confirmation, password reset) from the Assembly domain via Resend | emails received in disposable inboxes, links worked |
| Supabase Auth: password login, logout, confirmation return URL | E2E |
| Supabase Realtime: chat, DM, presence, reconnect | timings measured |
| Supabase Storage: upload, replace, delete, public URL, private bucket | E2E + boundary checks |
| `embed` Edge Function (Preview), sweep job (Production, verified 200 every 10 min earlier) | EMB-E2E-1/2 |
| Google/GitHub sign-in **start**: both buttons reach accounts.google.com / github.com on Preview; Production authorize endpoints redirect to the providers with the Production callback | OA-E2E-1/2, read-only probes |
| OAuth error handling: provider denial and invalid code show a message, stay signed out, clean the address bar | OA-E2E-2 |
| Redirect allow-list: `/reset-password` honoured, foreign redirects refused (Preview and Production) | read-only probes |

## 6. Not automatable or not verified, and why

| Item | Why |
|---|---|
| Completing Google or GitHub sign-in | needs a real provider account (creation requires CAPTCHA/phone) |
| GitHub verification and PR/commit sync | need a linked real GitHub account and a server token; functions not deployed on Production (buttons are hidden by design) |
| Push notifications | phone-only |
| Support mailbox inbound delivery | needs your mailbox and a human sending from another provider |
| Screen-reader behaviour, real phones, Safari, Firefox | only headless Brave was available |
| Production real-account smoke test | Production is read-only for me |
| Time-based features (48 h application expiry, Sunday check-in prompt, sprint-end reminder) | database-tested and jobs exist; not observed live |
| Second sprint review/retrospectives, saved projects/filters, project cover upload | not exercised in the E2E |
| SEC-5 (retro boundary) | no retro rows exist, so an empty result proves nothing |
| Legal adequacy | needs a qualified reviewer |

## 7. Outstanding security and legal blockers

Security: N1 (reset, availability of recovery); B4 (privileges, SQL ready); signed-in accessibility N2; implicit OAuth flow (PKCE is a separate tested change); keep Confirm email ON; no real-account Production smoke yet.

Legal: `OPERATOR_NAME` unset (must be the exact name you choose); support address not proven to receive mail; no backup retention period exists (the text correctly states none); age 13 and privacy-law applicability need review; unencrypted local backup folders conflict with the "encrypted" wording. See `docs/LEGAL_DRAFT_REVIEW_2026-12-23.md` and `docs/LAUNCH_SUPPORT_SETUP.md`.

## 8. Exact actions still needing you

1. Say **yes or no to fixing the password-reset flow**. I then fix, re-test on Preview with a fresh disposable account, and ask before any Production deploy.
2. Approve **052** (recommended): run the three lines in the Supabase SQL Editor on **Preview first**, tell me, I run the signed-out probe and a signed-in pass; then Production.
3. Give the **operator name** and set up and test **support@** forwarding (steps in `docs/LAUNCH_SUPPORT_SETUP.md`), then I rebuild.
4. Arrange a **qualified legal review**.
5. After the fix: a **Production smoke test** with a throwaway address you control (sign up, confirm, reset, delete); or approve me doing it.
6. Try **Google and GitHub sign-in** once on Production with your own provider accounts, then delete the test accounts.
7. Check on your own phone, Safari and Firefox (10 minutes), and confirm your backup storage.
8. Pick a public-safe git identity so I can make a local commit.

## 9. Recommendation

See the top of this report: fix N1, re-test, then run a supervised group of 5 to 10 testers while you read the support inbox daily. Do not announce publicly until the legal and support items in section 7 are done.

## Where the test scripts are
The scripts and ledger live outside the repo (`/tmp/e2e`) because their state files contain disposable passwords. Sanitised scripts can be copied into the repo on request.

## 10. Password-reset fix (23 December 2026, after approval)

**Status: fixed and verified on Preview. Deployed to Preview only. NOT deployed to Production** (you said not to; the live site still has the bug until you approve a deploy).

### Root cause (confirmed, not guessed)
The reset link signs the person in with a one-time session (that is how Supabase lets them change a password). The root layout (`src/app/_layout.tsx`) decides what to show from "signed in or not". The instant the link signed the person in, two things happened: (1) the layout swapped its whole screen tree for a loading splash while the signed-in person's data loaded, which **unmounted the "Choose a new password" screen**; (2) when the tree came back, the router had rebuilt its state and opened Home (or onboarding). Nothing was wrong with the email, the tokens or Supabase.
**Proof:** I reproduced it in a local build against Preview with a recovery-style address (form at about 0.4 s, route `/` at about 0.9 s, caught by logging every address change). With the fix, the same test keeps the form for the whole 6 s observation.

### Change (no database, settings or Production change)
- New `src/lib/recovery.ts`: a small "this person is mid password reset" marker (kept per browser tab, so a reload keeps it).
- `src/app/_layout.tsx`: while the marker is set the layout treats the person as signed out, so the reset screen is never swapped for the splash and nothing loads for them.
- `src/app/reset-password.tsx`: sets the marker **before** the link signs the person in; keeps the form after a reload; on an expired, invalid or reused link it clears the marker, removes the half session (`signOut` local) and shows "Link problem" with a way back; clears the marker after the password is saved.
- `src/lib/auth.tsx`: ordinary sign-in, sign-out and a provider sign-in return also clear the marker, so abandoning a reset never leaves the app stuck.
No arbitrary delays or hidden redirects.

### Tests
- **New component suite `tests/component/resetPassword.test.tsx`: 10 tests.** Marker set before the tokens sign in; form appears; expired/reused link; tokens Supabase refuses (half session removed); reload mid-reset keeps the form; reload after the session is gone says expired; opened by hand; too-short and refused passwords keep the form; saving ends the reset; layout masks the session; ordinary sign-in ends a half reset. **Proof they bite:** with the layout line reverted, the layout test fails (9 pass, 1 fail); with the fix, 10 of 10.
- **Real Preview, real email (disposable account, Guerrilla inbox): 22 of 22 PASS** (list below). The real link signed in and the form stayed 38 of 38 samples over 15 s, 0 console errors, tokens removed from the address, reload kept the form, new password saved, **new password works at the server (HTTP 200), old password refused (HTTP 400)**, the same link used again shows "Link problem / expired" and signs nobody in, invalid-token and server-error addresses show the same plain message, a second full reset works.
- **Regression of other flows on the fixed Preview build:** sign-up with real confirmation email (from `noreply@assemblyapp.dev`, lands on onboarding, 0 page errors), UI log-in with the new password, old password refused in the UI, abandoning a reset and logging in normally, Google and GitHub buttons still reach accounts.google.com and github.com, provider-denied and invalid-code returns still show a readable message.
- **Full suites after the fix:** typecheck clean; lint 52 errors / 68 warnings (unchanged); unit **324 of 324**; components **376 of 376** (25 suites); database **978 checks, 0 failed**; Edge **33 of 33** (needs Deno on the PATH); backup/restore **66 of 66**; acceptance (mock) **49 of 49**.
- **Clean-up:** both disposable accounts (reset test and sign-up test) were deleted through the UI; Preview is back to 19 users, 19 profiles, 10 projects.

### Limits (honest)
- Verified in Brave only; not Safari/Firefox/phone. The phone-app deep-link path runs the same screen code but was not run on a phone.
- Production still has the bug. After you approve a Production deploy I would repeat the real-email test there with an address you control (Production is otherwise read-only for me).
- A link opened in a different browser than the one that asked for the reset works the same (the link is self-contained).

### Real Preview results
| ID | What was checked | Result |
|---|---|---|
| RS-1 | reset email arrives from the Assembly domain and its one-time link returns to the Preview reset page | PASS |
| RS-2 | after clicking the emailed link the "Choose a new password" form appears and STAYS for 15 s (no redirect to Home) | PASS |
| RS-3 | the one-time tokens are removed from the address bar | PASS |
| RS-4 | reloading the page while choosing keeps the form (link already gone from the address) | PASS |
| RS-5 | a too-short password is refused with a message and the form stays | PASS |
| RS-6 | saving the new password signs the person in and leaves the reset page | PASS |
| RS-7 | the "mid-reset" marker is cleared after saving | PASS |
| RS-8 | the NEW password works at the server | PASS |
| RS-9 | the OLD password no longer works at the server | PASS |
| RS-10 | the SAME link used a second time shows "Link problem / expired", offers a way back, and signs nobody in | PASS |
| RS-11 | "Back to log in" from the problem page opens log in | PASS |
| RS-12 | a link with invalid tokens: plain "Link problem" message, no form, nobody signed in, marker cleared | PASS |
| RS-13 | a link carrying an expired-link error from the server: plain "Link problem" message, no form, nobody signed in, marker cleared | PASS |
| RS-14 | opening /reset-password with no link says to use the email link | PASS |
| RS-15 | UI log in with the OLD password is refused ("Wrong email or password") | PASS |
| RS-16 | UI log in with the NEW password works (ordinary sign-in unaffected) | PASS |
| RS-17 | abandoning a reset and logging in normally returns to a normal signed-in app (marker cleared) | PASS |
| RS-18 | a second full reset (new email, new link) also completes; newest password works and the previous one stops | PASS |
| RS-R1 | sign-up with confirmation email still works on the fixed build (notice shown, email from Assembly domain, link signs in and lands on onboarding) | PASS |
| RS-R3 | Continue with Google button still starts the provider flow on the fixed build | PASS |
| RS-R4 | Continue with GitHub button still starts the provider flow on the fixed build | PASS |
| RS-CLEAN | disposable accounts R and S deleted through the UI; Preview back to 19 users / 19 profiles / 10 projects | PASS |

## 11. Production smoke test: sign-up, onboarding, deletion (23 December 2026, after the Production deploy)

Run against the live Production site with one disposable account (disposable inbox, not any personal account), approved for this test. Starting state read first: 1 user, 1 profile, 0 projects, 1 storage object. Production code, settings, migrations and other users were not touched; no email other than the one confirmation email to the disposable inbox was sent.

| ID | Check | Result |
|---|---|---|
| PS-1 | Sign-up on the live page shows the "check your inbox" notice | PASS |
| PS-2 | Confirmation email arrives from noreply@assemblyapp.dev | PASS |
| PS-3 | The link opens the live site, confirms the account and signs in to onboarding | PASS (host inferred from the app loading, not recorded) |
| PS-4 | Production auth: account created, email confirmed, 1 identity | PASS |
| PS-5 | Onboarding finished through the UI; completion recorded | PASS |
| PS-6 | Saved profile matches what was typed | PASS |
| PS-7 | Profile page shows the new name and headline | PASS |
| PS-8 | Fresh browser logs in with the password | PASS |
| PS-9 | Wrong password refused with a plain message | PASS |
| PS-10 | Delete account through the UI (two dialogs) ends signed out | PASS |
| PS-11 | After deletion: 0 auth user/identity/session, 0 public rows, 0 storage objects | PASS |
| PS-12 | Production back to exact starting counts; user-id fingerprint unchanged (owner account untouched) | PASS |
| PS-13 | Deleted account can no longer log in (HTTP 400) | PASS |
| PS-3b | FINDING (Low): one console error on every signed-in page, from the GitHub capability probe to the undeployed `github-verify` function (CORS). No HTTP errors; no visible effect | noted |

Not tested here: password reset on Production (needs separate approval), Google/GitHub completion, creating projects or applying on Production.

## 12. Production password-reset test (23 December 2026, after the Production deploy)

One disposable account and throwaway inbox (no personal account), approved for this test. No code, deployment, migration, SQL 052, settings or existing data was touched. Emails sent: the sign-up confirmation and one reset email, both to the throwaway inbox.

| ID | Check | Result |
|---|---|---|
| PR-1 | Reset email from noreply@assemblyapp.dev; link type=recovery, returns to https://www.assemblyapp.dev/reset-password | PASS |
| PR-2 | After the emailed link, "Choose a new password" appears and **stays 15 s** (38 of 38 samples, 0 console errors) | PASS |
| PR-3 | One-time tokens removed from the address bar | PASS |
| PR-4 | Reloading mid-reset keeps the form | PASS |
| PR-5 | Too-short password refused, form stays | PASS |
| PR-6 | Saving signs in and goes to Home | PASS |
| PR-7 | "Mid-reset" marker cleared after saving | PASS |
| PR-8 | New password works at the server (HTTP 200) | PASS |
| PR-9 | Old password refused (HTTP 400) | PASS |
| PR-10 | Same link used again: "Link problem / expired", nobody signed in | PASS |
| PR-11 | "Back to log in" opens log in | PASS |
| PR-12 | Invalid tokens: plain message, no form, nobody signed in | PASS |
| PR-13 | Server expired-link error: plain message, nobody signed in | PASS |
| PR-14 | /reset-password with no link: told to use the email link | PASS |
| PR-15 | UI log in with the old password refused | PASS |
| PR-16 | UI log in with the new password works | PASS |
| PR-17 | Account deleted through the app (two dialogs) | PASS |
| PR-18 | 0 auth user, 0 public rows, 0 stored files left | PASS |
| PR-19 | Production back to 1 user, 1 profile, 0 projects, 1 stored file; user-id fingerprint unchanged | PASS |

Not run on Production, to limit emails: abandoning a reset and logging in normally, and a second full reset (both PASS on Preview). Unexpected behaviour: none in the flow. The harness's first PR-1 check used a wrong pattern and reported FAIL; it was re-checked against the stored email and passed. Result: the launch-blocking password-reset defect is fixed on Production.

## 13. Final pre-launch readiness review (23 December 2026, end of day)

### Verdict
**Ready for the first supervised group of 5 to 10 testers.** No technical launch blocker remains. It is **not ready for public promotion** until the owner decisions below are made.

Evidence behind the verdict: live Production deployment verified (6 of 6 checks); Production sign-up, confirmation, onboarding, login and deletion **13 of 13**; Production password reset **19 of 19** (the 13 core steps plus the expired, reused and invalid link cases); real Preview two-account journey and 31 authorization checks; regression suites all green (unit 324/324, components 376/376, database 978/0, Edge 33/33, backup 66/66, acceptance 49/49). Production was restored to exactly 1 user, 1 profile, 0 projects, 1 stored file after each test. Per-requirement classification: `docs/PRD_V4_VERIFICATION_REPORT.md` section 13 (127 requirements: 68 built and tested, 38 built but not fully tested, 4 partially implemented, 16 not implemented, 1 phone-only).

### Blockers versus optional
| Item | Class | Why |
|---|---|---|
| Password reset on Production | Was a blocker, **resolved** | Fixed, deployed, verified with a real email |
| Support address forwarding | **Resolved** (owner configured and tested; not independently verified by me) | The live Privacy and Terms pages show support@assemblyapp.dev |
| Operator name unset | Not a blocker for invited testers; **blocker for public promotion** | The pages say "run by the people who publish this website". I will not invent a name |
| Legal review | Not a blocker for invited testers; **required before public promotion** | Draft only; age 13 and privacy-law questions are for a qualified reviewer. No review is claimed |
| Google / GitHub completion on Production | Optional for supervised testers (email sign-up works); do before promoting those buttons | Providers redirect correctly; completion needs your real accounts |
| SQL 052 | Optional hardening; see below | RLS already blocks everything |
| GitHub console error | Optional; see below | No user effect |
| Signed-in accessibility (axe) | Post-launch improvement; matters before public promotion | 24 of 32 combinations had violations on Preview data |
| Monitoring and uptime alerts, restore drill, backup retention | Before public promotion | Not set up |
| Phone, Safari, Firefox, screen reader | Manual checks, recommended during the supervised phase | Only headless Brave was available |
| Minor bugs (duplicate comment on synthetic rapid clicks, stage label, raw OAuth error wording, assignee can reopen Done) | Post-launch | Low |
| PRD items not built (invitations, public profiles, archive, case studies, copilot) | Post-launch, per the PRD | Not launch requirements |

### The GitHub console error
Every signed-in Production page logs one console error: the app probes the `github-verify` function to decide whether to show GitHub buttons, that function is not deployed on Production, and the browser reports the blocked probe. There are no HTTP errors and no visible effect; the buttons are correctly hidden. **It does not need fixing before supervised testing.** Later fix options (a code change or deploying the function, each its own approval): skip the probe while the GitHub provider is off, or deploy the functions once GitHub verification is wanted.

### SQL 052 (not applied)
Removes rights that no policy or app code uses (signed-out access to tables; truncate, references and trigger for signed-in users). Evidence: 11 dedicated checks plus the whole database suite run with it pre-applied (only two artifacts of the experiment failed). Row-level security already refuses all of it today, and no data was exposed in any test, so it is hardening, not a fix. **Recommendation: apply to Preview first, run the signed-out probe and one signed-in pass, then Production, before public promotion; it does not need to hold up supervised testing.** Rollback is one line. It was not applied.

### Manual checks that remain (only you can do)
Google and GitHub sign-in completion on Production; real phone; Safari; Firefox; screen reader; time-based behaviour over days (48 h application expiry, Sunday check-in prompt, sprint-end reminder). Steps are in the final message and in section 7 of the verification report.

### Legal and operator decisions before public promotion
1. The exact public name of who runs Assembly (a person or an organisation), then I set `OPERATOR_NAME` and redeploy.
2. A qualified reviewer's opinion on: age of 13, which privacy laws apply, retention periods, data processing terms with Supabase, Vercel and Resend, Terms liability and governing law.
3. A backup retention period you will actually follow (the text currently states none).
4. Whether reports you send should be deleted when you delete your account (currently they are).
5. Comfort that profile photos and project covers have public addresses.
6. The folders in `backups/` on your computer are unencrypted while the text says encrypted copies exist: encrypt or delete them, or change the sentence.

## 14. Preview-only verification of the remaining testable features (23 December 2026)

Run on Preview with four disposable accounts (founder, two applicants who became teammates, one outsider applicant), real sign-up emails, real browser (Brave) plus real-token API calls for boundaries and concurrency; database state checked after each step. No code, deployment, migration, SQL 052 or configuration changed; Production and your account untouched. All four accounts were deleted through the app, which also exercised founder-deletion hand-over.

**Result: 76 checks recorded: 71 PASS, 1 FAIL (a real defect), 2 FINDINGS (low), 1 NOTE (low), 1 NOT TESTED.** Preview was restored to its exact baseline (19 users, 19 profiles, 10 projects, 17 members, 8 applications, 0 messages, 1 stored file; identical user and project id fingerprints).

### Bugs and findings, ranked
| # | Severity | Finding | Reproduce | Impact |
|---|---|---|---|---|
| **N8** | **Medium** | **A seat can be over-filled.** Accepting is not refused when the role already has someone. PRD 8.13 says "refuse an acceptance when the role is full; handle simultaneous acceptances safely" (PR4-1) | Two people apply to the same open role; the founder accepts both: one after the other, or at the same instant (tested with two parallel requests): both succeed, both join, the role stays "filled" | Founder-only action; no data exposure; a team can end up bigger than planned. Applying to an already filled role IS correctly refused ("That role isn’t open on this project") |
| N9 | Low | The server search function (`search_projects`) still returns a project whose owner you blocked; the app hides it afterwards (SE4-1, SE4-3) | Block an owner, call the function | Project data is visible to all signed-in users anyway; no private data |
| N10 | Low | Home says "10 open seats" while Discover's tab says 11 once you have a pending application to one seat (HM-2) | Apply to a seat, compare Home and Discover | Cosmetic count mismatch |
| N11 | Low (note) | The public profile does not show languages, time zone or degree (PF-3) | Save them, open the public profile | Not a PRD violation; stored and used for matching |
| N12 | Low | Choosing a non-image file as a cover shows a technical message: "Failed to load the image. Make sure the source URI is accessible and has not been revoked or released." (CV-1) | Add image, choose a text file | Nothing is saved (correct); wording is unfriendly |
| N13 | Info | On-device search tolerates one wrong letter but not a swap of two letters ("Atlsa") (SE3-2) | Search a transposed word | Documented limit |
| N14 | Info | No screen in the app uploads to the private `project-files` bucket; its rules work (PFI-1/2) | n/a | Feature is storage-only today |

### Tests that could not be completed
- **Founder-inactive state change (ED1-1): NOT TESTED.** The daily sweep job exists and succeeded the last 4 nights, but a project turns Dormant only after 45 quiet days and no Preview project is that old; Preview rows cannot be aged by this task. Covered by unit and database tests only.
- Real delivery of time-based reminders (Sunday prompt, sprint end) and the 48-hour application expiry in real time: not observable in one day.
- Google/GitHub completion, phone, Safari, Firefox: unchanged.

### Tests added to the "built and tested" column
Filters and saved/recently viewed (DI4, DI5), search fallback (SE3), Home seats and suggested teammates (DI6), mentions (SW7), board views and task drawer (SW6), second sprint, review and retrospectives with the outsider boundary (SW2, CK5, SEC-5), founder review page and applicant messaging (AP7, AP8), profile fields and past projects (ON3), cover upload and failures (TS9), My progress (P1a), duplicate-email sign-up (AU5). Revised totals: **81 built and tested, 23 built but not fully tested, 6 partially implemented, 16 not implemented, 1 phone-only** (of 127).

### Every check
| ID | What was checked | Result |
|---|---|---|
| SEC-5 | outsider cannot read sprint_retros or retro_actions of a team they are not on (3 retro rows and 1 action exist) | PASS |
| PR4-1 | two simultaneous accept requests for the last open seat of one role: exactly one succeeds, one member is added, the role is filled, the other is refused | **FAIL** |
| TD-1 | task drawer: founder assigns a task to a teammate; assignment stored | PASS |
| BV-1 | board "By teammate" view shows the assigned task in that teammate's row; "By status" and "List" show all 6 tasks with their status | PASS |
| MN-1 | a task comment with @mentions is stored once | PASS |
| MN-2 | the mentioned teammate gets exactly one "mention" notification, even though mentioned twice in one message | PASS |
| MN-3 | the founder mentioned in the comment is notified (as a mention, or as the task comment owner) | PASS |
| MN-4 | the author mentioning themselves gets no mention notification | PASS |
| MN-5 | a person who is NOT on the team and is mentioned gets no notification (nothing leaks to outsiders) | PASS |
| RT-1 | three teammates each save a five-answer retrospective for sprint 1 through the UI; one row each; each sees all three | PASS |
| RT-2 | founder adds an action item for the next sprint (sprint 2), assigned to a teammate, through the UI | PASS |
| SEC-5b | outsider cannot write a retrospective or an action into that team | PASS |
| RT-3 | a teammate cannot write a reflection in another teammate's name | PASS |
| RT-4 | a teammate the action is NOT for cannot tick it done | PASS |
| RT-5 | the teammate the action is for can tick it done | PASS |
| SP2-1 | starting the next sprint with an empty review is refused (sprint number unchanged) | PASS |
| SP2-2 | founder reviews sprint 1 and starts sprint 2 through the UI: sprint number 2, review stored with the chosen length (29 after one Decrease) and focus, all 6 unfinished tasks kept, teammates notified (test assertion first expected 2 notifications; 4 is right: 2 for sprint 1 + 2 for sprint 2) | PASS |
| SP2-3 | the retrospective panel now covers sprint 2 and still holds sprint 1 reflections and the carried action item | PASS |
| SP2-4 | a non-founder teammate cannot start the next sprint | PASS |
| FR-1 | founder review page: moving the applicant to "Reviewing" is saved | PASS |
| FR-2 | founder's private note is saved (application_notes) through the review page | PASS |
| FR-3 | the private note is invisible to the applicant and to teammates, visible to the founder (real tokens) | PASS |
| FR-4 | another applicant/teammate (not founder, not the applicant) cannot read this application | PASS |
| DM-1 | founder messages a PENDING applicant from the review page; the applicant receives it in real time | PASS |
| DM-2 | the applicant can reply to the founder | PASS |
| DM-3 | each direct message is stored exactly once | PASS |
| DM-4 | a teammate who is a party to neither conversation cannot read the founder/applicant messages | PASS |
| DM-5 | nobody can send a message in someone else's name | PASS |
| DM-6 | an applicant cannot cold-message a teammate they have no relationship with (only the founder they applied to) | PASS |
| DI4-1 | Discover "All projects" lists every open project (11) including the one you are already on, matching the tab badge | PASS |
| DI4-2 | filter "Beginner" returns exactly the projects open to beginners per the database (Beginner or Any), and the sheet's "Show N" matches the list | PASS |
| DI4-3 | combining two filters (Beginner + Design role) narrows the list and the "Show N" count equals the list | PASS |
| DI4-4 | clearing filters restores all 11 projects | PASS |
| DI4-5 | a filter combination with no result shows a clear empty message and a one-click way to clear | PASS |
| SE-1 | search "Atlas" finds the new project and only it | PASS |
| SE-2 | search with no match shows no projects and a message | PASS |
| SE3-1 | when the server search fails (request blocked), searching still works from the on-device index: "Atlas" finds the project, no crash | PASS |
| SE3-2 | the on-device search tolerates one typo: "Atlaz" (one wrong letter) finds Atlas (the first attempt "Atlsa", a swap of two letters, is two edits and is not found: documented limit) | PASS |
| SE4-1 | FINDING (Low): the server search function (search_projects) still returns a project whose owner the caller has blocked; the app hides it afterwards (SE4-3 passes). Project data is visible to every signed-in user anyway, so nothing private leaks | FINDING |
| SE4-2 | unblocking restores the project in search | PASS |
| SE4-3 | in the app, a project whose owner you blocked is hidden from Discover and from search results | PASS |
| SV-1 | saving a project from its page stores one saved row for that user and the button flips to "Remove from saved" | PASS |
| SV-2 | the saved state survives a page reload | PASS |
| SV-3 | the Saved page lists the saved project | PASS |
| SV-4 | removing a saved project deletes the row | PASS |
| SV-5 | a fast double click on Save never creates a duplicate row (0 or 1 row, never 2, no error) | PASS |
| SV-6 | a saved project that is later deleted by its owner disappears cleanly: the saved row is removed and the Saved page loads without a broken card or crash | PASS |
| RV-1 | "Recently viewed" keeps newest first without duplicates (viewed Quill, Tidepool, Quill, Hearth -> Hearth, Quill, Tidepool), stored per user on this device | PASS |
| RV-2 | the Recently viewed page shows those three projects in that order | PASS |
| RV-3 | another person on another browser does not see this person's recently viewed list | PASS |
| HM-1 | Home "Seats for you" matches Discover: for founder and teammate the headline count, "See all N" and the top card (name and match %) equal Discover's Seats tab (G: 10/10/10, Lumen Notes 44; F: 10/10/10, Patchwork 53) | PASS |
| HM-2 | FINDING (Low): for an applicant with a pending application to one seat, Home says 10 open seats and Discover's tab says 11 (Discover still lists the seat they already applied to) | FINDING |
| HM-3 | founder's project page shows "Team composition" (skills the team has) and "Suggested teammates": exactly the 3 Figma-skilled profiles not on the team (database: Diego Alvarez, Jordan Lee, Soham Aggarwal), each with a plain reason (knows Figma, hours cover the seat, shared working day); the applicant without Figma is not suggested | PASS |
| TD-2 | task drawer: assignee sends for review, founder marks Done; status and completion time stored | PASS |
| MP-1 | My progress page numbers equal the database for the teammate: current projects, open tasks, tasks done this week | PASS |
| MP-2 | a finished task appears under Recent accomplishments, and a due-dated task appears under Upcoming deadlines (Jan 10) | PASS |
| MP-3 | My progress lists applications with their status (Accepted) and projects worked on, with skills used | PASS |
| PF-1 | profile "Location & languages / Education": time zone, an added language and degree are saved through the UI (before -> after in the database) | PASS |
| PF-2 | after reload the edit form shows the saved values (Pacific time zone, Spanish selected, degree) | PASS |
| PF-3 | NOTE (Low): the public profile page does not display languages, time zone or degree (they are stored and used for matching and team overlap, but are not shown to other people). Not a PRD violation; documented so testers are not surprised | FINDING |
| PF-4 | another signed-in person cannot change this profile | PASS |
| PP-1 | adding a past project through the UI saves one row with name, role, year, summary and tech | PASS |
| PP-2 | the past project shows on the public profile | PASS |
| PP-3 | other signed-in people can read a past project (public portfolio) but cannot add one to someone else's profile | PASS |
| CV-1 | choosing a file that is not an image is refused without crashing: no cover is saved and the page stays usable | PASS |
| CV-2 | uploading a valid image as the project cover through the real file chooser: stored in the founder's own folder of the public bucket, the project row points to it, and the public URL serves an image | PASS |
| CV-3 | cover upload failure cases are refused by the server: wrong file type (text/plain), over the 5 MB limit (6.5 MB), and writing into someone else's folder | PASS |
| CV-4 | another person cannot list the founder's cover folder | PASS |
| PFI-1 | private project files: a team member can upload; another member can read it; an outsider can neither upload nor read it; the public web address does not serve it | PASS |
| PFI-2 | an outsider cannot delete a team file (still readable afterwards); the uploader can delete it | PASS |
| DUP-1 | signing up again with an email that already has an account creates no second account and does not sign anyone in | PASS |
| DUP-2 | the duplicate sign-up message does not reveal whether the email has an account (same "check your inbox" notice as a new sign-up) OR gives a plain "already exists, sign in" message; recorded as observed | PASS |
| AP-FILL-1 | applying to a role that is already filled, or applying to your own team, is refused with a plain message and stores nothing ("That role isn’t open on this project" / "You’re already on this team") | PASS |
| ED1-1 | founder-inactive: the daily health sweep job (engineered-health-sweep, 04:00 UTC) exists and succeeded the last 4 nights; a fresh project shows Active/On track. The actual change to Dormant after 45 quiet days could NOT be observed (no stale project exists and Preview data cannot be aged by this test) | NOT TESTED |
| DEL-HAND-1 | deleting the founder while two teammates remain hands the project to a remaining teammate (not deleted, new owner is a remaining member, 2 members left, applications and tasks kept) | PASS |
| CLEAN-3 | all four disposable accounts deleted through the app; Preview is back to the exact baseline (19 users, 19 profiles, 10 projects, 17 members, 8 applications, 0 messages, 1 stored file, same user and project id fingerprints) | PASS |

## 15. Role over-acceptance fix (N8): prepared and tested locally, NOT yet applied anywhere (23 December 2026)

**Status:** the fix exists as `supabase/proposed/053_role_capacity.sql` (the repo's convention for SQL you apply by hand; 050 and 051 live there too). It has **not** been applied to Preview or Production, nothing was deployed, SQL 052 was not touched, and no app code changed. Applying it to Preview needs you (my tools cannot run SQL on a hosted project).

**Diagnosis (confirmed on both live databases, read-only):** `decide_application` is byte-identical on Preview and Production (same definition fingerprint) and is the version from migration 025. It sets the role's `filled` flag without ever reading it, and takes no lock. So a second acceptance for the same seat, one after the other or at the same instant, went through.

**The fix:** (1) `decide_application` now locks the application row, then the role row, and refuses an acceptance when the role is already filled or already has an accepted applicant: "This role is already filled. Decline this application, or re-open the role first." A simultaneous second request waits for the first to commit, then sees the seat taken. Locks are always taken in the same order, so no deadlock. Accepting into an open seat, declining, the owner check, the 48-hour rule, the welcome message and notifications are unchanged. (2) A unique index `applications_one_accepted_per_role` makes two accepted applicants for one role impossible for any code path. Other pending applicants for a filled role are left pending (the founder can decline them; they expire after 48 hours). No table or column was added and the app needs no change (it already shows the database's message in its "Couldn't accept" alert). Rollback is two lines (in the file's header comment).

**Tests (all local, none against Preview or Production):**
| Suite | Result |
|---|---|
| New `supabase/tests/role_capacity_proposed.test.mjs` (in-process database): final seat accepted; second acceptance refused with the plain message and changes nothing; refused again on retry; decline still works; two sequential attempts on a fresh role; other roles unaffected; accepting the same application twice; non-owner and signed-out refused; seat re-opens after a member leaves and can be filled again; direct write blocked by the unique index; legacy row whose flag was never set still protected without a raw "duplicate key" | **16 of 16 pass. Run against the OLD function (control): 9 of 16 fail**, so the tests detect the bug |
| New `tests/database/concurrent_accept.test.mjs` (real PostgreSQL 16, several real simultaneous connections): second request is held while the first is open, then refused; 12 rounds of two simultaneous acceptances; 6 rounds of four at once; same application twice at once; different roles at once; accept versus decline at once; control on the pre-fix database | **10 of 10 pass.** Every round: exactly one winner, one plain refusal, one member. **Control (before the fix): the same race over-filled the seat** (K8) and two sequential acceptances both succeeded (K9) |
| Whole database suite with 053 pre-applied before every suite | every suite passes except `diagnose.test` D12 (the generated-schema file is "stale" because the extra SQL is applied on top; the same expected artifact as with 052, resolved by regenerating it when 053 is promoted to a numbered migration) |
| Regular run (without 053 pre-applied) | typecheck clean; unit 323 of 324 (the known load-sensitive speed test; 6 of 6 alone); components 376 of 376; database **33 suites, 994 checks, 0 failed**; Edge 33 of 33; backup 66 of 66; acceptance 49 of 49; concurrency 10 of 10 |

**One honest note from the real-concurrency test:** two acceptances for different roles of the same project both succeed, but the second waits briefly for the first to commit, because both stamp the project's "last activity" time. That is unchanged from before this fix and harmless (milliseconds).

**Still to do (needs you):** apply 053 to Preview in the SQL Editor; then I re-run the real two-account journey on Preview with disposable accounts (sequential and simultaneous accepts), confirm the function changed (read-only), and clean up. Production only after a separate approval. Until then N8 stays open.

## 16. Role over-acceptance fix (N8): applied to Preview and verified on the hosted Preview database (23 December 2026)

**Status: FIXED AND VERIFIED ON PREVIEW. NOT applied to Production** (no Production change was made; a separate approval is required).

**Installed correctly (read-only):** the live `decide_application` on Preview contains both row locks and the new plain message, is still `SECURITY DEFINER` with `search_path=public`, executable by signed-in users and not by signed-out ones, and its body is **identical to the file** `supabase/proposed/053_role_capacity.sql` (whitespace ignored). The index exists and is valid: `CREATE UNIQUE INDEX applications_one_accepted_per_role ON public.applications USING btree (role_id) WHERE (status = 'accepted')`.

**Real hosted tests: 15 checks, 15 PASS, 0 FAIL**, with six disposable accounts created through the real sign-up flow and real tokens against the hosted Preview database; the founder-screen refusal was exercised in the real browser:
| ID | What was checked | Result |
|---|---|---|
| SEAT-0 | setup on Preview: one project, three single-seat roles, five pending applications (two Frontend, one Backend, two Designer) | PASS |
| SEAT-1 | first acceptance for the Frontend seat succeeds: applicant becomes a member, role is filled, application is accepted, team welcome message posted, applicant notified | PASS |
| SEAT-2 | second acceptance for the same (now full) Frontend seat, in the real founder screen, is refused with a plain message and changes nothing | PASS |
| SEAT-3 | the same second acceptance attempted again straight against the database is refused the same way (two sequential attempts) | PASS |
| SEAT-4 | two acceptances sent at the same instant for the one Designer seat: exactly one winner, one plain refusal, one accepted application, one Designer member | PASS |
| SEAT-5 | a different role (Backend) is unaffected by the two full seats: it is accepted normally; sending that same acceptance twice at once gives one success and one "no longer pending" | PASS |
| SEAT-6 | removing the Frontend member re-opens the seat (role not filled, their old application closed as expired, they are no longer a member) | PASS |
| SEAT-7 | the re-opened Frontend seat can be accepted again: the waiting applicant joins and the role is filled again | PASS |
| SEAT-8 | nobody except the founder can accept or decline: an applicant, a team member, another applicant and a signed-out visitor are all refused, and the application is unchanged | PASS |
| SEAT-9 | the table cannot be used as a back door: neither the applicant nor even the founder can set an application to "accepted" by writing the table directly | PASS |
| SEAT-10 | application privacy is unchanged: an applicant sees only their own application; the founder sees all five | PASS |
| SEAT-11 | final database state: every role is filled with exactly one accepted application and exactly one member; nothing is over-filled | PASS |
| SEAT-12 | a signed-out visitor still reads no applications | PASS |
| SEAT-13 | six more rounds on Preview, THREE acceptances for one seat sent at the same instant each time: every round exactly one winner, two plain refusals, one accepted application, one member | PASS |
| SEAT-CLEAN | all six disposable accounts deleted through the app; Preview is back to its exact starting state: 19 users, 19 profiles, 10 projects, 17 members, 8 applications, 0 messages, 1 stored file, and identical fingerprints of user ids, project ids, application ids+status and role ids+filled flags | PASS |

**Evidence highlights:** the founder screen now shows "Couldn’t accept: This role is already filled. Decline this application, or re-open the role first."; two acceptances sent at the same instant gave HTTP 204 and 400 (one winner); six more rounds of three simultaneous acceptances each had exactly one winner, two plain refusals and one member; nobody except the founder can decide, and the table cannot be written directly to accept someone; application privacy is unchanged.

**Preview restored:** all six accounts deleted through the app; 19 users, 19 profiles, 10 projects, 17 members, 8 applications, 0 messages, 1 stored file, and identical fingerprints of user ids, project ids, application ids with status, and role ids with filled flags.

**N8 is closed on Preview.** Remaining for Production: approve applying `053_role_capacity.sql` there (Production has no accepted applications today, so the index creates cleanly), then a Production check with a disposable account. Until then Production still has the over-acceptance defect.

## 17. Role capacity fix on Production (23 December 2026)

**Status: APPLIED TO PRODUCTION BY THE OWNER (SQL Editor) AND VERIFIED. N8 is closed on Production.**

**Read-only verification:** Production's `decide_application` body is identical to `supabase/proposed/053_role_capacity.sql`, has both row locks, is `SECURITY DEFINER` with `search_path=public`, executable by signed-in users and not by signed-out ones, and has exactly the same definition fingerprint as the verified Preview function. The index `applications_one_accepted_per_role` exists, is valid and unique, with the intended definition. Before the change there were no accepted applications, so the index created cleanly.

**Real Production test with three disposable accounts (real sign-up emails from the Assembly domain), 8 checks, all PASS:** one project with one seat and two pending applicants; two acceptances sent at the same instant gave exactly one winner (HTTP 204) and one plain refusal (HTTP 400, "This role is already filled. Decline this application, or re-open the role first."), with one accepted application, one new member and the role filled; a further attempt refused again and the other applicant stayed pending; in the real founder screen the refusal appears as "Couldn’t accept"; a team member and a signed-out visitor cannot decide; removing the member re-opened the seat and the waiting applicant was accepted, ending with one accepted application and one member; the disposable project was removed.

**Production restored:** all three accounts deleted through the app; 1 user, 1 profile, 0 projects, 0 members, 0 applications, 1 stored file, same user-id fingerprint as before the test. No code, deployment or other migration changed; SQL 052 untouched.

**Note found while testing:** Production's `projects` table has no `kind` column (hardware migrations 022/023 were never applied there). This is known and intentional; it only matters to test scripts, not to the app.

## 18. Group A verification: the 11 "built but not fully tested" features (23 December 2026, night)

Preview only, four disposable accounts through the real sign-up flow, a real browser (Brave), real tokens for the API and database checks, and read-only database queries for evidence. No application code, deployment, migration, SQL 052, configuration or Production data changed. The only code-side addition is the approved test-only file `tests/unit/team_composition_weights.test.ts`.

**50 checks recorded: 48 PASS, 1 FINDING (Low), 1 BLOCKED.** A few first attempts used a wrong expectation of mine and were corrected openly: ON2-3 (I pressed "Save hours", which belongs to the notification quiet hours; the control is saved by "Save changes"), ON2-5 (I read the big number before its short animation finished), SH3-2 (I expected membership alone to count as "shipped"; the product, correctly, counts only work with evidence) and PR2 (replies are team-only by design).

### Result per requirement
| Requirement | Result | Evidence in one line |
|---|---|---|
| AU9 sessions and expiry | **PASS** | session stored and shared by tabs; an expired token refreshed itself (1 refresh call, new token); an invalid refresh token ended cleanly signed out with no crash; logout in one tab signed out the other; a server-side "sign out everywhere" made the old refresh token refuse |
| ON2 hours control never NaN | **PASS** | Settings control stops at 1 and 40, presets exact, saved value equals shown; onboarding slider stops at 1 and 30 by keyboard, big number and side panel always equal the slider, 12 chosen = 12 saved |
| PR2 project page | **PASS** | every PRD section present with the saved data (pitch, in/out of scope, plan, roles with Apply and "how you would fit", team, health, milestones, collaboration, similar projects); updates visible, replies team-only (member sees 1, outsider 0); owner-only tools only for the founder. Low note: the one-line tagline is not shown on this page |
| AP9 application drafts | **PASS** | restored word for word after leaving and returning, both steps; belongs to the person and device (another account sees empty); sending stores one application. Low note: reopening the apply page for a role you already applied to shows a fresh form |
| SH3 profile, Demo Day, share | **PARTIAL** | Demo Day lists the really shipped project with its note; profile numbers follow "only work with evidence counts" (founder Shipped 1, teammate 0 and listed under Other contributions); shared profile links need sign-in. **FINDING (Low):** Share portfolio does nothing on desktop browsers without a share sheet, and its text includes a phone-app `assembly://` line. **BLOCKED:** GitHub stats need a real linked GitHub account |
| TS5 client error log | **PASS** | a real uncaught error and a real rejection stored with message, stack, page path without the query string (a SECRET123 in the address bar was not stored), browser, release and account; repeated error throttled (1 of 8); others cannot read the log, signed-out cannot write, no spoofing; 30-day clean-up job exists |
| WB4 shell, palette, overlays, toasts | **PASS** | palette opens with Ctrl+K, finds the project, Enter opens it, arrows reach "Search in Discover", Escape closes, "/" jumps to search; dialog keeps Tab inside and Escape closes without acting; exactly one toast, inside a polite live region, gone after about 3.4 s. Low note: Settings "Save changes" shows no confirmation message |
| WB5 empty, loading, error states | **PASS** | six empty screens on a new account all friendly; slow network (1.5 s and 3.5 s per request) fills in with no error; all requests failing ends in "Couldn’t load your data ... Try again" and recovers; offline banner appears and clears. Low notes: only the logo is shown while loading (no wording), and the error message takes roughly 10 to 20 seconds to appear |
| AN1 activation funnel | **PASS** | events written by real actions (4 onboarding events, first-project-view events); `launch_funnel.sql` run read-only equals independent hand counts at every step; moved by exactly the real actions (a teammate finishing a task: active collaborator 0 to 1; shipping: shipped contribution 0 to 1, projects shipped 0 to 1); events cannot be forged or read by others |
| DP3 backups and restore | **PASS** | the real Preview backup (15 users) and the real Production backup each restored into an empty scratch database (never over Preview or Production): exit 0, all 14 table counts equal the manifests, 98 foreign keys with 0 orphans. Still open: no retention period, storage files are not in these backups, scratch used stand-ins for Supabase's auth schema and pgvector |
| P1c team composition weights | **PASS** | new test file, 6 tests: ideal candidate = 100; each part removed on its own subtracts exactly 40 / 25 / 15 / 10 / 7; scores stay 0 to 100; suggestions best first and exclude team members and people who already applied |

### New findings (none fixed, per instructions)
| # | Severity | Finding |
|---|---|---|
| N15 | Low | Share portfolio: no action and no message on desktop browsers without a share sheet; the shared text includes an `assembly://` line (SH3-4) |
| N16 | Low | The error log keeps test rows after account deletion (the account link is cleared, the row stays) until the 30-day clean-up. 3 test rows remain on Preview (see below) |
| N17 | Low | With the server unreachable the screen shows only the logo for roughly 10 to 20 seconds before the friendly error appears; while loading there is no "loading" wording (WB5) |
| N18 | Low | Settings "Save changes" saves but shows no confirmation (WB4-5) |
| N19 | Low | The project page does not show the one-line tagline (PR2-1) |
| N20 | Low | Reopening the apply page for a role you have already applied to shows an empty form instead of "you have applied" (AP9-4) |

### Preview baseline
All four accounts deleted through the app. Users, profiles, projects, members, applications, messages, direct messages, notifications, activation events, discovery events, storage files and the fingerprints of user ids, project ids, application ids with status, and role ids with filled flags all equal the starting baseline. **One residue: the error-log test left 3 rows whose message starts with `QA-TEST` (the error log has 5 rows instead of the original 2).** I cannot delete them (my tools cannot write to a hosted database, and ordinary users cannot delete log rows); the daily job removes them after 30 days, or you can remove them now by pasting this into the Preview SQL Editor: `delete from public.client_errors where message like 'QA-TEST%';`

### Every check
| ID | What was checked | Result |
|---|---|---|
| DP3-1 | restore drill: the real Preview backup (21 Dec, 15 users) and the real Production backup (23 Dec) each restored into an EMPTY scratch PostgreSQL on this computer (never over Preview or Production): both restores exit 0, all 14 table counts equal the backup manifest, 98 foreign keys checked with 0 orphans, names and projects readable | PASS |
| P1c-1 | team composition weights: new test file tests/unit/team_composition_weights.test.ts (6 tests) asserts 40 skills the team lacks / 25 role fit / 15 hours / 10 working-day overlap / 10 interest (7 own + 3 behaviour): ideal candidate = 100, each part removed on its own subtracts exactly its share, nobody scores outside 0-100, suggestions best-first excluding team members and people who already applied, coverage ignores filled roles; plus the live suggested-teammates list matched the database (HM-3) | PASS |
| AU9-1 | after login the session is stored in this browser (access token, refresh token, expiry) and the person is on a signed-in page | PASS |
| AU9-2 | a new tab in the same browser is already signed in (the session is shared and survives a reload) | PASS |
| AU9-3 | an EXPIRED access token is refreshed automatically with the refresh token: still signed in, a new later expiry is stored, one refresh request was made | PASS |
| AU9-4 | an expired session whose refresh token is invalid ends signed out in a clean way: sign-in page shown, bad session removed from storage, no crash | PASS |
| AU9-5 | logging out in one tab signs the other tab out too (shared storage) and protected pages redirect to sign-in | PASS |
| AU9-6 | a session revoked on the server (sign out everywhere) can no longer be refreshed: the refresh token is refused | PASS |
| ON2-1 | Settings hours control: pressing Increase 45 times stops at a maximum, pressing Decrease 45 times stops at a minimum, and the number is always a real number (never NaN) | PASS |
| ON2-2 | preset buttons (4, 8, 12, 20, 30 hours) set exactly that number | PASS |
| ON2-3 | hours set with the control (20 + 1 step = 21) and saved with "Save changes": the stored number equals the number shown (my first attempt pressed "Save hours", which belongs to the notification quiet hours, not to this control) | PASS |
| ON2-4 | after a reload the control shows the saved hours, no NaN, no page errors | PASS |
| ON2-5 | onboarding hours slider (keyboard): Home/End/arrows move it, it stops at 1 and 30, and both the big number and the side panel always equal the slider value (after the number finishes its short animation), never NaN | PASS |
| ON2-6 | the hours chosen with the onboarding slider (12) are what is saved on the profile when onboarding finishes | PASS |
| PR2-1 | outsider view of a real project page shows every PRD section with the right data: title and category, pitch, scope (in V1 / out of scope exactly as saved), plan (sprint end date), roles needed with hours and an Apply button, team with names and countries, health (Active), milestones 0/3, collaboration details, how you would fit, similar projects. (The one-line tagline is not shown on this page; it appears on Discover cards: Low, noted) | PASS |
| PR2-2 | Updates: the public update (title and body) is listed for an outsider; replies are team-only: the member sees them after "Show replies", the outsider can neither see nor read them (database confirms: member reads 1 reply, outsider 0) | PASS |
| PR2-3 | Progress tab: timeline/progress numbers equal the database (0 of 3 milestones, 6 open tasks, 0 finished) | PASS |
| PR2-4 | the outsider is offered Apply (not workspace); a member sees their workspace link and no Apply for their own team; the founder sees owner tools (Team composition and Suggested teammates, Edit) | PASS |
| AP9-1 | a half-written application is kept on this device: after leaving the page and coming back, the "Why do you want to join?" answer is restored word for word | PASS |
| AP9-2 | the second step's draft answer is restored too | PASS |
| AP9-3 | a draft belongs to the person and the device: a different account opening the same apply page sees an empty form | PASS |
| AP9-4 | sending the application stores exactly one application and clears the draft: reopening the apply page no longer shows the old text | PASS |
| TS5-1 | a real uncaught error and a real unhandled promise rejection in the signed-in browser are each stored once in the error log with the message, a trimmed stack, the page path, the browser, the release and the account | PASS |
| TS5-2 | privacy: the stored page address has no query string (the SECRET123 in the address bar was not stored), and the rows contain no session token | PASS |
| TS5-3 | the same error thrown 8 times in a row is stored at most once or twice (throttled), not 8 times | PASS |
| TS5-4 | access: an ordinary signed-in person cannot read the error log (0 rows), a signed-out visitor cannot write to it, and nobody can write an error in someone else's name | PASS |
| TS5-5 | the 30-day clean-up job for the error log exists and is scheduled | PASS |
| AN1-1 | real events arrive from the website: each of the 4 accounts that finished onboarding wrote one "onboarding_completed" event, and every account that opened a project page wrote a "first_project_viewed" event, once each | PASS |
| AN1-2 | the funnel report (supabase/launch_funnel.sql, run read-only on Preview for the 4 disposable accounts) equals independent hand counts straight from the tables at every step: registered, onboarded, project interaction, applied or created | PASS |
| AN1-3 | the funnel is strict and moves by exactly the real actions: one teammate finishing a task moved "active collaborator" 0 to 1; shipping the project then moved "shipped contribution" 0 to 1 and "projects shipped" 0 to 1 (only the teammate who did work counts, not the founder who finished no task) | PASS |
| AN1-4 | the activity counts equal the hand counts: applications submitted and accepted, projects created and shipped, tasks completed | PASS |
| AN1-5 | events cannot be forged or read by others: a person reads only their own events (3 rows are all theirs), cannot record an event for someone else, and a signed-out visitor cannot record any | PASS |
| SH3-1 | Demo Day lists the project that really shipped (name and the founder's note), and not projects that have not shipped | PASS |
| SH3-2 | profile trust numbers follow the "only work with evidence counts" rule: the founder of the shipped project shows Shipped 1 and the project under Shipped work; the teammate with no acknowledged work shows Shipped 0 and the project under Other contributions labelled "Not enough recorded work yet" (the earlier expectation that membership alone counts was wrong) | PASS |
| SH3-3 | the profile says plainly what is verified and what is not: self-reported past work is labelled "not verified", and contributions are labelled as recorded from team activity | PASS |
| SH3-4 | FINDING (Low) Share portfolio: where the browser has a share sheet (phones, Safari, Edge) it sends the profile text plus a real https link to the profile; the text also contains an "assembly://u/..." line, which is a phone-app address and clutter on the web. On desktop browsers without a share sheet (Chrome, Brave, Firefox on desktop) the button does nothing and shows no message (no copy-link fallback) | FINDING |
| SH3-6 | a signed-out visitor opening a shared profile link is sent to sign-in and sees none of the profile (profiles are not public) | PASS |
| SH3-5 | the web link that Share portfolio provides (https://<site>/u/<id>) opens the same profile for a signed-in person | PASS |
| SH3-7 | GitHub stats on profiles: with no GitHub account connected a profile shows no GitHub panel and no error; the real GitHub numbers could not be tested | BLOCKED |
| WB4-1 | command palette: Ctrl+K opens it, typing finds the real project (marked "Your team"), Enter opens it (a member goes to the workspace) and closes the palette | PASS |
| WB4-2 | arrow keys move through palette results (the last row "Search in Discover" opens Discover), Escape closes the palette, and the "/" shortcut jumps to the project search on Discover | PASS |
| WB4-3 | dialogs: the confirm dialog opens, Tab stays inside it (6 of 6 Tab presses), Escape closes it without doing the action (the account still exists), and the page is usable afterwards | PASS |
| WB4-4 | toast: after sending feedback exactly one "Thank you" message appears (never two), it sits inside a live region (role/aria-live) so screen readers announce it, and it goes away on its own | PASS |
| WB4-5 | OBSERVATION (Low): "Save changes" in Settings saves correctly (stored value equals the typed one) but shows no confirmation message; the Save button simply becomes inactive | PASS |
| WB5-1 | empty states on a brand-new account: Inbox, Notifications, Applications, Saved, Recently viewed and My progress each show a plain friendly empty message (no blank page, no "undefined" or "NaN"), with no page errors | PASS |
| WB5-2 | loading under a slow network: with every data request delayed 1.5 s the page fills in and with 3.5 s it still fills in; no error, no NaN; the screen shows only the logo until the first content (no "loading" wording) | PASS |
| WB5-3 | error state: when every data request fails the person eventually sees "Couldn’t load your data. Can’t reach the server. Check your connection and try again" with a Try again button, never a raw error (note: the screen is blank, logo only, for roughly 10 to 20 seconds first) | PASS |
| WB5-4 | recovery: once the network works again, retrying (or reloading) brings the page back to normal | PASS |
| WB5-5 | offline: switching the network off shows a connection banner, and it disappears when the network returns | PASS |
| GA-CLEAN | all four disposable accounts deleted through the app; every count and fingerprint is back to the starting baseline EXCEPT the error log: the QA-TEST rows written by the error-log test stay (their account link is cleared on deletion) until the daily 30-day clean-up removes them | PASS |

## 19. SE4 (search and blocks): chosen behaviour, fix prepared, NOT applied (23 December 2026)

**Status: fix prepared and tested locally; waiting for approval to apply to Preview.** Nothing was applied to Preview or Production, nothing deployed, no app code changed.

**Chosen behaviour (owner's decision): one direction only.** Only the person who made a block stops seeing the blocked person's projects in search. The blocked person keeps seeing the blocker's projects, exactly like Discover today, so a block is never revealed through search. (An earlier draft hid projects in both directions; it was replaced because it could let a blocked person guess they were blocked.)

**The exact function and gap:** `public.search_projects(q, p_categories, p_remote, p_open_only, p_limit, p_offset)` from migration 043 filtered by words, category, remote and open seats and never looked at blocks. Its definition is identical on Preview and Production. The app hides blocked owners in the browser from the person's own block list; search ignored it.

**Proposed fix: `supabase/proposed/054_search_respects_blocks.sql`.** The same function with one added condition:
`and not exists (select 1 from public.user_blocks b where b.blocker_id = auth.uid() and b.blocked_id = p.owner_id)`
The function runs as the caller and a person can already read their own block rows (policy "blocks read own"), so it needs no extra rights and no other function; row-level security is not changed and projects stay readable exactly as before. Rollback: re-run the 043 definition.

**Tests (all local):** `supabase/tests/search_blocks_proposed.test.mjs`, **16 of 16 pass**: nobody blocked; the blocker no longer finds the blocked person's project; the blocked person still finds everything, including the blocker's project; the same the other way round; unrelated people unaffected with identical ranking; a third party's block changes nothing; unblocking restores everything; category, open-seat and paging filters and typo/prefix search still work; signed-out visitors cannot run it; strangers cannot learn others' blocks; RLS unchanged (project rows readable, the block list not readable by others, the blocker reads only their own blocks); name, arguments, return type, security setting, search path and permissions unchanged. **Two direct "nothing else changed" checks:** with no blocks, the new function returns exactly what the old one did (same projects, same ranking numbers, same order) in 32 comparisons (4 people x 8 searches); with a block it equals the old output minus exactly the blocker's blocked owner's projects. **Against the OLD function (control): 6 of 16 fail.**

**Full regression:** typecheck clean; unit 330 of 330; components 376 of 376; database **34 suites, 1,010 checks, 0 failed**; Edge 33 of 33; backup 66 of 66; acceptance 49 of 49; concurrency 10 of 10. With proposed 050 and 054 applied before every suite, every suite passes except three expected artifacts of that experiment (the generated-schema staleness check, a check that assumes the old public image listing which 050 deliberately removes, and a "database at migration 037" check that cannot hold when extra SQL is applied to a partial database).

**To apply (after approval):** paste `supabase/proposed/054_search_respects_blocks.sql` into the Preview SQL Editor; I verify read-only and re-run the block and search check with disposable accounts (blocker, blocked, bystander) and restore the baseline. Production only after a separate approval.


## 20. SE4 on Preview: applied by the owner and verified (23 December 2026)

**Status: APPLIED TO PREVIEW AND VERIFIED. NOT applied to Production** (separate approval needed). SE4 behaviour on Preview: one direction only.

**Installed correctly (read-only):** the live Preview `search_projects` body is identical to `supabase/proposed/054_search_respects_blocks.sql` (whitespace ignored), contains the block condition (caller's own blocks against the project owner), does not use `is_blocked_between`, is still security invoker with search path `public, extensions`, returns `TABLE(project_id uuid, rank real)`, and is executable by signed-in users and not by signed-out ones.

**Real hosted tests: 11 checks, 11 PASS**, with three disposable accounts (owner, blocker, bystander) created through the real sign-up flow, real tokens against the hosted function and the real Discover search in the browser:
| ID | What was checked | Result |
|---|---|---|
| SB-1 | before any block: the owner, the future blocker and a bystander each find both new projects with the live search function | PASS |
| SB-2 | SB blocks SA: SB (the blocker) no longer finds SA's project in search, and still finds their own | PASS |
| SB-3 | SA (the blocked person) is told nothing: they still find BOTH projects, including SB's, exactly as before | PASS |
| SB-4 | a bystander (SC) is unaffected by the block: same two projects and identical ranking numbers as before the block | PASS |
| SB-5 | in the real app (Discover search, typing "zephyr"): before the block the future blocker sees SA's project; after blocking it disappears for the blocker only; the blocked person (who sees SB's project; their own are listed under Build, not Discover) and the bystander (who sees both) are unaffected; unblocking brings it back | PASS |
| SB-6 | when each has blocked the other, each stops seeing the other's project but keeps their own, and the bystander still sees both | PASS |
| SB-7 | unblocking restores everything: all three people find both projects again, with the same ranking as the first search | PASS |
| SB-8 | filters, paging and typo/prefix search work unchanged on the live function (category match and mismatch, page 2 of 1-per-page, past the end, "zephr", "zeph", open-seat filter) | PASS |
| SB-9 | existing real projects are still found as before (the seeded projects "Kiln" and "Ledgerly" each returned by name) | PASS |
| SB-10 | permissions and RLS unchanged: signed-out cannot run the search; even with the block in place both people can still read each other's project rows directly; the blocked person and a bystander cannot read the blocker's block list; the blocker reads only their own | PASS |
| SB-CLEAN | all three disposable accounts deleted through the app; Preview is back to its exact starting state (counts and fingerprints of users, profiles, projects, members, applications, messages, direct messages, notifications, events, blocks, storage, error log, project ids, application ids with status, role ids with filled flags) | PASS |

**Notes:** the browser check alone would not prove the server change (the app already hid blocked owners on the client); the live function calls (SB-1 to SB-4, SB-6, SB-7) do. Own projects are listed under Build, not Discover, so the blocked person is expected not to see their own project in Discover search. Baseline restored exactly after deleting the three accounts (all counts and fingerprints, including the error log at 5 rows and 0 blocks).

**Production** still has the old search function (identical fingerprint to Preview before the change); applying it there needs your approval.

## 21. SE4 on Production: applied by the owner and verified (23 December 2026)

**Status: APPLIED TO PRODUCTION BY THE OWNER (SQL Editor) AND VERIFIED. SE4 is closed on Preview and Production.** No code, deployment, other migration or SQL 052 was involved.

**Read-only verification:** Production's `search_projects` body is identical to `supabase/proposed/054_search_respects_blocks.sql` and has the same fingerprint as the verified Preview function; block condition present; security invoker with search path `public, extensions`; returns `project_id uuid, rank real`; executable by signed-in users, not by signed-out ones.

**Real Production test with three disposable accounts (confirmation emails from the Assembly domain), 8 checks, all PASS:** before any block all three find both new projects; the blocker stops seeing the blocked person's project in search (live function and the real Discover search) and still sees their own; the blocked person still finds both projects and is told nothing; a bystander is unaffected with identical ranking numbers (1.8232); signed-out visitors still cannot run the search; the blocker can still read project rows directly; only the blocker reads their own block list; unblocking restores everything; filters, paging, typo and prefix search work as before.

**Production restored:** the three accounts and their two projects were deleted through the app; 1 user, 1 profile, 0 projects, 0 members, 0 applications, 0 blocks, 1 error-log row, 1 stored file, same user-id fingerprint as before the test.
