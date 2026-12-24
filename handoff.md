# Assembly — Handoff

Assembly is a mobile app where people **discover software projects, apply to join a team, build in sprints, ship, and keep verified proof of what they built**. Every feature is meant to serve that loop: discover → join → build → ship → showcase.

State as of 2026-11-14. Typecheck, unit, component and database test suites all pass (numbers below). The app has **not** been exercised end-to-end on a device against the live Supabase project since the latest changes; only the signed-out web screens were screenshot-checked.

---

## 1. Stack and how to run

| | |
|---|---|
| App | Expo SDK 58 (`expo ~58.0.23`), React Native 0.88, React 19.3, TypeScript, Expo Router (typed routes) |
| Styling | NativeWind 4 (Tailwind tokens in `tailwind.config.js` mirrored in `src/theme/index.ts`), Geist + Geist Mono fonts, light theme, `darkMode: 'class'` |
| Data | Supabase (Postgres, RLS, SECURITY DEFINER RPCs, pg_cron, pg_net for Expo push), TanStack Query 5 |
| Env | `.env`: `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_KEY` |

```bash
cd engineered
export PATH="$HOME/.local/node/bin:$PATH"   # Node is installed here, not on the default PATH
npx expo start -c --tunnel                   # dev server (tunnel needed for the owner's phone)
npx tsc --noEmit                              # typecheck
npm run test:unit                             # node:test
npm run test:components                       # Jest + RNTL
npm run test:db                               # 16 PGlite suites against the real migrations (incl. audit + e2e_journey)
```

