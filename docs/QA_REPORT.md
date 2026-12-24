# Assembly — QA report

**Scope:** the whole app, tested without touching your live Supabase project. The database layer was tested on an isolated Postgres built from your real migrations; the app layer with unit and component tests. Anything that needs a real phone or a real Supabase Auth/Storage/Realtime service is listed under *Blocked*, not claimed as working.

## 1. Totals

| Suite | Executed | Passed | Failed |
|---|---|---|---|
| Unit (smart matching, role families, logic, GitHub client with a mocked API, time zones, session storage, performance, notification wording) | 145 | 145 | 0 |
| Component (sign-in, onboarding, feed, create-from-template, project blueprint form, workspace, ship sheet, badges, showcase roster, profile, Demo Day, project page, applications, report/block, legal) | 177 | 177 | 0 |
| Database security / RLS | 172 | 172 | 0 |
| Database extended (limits, integrity, recruitment, team management, notifications, collaboration, messaging, storage, sign-up) | 100 | 100 | 0 |
| Database safety (report, block, push tokens, nudges, teammate alerts, task-credit cap) | 39 | 39 | 0 |
| Database software workflow, four people (post, apply per role, accept/decline, tasks, blockers, credit, launch, showcase)  | 34 | 34 | 0 |
| Database project blueprint (title/pitch/problem limits, MVP scope, tool links, 30-day sprint cap, 4-role cap, older projects stay editable) | 15 | 15 | 0 |
| Database applying (Week 1 proposal, staked hours, 48-hour expiry, interview pause, hourly sweep, reminders, intro-chat notice, Figma handle) | 18 | 18 | 0 |
| Database sprint workspace (start rules, 4-week checklist, check-ins, green/yellow/red health, re-open role, Sunday prompts, check-ins as credit) | 53 | 53 | 0 |
| Database shipping and badges (required links, who gets the badge, eligibility edge cases, notifications, no forged badges, badges outlive projects) | 23 | 23 | 0 |
| Database two-user end-to-end (the 20-step scenario) | 45 | 45 | 0 |
| Migrations (apply in order, re-runnable, status query accurate, RLS everywhere) | 16 | 16 | 0 |
| **Automated total** | **843** | **843** | **0** |

Static checks: TypeScript 0 errors · iOS and Android bundles build · no secrets in source (publishable key only) · `npm audit`: 5 moderate, all in build tooling (the suggested fix downgrades Expo — not recommended) · ESLint: 46 errors / 28 warnings, all from strict React-Compiler-style rules (compiler is not enabled; none is a logic error).

These totals are the *final* state. Failures found along the way are listed in section 3.

## 1b. Added after the first pass (migrations 020–021)

Report and block, in-app privacy policy and terms, push notifications (registration, sender, tap-to-open), automatic nudges (waiting applications, teams with no first update), a "new teammate joined" alert, a daily cap of 3 credited tasks per person per project, and removal of the duplicate empty-feed button. **Push delivery itself, and the scheduled nudges, could not be tested here** (they need `pg_net`/`pg_cron` enabled on Supabase and push credentials); what is tested is that the push sender can never block or fail a notification, that nudges fire once and only when due, and that tokens are private. See `docs/LAUNCH_SETUP.md`.

## 2. Blocked (could not be tested here)

- **Real Supabase Auth:** registration/login responses, duplicate email at the auth layer, wrong password, expired sessions, email delivery, password-reset email and its deep link, email confirmation. *(The sign-up database trigger, the form validation and the reset-link parser are tested.)*
- **Storage API** uploads/downloads (the access rules are tested at the database level) and **Realtime** live updates.
- **GitHub:** OAuth was not built by decision; the public-API client is tested against a mock only, never the real API.
- **Offline / slow network on a device**, push notification permissions (not implemented — in-app only), deep links.
- **Mobile UI on a device:** screen sizes, keyboard behaviour, scrolling, animation smoothness, touch targets, memory, image loading, state restoration. No simulator, Maestro or Android tooling is available here.
- **True parallel requests** (two people acting in the same millisecond). Conflicting edits were tested one after another (last write wins, no corruption).

## 3. Bugs found, and what happened

