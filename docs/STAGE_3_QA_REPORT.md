# Assembly — Stage 3 QA report (web quality assurance and hardening)

**Date:** 22 December 2026 · **Scope:** the web app, the Supabase schema and Edge Functions as code, and the **preview** site. **Production was not touched.** Nothing in this report is claimed as verified unless it was run; what could not be run is listed in section 7.

## 1. Summary

| Area | Tests executed | Passed | Failed | Status |
|---|---|---|---|---|
| Responsive design | 140 page loads: 28 routes × 5 widths (1920, 1280, 1024, 768, 390), checked for horizontal overflow, off-screen elements, blank pages, script errors; screenshots reviewed for the Workspace and Project pages | 140 | 0 | **Pass** on the demo backend (real browser). Not run on real data |
| Accessibility | axe-core (WCAG 2.0/2.1/2.2 A and AA) on 13 screens × 2 widths × light and dark, repeated 5 times as fixes landed; keyboard tab-through of 7 screens (45 stops each); Lighthouse; 5 new component tests | Fixed: unnamed buttons (54 nodes to 0), unlabeled fields, required-ARIA failures, tab and list structure, all contrast failures | 3 categories remain open (section 5) | **Improved, not fully conforming** |
| Task drawer | 12 checks × 2 widths (1280, 390): opens by keyboard, role and name, focus placement, Tab trap (25 presses), Escape, focus restore, fits viewport, edit, save | all 12 per width after fixes (3 failed before: dialog name, field label, and one wrong expectation in my own test) | 0 | **Pass** (demo backend) |
| Security and RLS | Catalog audit of the real migrations on PostgreSQL (RLS on every table, `SECURITY DEFINER` functions, anonymous execute rights, write policies, views, storage policies); review of 3 Edge Functions and shared code; bundle secret scan; response headers; 24 existing database suites (810 checks); 11 new checks | 810 + 11 | 0 | **Pass with 3 Low findings** (1 fixed in code, 2 proposed as a migration) |
| Authentication | Against the **real preview Auth service**: 6 protected routes while signed out, unknown URL, empty submit, wrong credentials, offline submit, labelled fields; code review of session handling; 2 new tests | all | 0 | **Partly verified** (no signed-in session was possible) |
| Realtime | Code review only (`realtime.ts`, `presence.tsx`); existing tests of the merge logic | — | — | **Not verifiable here** (needs real connections) |
| Performance | Lighthouse on the live preview, desktop and mobile; bundle size | — | — | Desktop 98, mobile 75 (see 4.9) |
| Error handling | Offline and wrong-credential sign-in on preview; duplicate-submit guards reviewed on 5 write flows; sign-out failure reproduced and fixed | all | 0 | **Pass** for what is reachable signed out |
| Regression testing | typecheck; unit 292; components 296 (18 suites); database 24 suites / 810 checks; lint; production web build; iOS bundle; Android bundle | all | 0 failing (1 load-sensitive test, see 6) | **Pass** |

## 2. Fixed and verified