**Database setup:** run `supabase/migrations/*.sql` in order in the Supabase SQL editor. Files named `0NN_enum_values_*.sql` (020, 026, 028, 030, 032, 034, 036, **039**) must each be run **on their own** (Postgres won't use a new enum value in the same transaction). `supabase/check_migrations.sql` reports what is missing. Re-running an older migration reverts later function versions: afterwards re-run **031, 033, 035, 037, 038, 040** in that order. Full steps: `docs/LAUNCH_SETUP.md`.

> As of 2026-11-15 the live database has 037 applied; **038, 039 + 040 still need to be run.** A demo founder/teammate and the project "StudyMate (Demo)" exist in the live database for testing. Features in §4.7–4.10 fail (or quietly show nothing) until they are.

---

## 2. Main entry points

| File | Role |
|---|---|
| `src/app/_layout.tsx` | Root: loads fonts, QueryClient, `AuthProvider`, `StoreProvider`, theme, push/notification wiring, `Stack.Protected` route guards (signed out → `(auth)`, needs onboarding → `onboarding`, else app) |
| `src/app/(tabs)/_layout.tsx` + `src/components/TabBar.tsx` | 5 tabs: **Home** `index` · **Discover** `discover` · **Build** `applications` · **Inbox** `inbox` · **Profile** `profile`. `create` is a hidden tab (opened from Home/Build) |
| `src/lib/store.ts` | Global data: profiles, projects, applications via React Query; `actions.*` for mutations |
| `src/lib/api/queries.ts`, `mappers.ts` | Supabase reads/writes and row → type mapping (`src/types/index.ts`, `src/types/database.ts`) |
| `supabase/migrations/` | 37 migrations; the server is the source of truth for every rule |

### Screens (`src/app/`)

| Route | Purpose |
|---|---|
| `(auth)/welcome`, `(auth)/sign-in`, `reset-password`, `onboarding` | Sign-up/in, onboarding (skills, level, hours, interests → starter matches) |
| `(tabs)/index` | **Home**: current sprint card (progress, my open tasks, health), applications waiting, "Seats for you" (top matches with %), recent activity (timeline) |
| `(tabs)/discover` | Search, category chips, filter sheet, project cards ranked by match % |
| `(tabs)/applications` | **Build**: created / joined projects, health, workspace shortcut, new project, applications |
| `(tabs)/inbox` (+ `notifications`) | Notifications with All / Unread / Messages filters; entry to Applications |
| `(tabs)/profile`, `edit-profile`, `u/[id]` | Own profile (Shipped · Verified · Projects), editing, public portfolio |
| `(tabs)/create` | 4-step project wizard: Details → Roles → Roadmap (suggested, editable) → Review & publish |
| `project/[id]`, `edit-project/[id]` | Project page (overview / updates with replies / progress with timeline), owner edit |
| `apply/[id]`, `applicant/[id]`, `requests` | Apply, owner reviews applicant, list of applications |
| `workspace/[id]` | **Sprint workspace** (team only): Sprint tab (launchpad, roadmap board, weekly check-in, contributions, team pulse table, sprint reviews, ship) and Discussion tab |
| `showcase/[id]` | Public showcase of a shipped project |
| `shipped` (Demo Day), `library`, `github-sync`, `legal/[doc]` | Secondary |

---

## 3. Architecture

- **Server-enforced rules.** Every permission and business rule lives in Postgres: RLS on every table (a test asserts this), writes to sensitive tables only via SECURITY DEFINER RPCs, guard triggers that reject client-side tampering (`current_user in ('authenticated','anon')` checks). The client mirrors rules only for friendly validation.
- **Client data.** Core lists (profiles, projects, applications) load through `useStore`. Feature data (tasks, pulse status, check-ins, discussion, timeline, showcase, badges) use per-feature React Query hooks in `src/lib/*`. Discussion polls every 20 s while open (no realtime socket).
- **Notifications.** Inserted server-side by RPCs/triggers into `notifications`; `push_notification()` trigger sends Expo push via `pg_net`. Client wording in `src/lib/notifications.ts` (`describe`).
- **Design system.** `src/components/ui/*` (Button, Chip, Sheet, Text with Geist weight mapping, UnderlineTabs as segmented control…). Tokens: `bg #F5F4F0`, `surface #FFF`, `ink #17171A`, `accent #C2410C`. See `docs/DESIGN.md`.
- **Tests.** `supabase/tests/*.test.mjs` boot an in-memory Postgres (PGlite) with the real migrations and run as simulated users with RLS (`harness.mjs`). `tests/unit/*.test.ts` cover pure logic. `tests/component/*` render screens with a mocked store/Supabase (`setup.tsx`).

---

## 4. Key logic

### 4.1 Matching (`src/lib/recommend.ts`, `src/lib/semantic.ts`)
- **Match %** = earned / available over profile signals only: role skills (34, related skills at 0.6 via skill clusters), TF-IDF profile↔project text similarity (22), interest = category (18), tech stack overlap (12), weekly hours vs. the best-fitting role (9), experience level (5). Signals that can't be compared (no interests, no stack, "Any" level) are **excluded**, not zeroed. Deterministic: no date, freshness, activity or behaviour in the number.
- **Order** (`rankProjects`): joinable first (tier: joinable < applied to every role < full < dormant), then **strictly by %**; equal % broken by nudges (activity, weekly-update streak, stage preference, similarity to saved/applied/viewed, new this week, already seen), then a daily hash, then recency.
- Rule-based, not a trained model.

### 4.2 Projects, roadmap, sprints (`035`, `src/lib/roadmapPlan.ts`, `src/lib/sprint.ts`)
- **Roadmap** = milestones with week ranges over `roadmap_weeks` (1–104), suggested from the description by templates (`suggestRoadmap`), fully editable before publishing.
- **Tasks** belong to milestones: `todo → doing → review → done` via `set_task_status` (assignee moves own task up to review; founder or an established teammate marks done). A milestone completes when all its tasks are done (trigger).
- **Sprints** are consecutive time boxes ≤ 30 days (`sprint_number`), not tied 1:1 to milestones. `start_project_sprint`, then `start_next_sprint` with a required review stored in `sprint_reviews`.

### 4.3 Weekly check-ins and member health (`027`, `031`, `033`)
- Cycle anchored Sunday 12:00 UTC. `submit_pulse_checkin`: **Completed** requires description, `https://` link, evidence type, and "my part"; the same link can't be reused across weeks; locked once acknowledged. **In progress** needs a description; **Blocked** needs a help request (founder notified).
- Member health in the pulse table: Active / Warning (1 missed Sunday) / Flagged (2 in a row) from `pulse_missed_streak`; founder can reinstate or re-open the role.

### 4.4 Contribution review (simplified in `037`)
- A Completed check-in is a self-reported contribution, **Pending** until reviewed. Reviewer = founder or a teammate on the team ≥ 1 day and not flagged; never yourself (`_can_review`, `_reviewable`).
- Actions: **Acknowledge**, or **Ask to clarify** (`request_clarification`; stays pending) → contributor answers once (`clarify_contribution`) → acknowledge. Disputes are retired (`dispute_contribution` / `resolve_dispute` now raise); open disputes were migrated to open questions. Every step is appended to `contribution_events` (no client writes).
- Assembly does **not** check external links itself; acknowledgement is the verification.

### 4.5 Badge (`_badge_eligible`, `ship_project`)
- **Verified Builder** (`kind = 'builder_30'`) awarded at ship time to members still on the team, **on it for ≥ 7 days**, with **≥ 1 completed contribution with a link that someone else acknowledged** (038). No check-in quotas.

### 4.6 Project health (`src/lib/health.ts`, client-side)
- Completed = shipped. Inactive = dormant or > 30 days without progress. At risk = overdue milestone, sprint ≥ 3 days past its end, or > 14 days without progress (project older than 14 days). Otherwise Active. "Progress" = `last_progress_at` (tasks/milestones/updates, set server-side), newest update, or creation; never logins.

### 4.7 Timeline (`037`: `project_events`, `src/lib/timeline.ts`)
- Written only by triggers: created, recruiting opened/closed, member joined, sprint started/completed, milestone done, update posted, shipped. Backfilled once. Readable by any signed-in user.

### 4.8 Team discussion (`037`, `src/lib/discussion.ts`, `src/components/discussion/*`)
- Project feed reuses the existing `messages` table; `task_comments` and `update_replies` are new. All member-only by RLS. `@handle` mentions notify team members only (`_notify_mentions`, regex on handle boundaries); task comments notify assignee + creator; replies notify the update's author. New notification types: `mention`, `task_comment`, `update_reply` (migration 036).

### 4.9 Applications (`025`, `037`, `src/app/apply/[id].tsx`, `src/lib/applyHelp.ts`)
- Asks: why join (optional), what you can contribute (optional, new `contribution` column), hours per week (required, 1–80, may be fewer than the role asks; founder sees comparison), skills/past work, **first-week plan** (required, ≤ 100 words). Template-based helpers draft the plan and the contribution from role, first open milestone and the applicant's own skills. 48-hour expiry unchanged.

### 4.10 Shipping and showcase (`037`, `src/app/showcase/[id].tsx`, `src/lib/showcase.ts`)
- `ship_project(p_project, p_note, p_built)` requires a live or code link; `shipped_built` is only writable through `ship_project` / `update_showcase` (guard trigger).
- `project_showcase` RPC returns members, roles, badge, milestones delivered, tasks done, and **acknowledged** accomplishments only. The showcase page shows goal vs. what was built, gallery, links, tech, team, timeline; "Share my work" produces plain text via the OS share sheet (no public web page).

---

## 5. Known limitations and deliberate trade-offs

- No automatic verification of GitHub/Figma links (by product decision); review relies on teammates.
- Showcase is visible to signed-in users only; sharing is text + links, not a public URL.
- Discussion is polled (20 s), not realtime. No 1:1 direct messages (`direct_messages` table exists but is unused).
- Check-in evidence is links only; no file/screenshot upload.
- Matching is rule-based; quality depends on profile completeness.
- 32 lint errors remain, all pre-existing patterns (Reanimated shared-value writes, `setState` in effects, `Date.now` in render in older screens).
- Typed routes (`.expo/types/router.d.ts`) are regenerated by the dev server; a new route can fail `tsc` until it runs once.
- `src/lib/roadmap.ts` (project-page roadmap) and `src/lib/roadmapPlan.ts` (create/workspace) are separate modules with overlapping concepts.

---

## 6. Questions for review

These are the open questions from development so far. They are a starting list; edit them to match what you want the reviewer to focus on.

1. **Security of the new tables and RPCs (migration 037).** Are `task_comments`, `update_replies`, `project_events`, `request_clarification`, `clarify_contribution`, `update_showcase`, `project_showcase` and `_notify_mentions` correctly locked down? In particular: can a non-member read or write discussion, spoof `author_id`, attach a comment to another project's task, or read unacknowledged check-in data through `project_showcase`?
2. **Contribution verification.** Is "a teammate acknowledges a linked piece of work" strong enough to back a public "Verified Builder" badge and showcase accomplishments? Should an optional GitHub check (PR author = linked GitHub account) be added, and how could collusion between teammates be limited?
3. **Badge rule.** Is "≥ 1 acknowledged contribution with a link, on the team at ship time" the right bar now that time-on-team and check-in counts were removed? Can it be gamed (e.g. join late, one acknowledged link, get the badge)?
4. **Matching accuracy.** Are the weights in `recommend.ts` sensible, and is "exclude signals that can't be compared" the right normalisation? Is strict ordering by % (with nudges only on ties) the right UX for the feed?
5. **Health definitions.** Are the thresholds in `health.ts` (14 / 30 days, overdue milestone, sprint 3 days late) reasonable, and should health move server-side so every client agrees?
6. **Roadmap vs. sprint model.** Sprints are time boxes independent of milestones; tasks belong to milestones. Is that clear enough for users, or should sprints be tied to milestones?
7. **Migration safety.** Is 037's data migration (open disputes → pending questions, timeline backfill guarded by "table empty") safe to run on the live database and safe to re-run? Is the re-run order (031, 033, 035, 037) documented well enough?
8. **Scale.** Discussion polling, `rankProjects` over all projects on every Discover render, and loading all profiles/projects into the client store: where will this break first as usage grows?
9. **Member consistency.** Should a per-member "consistency" label (like project health) be added to the workspace, and from which signals?

---

## 7. Related docs

- `docs/LAUNCH_SETUP.md`: setup and migration order
- `docs/DESIGN.md`: design tokens, components, every screen's contents
- `docs/trust-and-proof-of-work.md`, `docs/QA_REPORT.md`: earlier trust model and QA notes (may predate the 037 changes)