| # | Severity | Bug | Status |
|---|---|---|---|
| 1 | **High** | No server-side length limits on profile text, project text, roles, milestones, past projects or skill lists. A hand-made request could store a multi-megabyte bio; because the app downloads every profile at once, one row could slow the app for everyone. | Fixed (019, `NOT VALID` so existing rows are untouched) |
| 2 | **High** | An applicant with a very long name could **not be accepted**: accepting writes "X joined as …" into team chat, which is capped at 1,000 characters. | Fixed (limits + sign-up shortens long names/emails instead of failing) |
| 3 | Medium | `remove_member` sent a "you were removed" notification to *any* user id, even strangers (spam vector). | Fixed (019) |
| 4 | Medium | Someone who left or was removed could never re-apply to the same role (their old *accepted* application blocked it). | Fixed (019) |
| 5 | Medium | A throwaway task (created and ticked in seconds) counted as project progress, so an owner could keep a dead project showing "Actively being built". | Fixed (019: a task must take at least an hour, same rule as personal credit) |
| 6 | Medium | Time-zone offsets were computed by formatting then re-parsing a date string. That is wrong during the phone's own daylight-saving hours (e.g. Belize showed UTC−5 on US switch days), fragile on React Native's Hermes engine, and slow (6 ms per team-fit call). | Fixed (rewritten with `formatToParts` and a cache: identical results elsewhere, 23× faster, now independent of the phone's own time zone) |
| 7 | Low | Messages made only of line breaks were accepted. | Fixed (019) |
| 8 | Low | Sign-up accepted `two@@at.com`. | Fixed |
| 9 | Low | Onboarding results said "Three projects for you" even with one or two matches. | Fixed |
| 10 | Low | A Demo Day card for a project with only a video link had no action button. | Fixed |
| 11 | Low | The "database out of date" message still told people to run migrations "011, then 012". | Fixed |
| 12 | Low | `Sheet` wrote to a ref during render. | Fixed |
| 13 | Low | `.env` was not git-ignored (only `.env*.local`). | Fixed |

Security issues found in earlier passes (direct-message spam, task assignment to non-members, members inserted without consent, fake `shipped_at`, fake `last_progress_at`, any member deleting teammates' files, anonymous access to RPCs) are fixed in migrations 017–018 and re-verified here.

## 4. Open issues (not fixed)

| Severity | Issue |
|---|---|
| Medium | **Task-credit gaming is slowed, not stopped:** a task must take an hour and at most 3 count per person per project per day, but a patient person can still self-assign. Teammate confirmation still outweighs raw counts. |
| Low | The pulse's "people active" counts updates and finished assigned tasks only, so an owner who leads through chat and task creation counts as inactive. |
| Low | A Jest worker warns about a leaked handle at the end of the component run (a timer in a sheet/animation test). Harmless, but untidy. |
| Low | ESLint: 46 React-Compiler-style errors (impure calls during render, setState in effects, Reanimated `.value =`). Not bugs today; they matter if the React Compiler is ever enabled. |
| Info | Existing rows that already exceed the new length limits stay as they are until they are edited. |

## 5. Performance

On 5,000 projects / 2,000 people: ranking 23–30 ms, filter + search 14 ms, starter picks 13 ms, teammate suggestions under 1 ms, team fit for a 50-person team 53 ms for 200 calls (was 1,231 ms). No unbounded loops or leaks found in the realtime channels (all five are removed on unmount).

## 6. Works correctly (tested)

Registration form validation · onboarding save / skip / back / results / apply · feed ranking, search (partial, misspelled, aliases, keywords), every filter, empty and no-result states, rescue chips · project creation and templates (customise, remove, publish, starter tasks) · applications (apply, duplicate, closed, full, dormant, nonexistent role, international rule, withdraw, re-apply) · acceptance (atomic: membership, role filled, credit, welcome message, notification) · pipeline stages, private notes (applicant and teammates cannot read), intro scheduling · team management (remove, leave, transfer, claims, dormancy sweep) · tasks, milestones, roadmap, sprints, files, updates, announcements · team chat and DMs (permissions, limits, ordering) · notifications (each trigger, de-duplication, read state) · credit, confirmations, vouches, shipping, Demo Day · account deletion · sign-up trigger with hostile data · security (no table without RLS, no anonymous access, storage folders, function privileges).

## 7. Needs a manual pass on a phone

1. Sign up, close the app completely, reopen: still signed in? Sign out: back to welcome?
2. Password reset: request the email, tap the link on the phone (add `assembly://reset-password` to Supabase redirect URLs first).
3. Sheets: slide-up, drag-to-close, keyboard on a small phone (iPhone SE size) for New task, Apply, Vouch, Filters.
4. Feed on slow network and with airplane mode on; pull to refresh.
5. Upload a cover, a screenshot and a project file; open the file from a second account (members only).
6. Chat between two phones: messages appear live, in order; DM notification dot.
7. Delete account (on a throwaway account!).

## 8. Remaining launch blockers (in order)

1. Run migrations 014–019 on your Supabase project (`supabase/check_migrations.sql` shows what's missing).
2. A real-device pass of section 7, and a separate dev Supabase project so Auth, Storage and Realtime can be tested without touching real users; then add Maestro flows.
3. Report/block for users and content, a privacy policy and terms (store requirements); a real email sender (Supabase's default is heavily limited).
4. Push notifications, so people hear about applications and replies.
5. Crash reporting (Sentry or similar).

## 9. Prioritised fix list

1. Migrations 014–019 applied (blocker).
2. Report/block + privacy policy/terms (blocker for store review).
3. Dev Supabase project + auth/storage/realtime test pass.
4. Task-credit hardening: require a different person to complete or confirm the task, or cap credited tasks per day.
5. Count owner activity in the pulse (Low).
6. Remove the duplicate empty-state button (Low).
7. Clean up the React-Compiler lint errors (Low).