| # | Issue | Severity | Where | Root cause | Fix | How it was verified |
|---|---|---|---|---|---|---|
| F1 | **Sign out could silently do nothing.** When the network call failed (offline, flaky Wi-Fi) the person stayed signed in with no message | Medium (shared computers) | `src/lib/auth.tsx` | The library keeps the session when the server-wide sign-out fails; the app ignored the returned error | Falls back to signing out this device locally | 2 new component tests; the library source was read to confirm the behaviour |
| F2 | **Crafted GitHub links could change the API request the server makes with its own token** (`github.com/../x/pull/1`, names containing `&`, `+`, `%2f`) | Low–Medium | `supabase/functions/_shared/githubProof.ts` | Owner and repo names matched `[^/\s?#]+` | Names limited to what GitHub allows; `.` and `..` rejected | 1 new unit test with 13 hostile and 2 normal links; existing GitHub tests still pass. **The Edge Functions on preview still run the old code until redeployed (section 8)** |
| F3 | **Form fields had no accessible name** (every `Field`: sign-in, apply, create, settings, task drawer). Errors were not announced | Critical (WCAG 1.3.1, 3.3.1, 4.1.2) | `src/components/ui/Field.tsx` | The visible label was a separate text node, not tied to the input | Label becomes the name (`*` becomes "required"); errors use `role="alert"`; `aria-invalid` on web | axe `label` failures 24 → 0; the drawer's Title field is now found by label; sign-in fields found by label on the **live preview**; 3 component tests |
| F4 | **Dialogs announced as an anonymous "dialog"** | High (WCAG 4.1.2) | `Sheet`, `DialogSheet`, Ship, Command palette, Create preview, alert dialogs | React Native Web's modal wrapper never receives the title | New `useDialogLabel` hook names the wrapper | Browser: role=dialog has the title at 1280 and 390 |
| F5 | **Selected, checked and pressed states were invisible to assistive technology on the web** (switch without `aria-checked`, tabs, toggle chips, radios, current page) | Critical (axe `aria-required-attr`) | 12 files | React Native Web 0.21 ignores `accessibilityState` | Replaced with `aria-checked`, `aria-selected`, `aria-pressed`, `aria-current` | axe 14 → 0 |
| F6 | **Tabs had no tablist parent** | Critical | `UnderlineTabs`, `PressableScale` | A button sat between tablist and tab | `PressableScale` accepts `role="tab"` | axe 10 → 0; component test |
| F7 | **About 20 icon-only buttons had no name** (back, settings, stepper − and +, remove, colour swatches, share, add skill, change photo…) | Critical (WCAG 4.1.2) | 15 files | The label sat on an inner `View`, which on the web is a plain div | Labels moved onto the real button | axe `button-name` 54 → 0 |
| F8 | **Dark mode: the phone tab bar stayed light**, so its light labels were nearly invisible (contrast 1.03:1) | High | `src/theme/webTokens.web.ts` | The `bg-bg/95` class was not restated for dark mode (list stopped at 90%) | Added 95 | Screenshot and axe, dark 390 |
| F9 | **Text colours just under 4.5:1** (amber 4.16, green 4.42 on their tints) | Medium (WCAG 1.4.3) | theme tokens | — | Slightly darker amber and green | axe `color-contrast` 35 → 0 in light and dark |
| F10 | **No landmark and no way to skip the sidebar** (16 tab stops before the page) | Medium (WCAG 2.4.1) | `AppFrame.web.tsx` | — | `main` landmark; "Skip to content" is the first Tab stop | Keyboard run: first stop is the skip link; `main` count 1 |
| F11 | Home "first steps" list broke list semantics; labels did not contain their visible text; 24 px target on Applications; progress bars unnamed | Medium | Home, Applications, Create, Sidebar | — | List items, matching names, `minHeight`, `role=image` | axe `aria-required-children`, `target-size`, `aria-prohibited-attr` → 0. **Two Home test assertions were updated** to the new label wording (number, words, tag) because the old wording (", next step") cannot satisfy WCAG 2.5.3 |
| F12 | Applications page: a link nested inside a card button | Medium | `applications.tsx` | — | Card split into a pressable header and a separate footer | axe `nested-interactive` gone on Applications |
| F14 | **Build Board squeezed the task cards on laptop widths**, and the Roadmap "Today" label overlapped the week header | High (usability) | `src/components/WorkspaceViews.web.tsx` | The 320 px review panel sat beside the board, leaving five status columns very little room | The panel drops below the board when the row is narrower than 1260 px; columns get a minimum width and the table scrolls sideways when it must; "Today" gets its own band | Cards are now 139 to 281 px wide at 1024 to 1920 (were 12 to 175); screenshots reviewed at 1920 and 1440; deployed to preview. At 1440 the Done column is partly off-screen until you scroll sideways |
| F13 | Search engines: no `robots.txt` (the app's HTML was served) and no meta description | Low | `public/`, `app.json` | — | Added both | Lighthouse SEO 82 → 100 on the live preview |

## 3. Security and RLS — findings by severity

**Critical: none. High: none. Medium: none.**

| # | Severity | Finding | Status |
|---|---|---|---|
| S-L1 | Low | `is_blocked_between(a, b)` is callable by any signed-in user with any two ids, so a stranger can learn whether two other people have blocked each other | **Proposed fix, not applied:** `supabase/proposed/050_block_privacy.sql`, with 7 checks that show the leak first, then the fix, and that blocking still works |
| S-L2 | Low | Signed-out visitors can **list** every avatar and cover file path in the public storage buckets (paths contain user ids). Showing a picture does not need this | **Proposed fix, not applied:** same file; 4 checks, including that account deletion (which lists your own folder) still works |
| S-L3 | Low | Realtime presence uses one shared channel (`presence:online`): any signed-in person can see which users are online | **Identified, not fixed.** Decide whether "online" should be visible only to people you share a project or chat with |
| S-I1 | Info | `project_pulse` and `roadmap_progress` show task **counts** (no titles or people) of any project to any signed-in user | **Left as is:** documented and tested as intended (security.test R and H) |
| S-I2 | Info | The service-role comparison in `isService` is not constant-time | Negligible; the sweep secret path is constant-time |

**Passed without changes.** Row Level Security is on every public table. No `SECURITY DEFINER` function lacks a pinned `search_path`. No write policy is `true`. The two metrics views are not readable by app users. Signed-out users cannot run any write function (only 4 identity helpers and trigger functions are visible to anonymous). Direct writes are limited to a person's own rows. Teammates cannot backdate `joined_at` (tests S9). GitHub verification checks author, repository, date and the person's proven OAuth identity on the server (the browser cannot change a verdict). No service key, sweep secret or GitHub token is in the shipped bundle (the string `sb_secret_` there is the library's own prefix check). Preview responses carry a strict CSP, HSTS, `nosniff`, frame denial and a Permissions-Policy. Edge Functions reject disallowed browser origins and require a signed-in caller.

## 4. Other measured results

### 4.1 Responsive
140 loads (28 routes × 5 widths): no horizontal scrolling, no element beyond the viewport edge, no blank page, no script error. My first run used wrong demo ids for 5 routes ("not found" pages), so those were rerun with correct ids (second run of 45). **Correction (found later, when you asked for screenshots):** the overflow check cannot see a layout that is merely *squeezed*. The Build **Board** was badly cramped on common laptop widths (task cards 76 px wide at 1280, 12 px at 1024, 175 px at 1920), and the Roadmap's "Today" label covered the "W2" header. See F14. Lesson: screenshots of every main screen at 1440 and 1280 must be looked at by a person, not only measured. The page's only failing requests are the real GitHub API calls for the fake demo repo.

### 4.2 Task drawer
It is the shared `TaskSheet` (founder: edit title, assignee, due date, milestone, delete; assignee or founder: status moves; blocker flag; comments). Before fixes the dialog had no name and the Title field had no label; now all 12 checks pass at 1280 and 390. Saving closes the dialog without error. **The demo backend does not store edits, so "the list shows the new title" and live sync with the Build board were not verified.**

### 4.3 Keyboard
Every tab stop in 7 screens has a name. Buttons show a 2 px focus ring. Text inputs replace the ring with a border colour change on focus (a visible indicator). `prefers-reduced-motion` is honoured in the global styles (and the dialog), and the drawer run used reduced motion.

### 4.4 Authentication (real preview Auth)
Six protected routes redirect to sign-in. An unknown URL shows "Page not found". Empty submit: "Enter a valid email address." Wrong credentials: "Wrong email or password.", no raw error. Offline: an understandable message and no endless spinner. No uncaught errors. The test used a made-up address, so no account was created.

### 4.5 Realtime (code review)
Good: one channel per screen instance, retry with back-off (1 s to 30 s), a catch-up fetch after every reconnect, return to foreground or back online, cleanup on unmount, and Row Level Security decides which rows arrive. Not testable here: delivery under real connections, duplicates, and the authorization of a non-member's subscription. See section 7.

### 4.6 Error handling
Duplicate-submit guards exist on apply, publish, ship, task save and message send (messages carry an idempotent client id). The data store shows a retry screen instead of loading forever. The one real defect found (silent sign-out failure) is F1.

### 4.7 Bundle
Initial load is about 683 KB gzipped (entry 299 KB, shared 384 KB), total JavaScript about 876 KB gzipped, split by route. Lighthouse estimates 323 KiB of unused JavaScript on the welcome page.

### 4.8 Lighthouse on the live preview (signed-out welcome page; measured, not estimated)
| | Performance | Accessibility | Best practices | SEO | LCP | CLS | TBT |
|---|---|---|---|---|---|---|---|
| Desktop | 98 | 100 | 100 | 100 | 0.8 s | 0 | 40 ms |
| Mobile (throttled) | **75** | 100 | 100 | 100 | **3.6 s** | 0 | 280 ms |

Lighthouse scores only the signed-out page. It does not replace the axe results for signed-in screens.

### 4.9 Performance: identified, not fixed
Mobile LCP of 3.6 s is above the 2.5 s "good" line because of JavaScript size on a throttled phone connection. A fix means route-level splitting of the welcome path or font subsetting. That is a build-structure change with real regression risk, so I did not make it without a measured plan.

## 5. Identified but not fixed

| # | Item | Severity | Why it remains |
|---|---|---|---|
| A1 | **Label in name (WCAG 2.5.3):** 124 nodes, 28 distinct patterns. Some controls have a spoken name that does not include their visible text (for example the unread count, an initial, a section number: "Inbox, 2 unread" shows "2 / Inbox") | Serious (Level A, affects voice-control users) | Each needs its own wording; fixed for Home steps and avatar initials, not for the rest. A list is in the axe output |
| A2 | **Seat cards (Discover, Home, Project) are a button containing a second button ("Apply")**, which axe reports as nested interactive. Both are reachable and operable by keyboard | Serious | The card is wrapped by the card-expand transition. Changing it risks the page transitions you asked me not to touch. Needs a design decision |
| A3 | No page has an `h1` | Moderate | Needs an agreed heading level per screen |
| A4 | Discover's search box and some inputs rely on a border colour change instead of an outline | Low | Passes as a visible indicator, but check contrast against the design |
| A5 | S-L3 presence visibility | Low | Product decision |
| A6 | Mobile LCP 3.6 s | Moderate | See 4.9 |
| A7 | The unit test "ranking 5000 projects stays well under 400 ms" is sensitive to machine load: it failed in some full runs (441 to 739 ms seen) and passes alone (105 ms) and in the final full run | Test sensitivity | Not changed; I did not loosen a test to hide a result |
| A8 | ESLint reports 52 errors and 68 warnings | Existing | Identical to the count before Stage 3; none added |

## 6. Regression results (final run)

| Check | Result |
|---|---|
| TypeScript | clean |
| Unit tests | 292 passed, 0 failed (passed on the final runs; see A7) |
| Component tests | 296 passed in 18 suites (+7 new this stage: sign-out 2, accessibility 5; 2 Home assertions reworded for F11) |
| Database tests | 24 suites, 810 checks, 0 failed (+11 new) |
| Lint | 52 errors, 68 warnings (same as before) |
| Production-style web build | exits 0; meta description and robots.txt present |
| iOS bundle (`expo export`) | exits 0 |
| Android bundle (`expo export`) | exits 0 |
| Preview smoke checks after deploy | all passed |

iOS and Android were checked by **bundling** only. The shared changes (Field, Sheet, PressableScale, Avatar, Chip-adjacent files) use props React Native supports on phones (`aria-*`, `role`, `accessibilityLabel`). **Not run on a simulator or phone.**

## 7. Unable to verify (needs you)

1. **Signed-in browser pass on real preview data.** All signed-in screens were checked on the offline demo backend, not on real Supabase data.
2. **Session behaviour:** persistence after refresh, expired session, sign-out in one tab signing out the other tab.
3. **Realtime with real connections:** new messages, message updates, notifications, task, sprint and membership changes, reconnect, duplicates, and that a non-member receives nothing.
4. **Row Level Security through the real API (not only on the migrated database):** the catalog audit and 810 database checks ran against a PostgreSQL built from your migrations.
5. **GitHub sign-in and verification** with a real GitHub account; email delivery and confirmation redirects; avatar and cover upload to real Storage; push.
6. **A real screen reader** (VoiceOver, NVDA). I checked names, roles, states, landmarks and the accessibility tree, which is necessary but not the same as listening to it.
7. **Real phones and tablets**, including iOS and Android layout.
8. **The Edge Functions on preview** (F2) and the two proposed SQL changes.
9. **Production**, which was not touched.

## 8. Steps for you, one at a time

1. **Look at preview** (Cmd+Shift+R). Check the phone tab bar in dark mode, sign-in and Apply fields, and open a task on the Build board. Press Tab once on any page: "Skip to content" should appear.
2. **Redeploy the Edge Functions to preview** for fix F2: `node scripts/deploy/functions.mjs --env preview` shows the plan; add `--apply` when you approve it.
3. **Decide on the two Low database fixes** in `supabase/proposed/050_block_privacy.sql`. It has been tested locally, is safe to re-run, and is **not** part of the numbered migrations. If you approve it, I will register it as migration 050 (the status query, diagnostic and scripts need updating) and then you run it on preview first.
4. **Run the real two-person pass** (Stage 1 in HANDOFF): two real preview accounts, plus two browser tabs for the sign-out and Realtime checks above.
5. **Listen with VoiceOver** (Cmd+F5 on Mac) on sign-in, Discover, Apply and the task drawer, and tell me what sounds wrong.
6. **Decide A2 and A3** (seat-card structure and page headings).

## 9. Completion assessment

**Not complete by the brief's own rule**, because important checks could not be performed (section 7), and because three accessibility categories remain open (A1 to A3). What is done:

- No Critical or High finding remains open in code. The Critical and High accessibility defects I found are fixed and verified in a real browser.
- Responsive audit, drawer audit, regression suites and all three builds pass.
- The security audit found nothing above Low.

**Ready for Stage 4 (private beta of 5 to 10 people)?** Yes for the code I could test, **on two conditions:** the real two-person signed-in pass (step 4) passes, and the Edge Functions are redeployed. Do not start the beta before a real signed-in pass has been done, because Realtime, session handling and real-data RLS are the three things nobody has seen working with real accounts yet. The remaining accessibility items (A1 to A3) are not beta blockers but should be done before a public launch.
