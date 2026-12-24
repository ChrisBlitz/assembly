# Assembly — Product Requirements (v3)

**Updated 19 December 2026.** This replaces the original 30-day-sprint PRD, which was delivered in six phases during November 2026, and records what has been added since: the web redesign, and the Priority 1 intelligence features.

---

## 1. Where we are right now

| | Status |
|---|---|
| **App** | Feature-complete for the core loop on iOS, Android and web (Expo SDK 58). The browser has its own interface built from the Concept C design (section 5.11); phones are unchanged. |
| **Backend** | 48 Supabase migrations. Production runs up to **037**. **038–048 are written and tested but not yet run on production.** |
| **New headline features** | Recommendation measurement and A/B test, pgvector matching, GitHub-verified proof of work, live messaging, server search. Built and tested; they switch on once 038–048, three Edge Functions and GitHub sign-in are set up. |
| **Quality** | 211 unit, 232 component and 776 database checks (20 suites) passing; lint at its 32-error baseline; web, iOS and Android builds succeed. Load-tested at 5,000 projects. Everything above was checked on mock data and in-memory Postgres, not signed in against production or on a device. |
| **Design** | Light theme, single colour-token file, orange reserved for matching. UI polish pass done (cards, pills, contrast, 12pt minimum). |
| **Not done yet** | A signed-in test in the browser and on a real phone against production; a real EAS build (needed for push notifications); App Store and Play submission; real users, so there is no A/B data yet. |

**The next three steps, in order:**
1. Run migrations 038–048, deploy the Edge Functions, and enable GitHub sign-in (`docs/LAUNCH_SETUP.md`).
2. Make an EAS preview build and run a two-person test (founder and teammate) through the whole loop.
3. Put it in front of the first 20–50 students and let the A/B test collect data.

---

## 2. Problem

Students and early-career builders want real projects for their portfolio, but:
- Side projects die in week two: no structure, no accountability, the team drifts.
- Finding teammates is random: Discord posts and group chats, with no sense of fit or commitment.
- "I worked on X" isn't believable: employers can't tell who actually did the work.

## 3. Product

**Assembly is execution-focused matchmaking for software side projects.** You find a project that fits your skills and hours, join a team with a clear first-week plan, build in short sprints with a weekly check-in, ship, and leave with **verified proof of what you personally built**.

**Core loop:** Discover → Join → Build → Ship → Showcase.

**Positioning:** not a chat app or a project-management tool. Discord, Slack, GitHub and Figma stay one tap away on the Launchpad. Assembly owns matching, commitment and proof.

### Users

| User | Wants | Assembly gives them |
|---|---|---|
| **Builder** (student or early-career developer or designer) | A real project that fits their week, and proof for their CV | Ranked matches with a %, a first-week plan, verified contributions, a Verified Builder badge, a shareable showcase |
| **Founder** (has an idea, needs a team) | Committed teammates and a way to keep them moving | Applications with honest hours and a plan, suggested teammates, sprints, a team pulse, review tools |

Software projects only. Hardware was removed in November 2026.

---

## 4. Goals and success metrics

| Goal | Metric | How it's measured |
|---|---|---|
| Matching works | **Apply rate per impression**; lift of the embedding variant over control | `recommendation_report()` / `recommendation_lift()` (041) |
| Recommendations drive joining | Share of applications that came from a recommendation | `applications.source` |
| Teams don't die | Projects still Active after 4 weeks; check-in rate | Project health, `pulse_checkins` |
| Founders respond | Applications answered within 48h (they expire automatically after that) | `applications` status and expiry |
| People ship | Projects shipped within 60 days of the first sprint | `shipped_at` |
| Proof is real | Share of completed contributions that are acknowledged; share that are GitHub-verified | `review_status`, `github_status` |

**Resume metric to capture:** "Embedding-based recommendations changed the application rate by X% (A/B, n = …)". It needs real traffic first.

---

## 5. Requirements and status

**Legend:** ✅ Live in production · 🟡 Built and tested, needs production setup · ⬜ Not started

### 5.1 Accounts and onboarding
- ✅ Email sign-up and sign-in, password reset, delete account.
- ✅ Onboarding: skills, experience, weekly hours, interests, then starter matches with reasons.
- ✅ Profile: headline, bio, skills, interests, education, location, time zone, languages, past projects.
- 🟡 **Connect GitHub with OAuth.** The account is proven, not typed in.
- ⬜ Choose your own handle during onboarding. Auto-generated handles are unfriendly.

### 5.2 Discover and matching
- ✅ **Match % (0–100) on every card**, scored over the signals available:

  | Signal | Weight |
  |---|---|
  | Role skills (related skills count 0.6) | 34 |
  | Text similarity | 22 |
  | Interests | 18 |
  | Tech stack | 12 |
  | Hours | 9 |
  | Experience level | 5 |

  Deterministic: the same profile and project always give the same %.
- ✅ **Ranking:** joinable projects first, then strictly by %; ties broken by activity and history.
- ✅ **"Why it fits"** line (matched skills), and role chips that fit your skills are orange.
- ✅ Filters, saved and recently viewed, Home "Seats for you", suggested teammates for founders.
- 🟡 **pgvector embeddings** (gte-small, 384-d) for profiles and projects. In the experiment group they replace word similarity, and they also boost teammate suggestions.
- 🟡 **Measurement:**
  - impressions and opens (once per project, place and day, with rank and %);
  - each application's source;
  - a server-assigned, stable 50/50 split between the current score (control) and the score with embeddings.
- ⬜ Move ranking to the server (needed past about 10,000 projects).

### 5.3 Search
- ✅ On-device search: prefix matching, accent-insensitive, tolerates one typo. Kept as the fallback.
- 🟡 **Postgres search:** weighted full-text plus pg_trgm typo tolerance, filters and paging. Index use is verified.

### 5.4 Projects
- ✅ **Create wizard:** Details → Roles (1–4) → Roadmap (suggested from the description, editable) → Review & publish.
- ✅ **Project page:** pitch, V1 scope, plan, roles, team, updates with replies, timeline, health, similar projects.
- ✅ Opening a card grows it into the page. Health shows Active / At risk / Inactive. Shipped projects show "Shipped N days ago".

### 5.5 Applying and recruiting
- ✅ **Apply:** why you want to join, what you'd contribute, honest hours (1–80), skills and work, and a **first-week plan** (required, ≤100 words) with a draft helper.
- ✅ Applications expire after 48 hours. The founder's review shows hours vs the role, track record and team fit.
- 🟡 Message an applicant directly.

### 5.6 Sprint workspace (team only)
- ✅ **Sprints** of ≤30 days, run consecutively; the next one requires a short review. The header shows "Sprint N · Day x of y" and the roadmap week.
- ✅ **Roadmap board:** milestones and tasks (To Do → In Progress → In Review → Done, blocked, owners, due dates). Milestones complete automatically.
- ✅ **Weekly check-in** (Sunday 12:00 UTC):
  - Completed needs a link, the evidence type and "my part";
  - Blocked needs a help request.
- ✅ **Member consistency:** On track / Needs a nudge / Gone quiet. The founder can reinstate someone or re-open their role.
- ✅ **Contribution review:** a teammate (never you) can Acknowledge your contribution or Ask to clarify. Every step is kept in an append-only history.
- 🟡 **Sprint-ended reminder** for the founder (040).
- 🟡 **GitHub verification:** the server checks the work exists in the project's repo, was authored by the OAuth-proven account, was made after joining, and hasn't been claimed by anyone else. Per-member merged-PR and commit counts.

### 5.7 Team communication
- ✅ Team discussion with @mentions, task comments, update replies.
- 🟡 **Live:** Realtime delivery, optimistic sends, retries that can't post twice, reconnect with catch-up, polling only as a fallback.
- 🟡 **1:1 direct messages:** conversation list, unread counts, read receipts, offline queue, online presence. Who can message whom is enforced in the database.

### 5.8 Ship and showcase
- ✅ The founder ships with a link and a "what we built" note.
- ✅ **Showcase:** each person's acknowledged work, with who acknowledged it.
- ✅ **Verified Builder badge:** 7+ days on the team and at least one linked contribution acknowledged by someone else. The 7-day rule needs 038.
- ✅ Profile and portfolio, Demo Day, sharing via the share sheet.
- 🟡 GitHub stats on the showcase.
- ⬜ A public web link for showcases (today they're visible to signed-in users only).

### 5.9 Notifications
- ✅ In-app inbox (All / Unread / Messages) with deep links.
- ✅ Push through Expo from the database for every key event. Testing it needs a real build.

### 5.10 Trust, safety and data
- ✅ **Roles enforced in Postgres:**

  | Role | Can do |
  |---|---|
  | Outsider | Read public project information |
  | Applicant | Apply, message the founder |
  | Member | Work in the workspace |
  | Owner | Run sprints, accept applications, ship |

- ✅ **Row Level Security on every table.** Guard triggers block tampering with dates, review fields, attribution and verdicts.
- ✅ Report and block. Admins review reports in Supabase.
- 🟡 **Abuse limits (047):** per-person ceilings on messages, comments, updates and applications.
- ✅ Paged loading, so Supabase's 1,000-row limit no longer cuts data off.
- ✅ **Load test** at 3,000 users and 5,000 projects: every hot query takes 35 ms or less, and index use is asserted.


---

### 5.11 Web interface (browser only)
Built from the Concept C design (26 pages). Phones keep their existing screens; web screens are `.web.tsx` files, so native bundles contain none of this code.

- ✅ **Shell:** 68px icon rail (logo tile, search, Home, Discover, Inbox, Notifications, your teams), 232px contextual sub-sidebar (Discover or the current project), a 48px top bar with breadcrumb and per-page actions, and a ⌘K command palette.
- ✅ **Pages rebuilt to the design:** Home, Discover, Project page, Profile and portfolio, Notifications, Build (Overview, Board with By teammate / By status / List, Roadmap, Team, Contributions), Create project (4 steps), Apply, Applicant review, Inbox (direct messages and team threads with an "About this thread" panel), Ship dialog and Showcase, Settings, and a six-step onboarding with an optional GitHub step.
- ✅ **Overlays:** dialogs, confirmations and toasts use the design's sizes, radii and scrim. Page changes fade in over about 0.26 s (none for people who ask for reduced motion).
- ✅ **Type rules:** serif only on onboarding, Apply and Create titles, project names and pitch, profile and applicant names and the Ship page. Everything else is Geist.
- ✅ **Web-only helpers:** per-day availability bars and Save draft (kept on the device) on Apply; draft suggestion panel for the first-week plan.
- ⚠️ **Known differences from the design:** Demo Day stays in the Discover sub-nav; the Project page keeps "How you'd fit", the facts table and Links; Settings is one scrolling form with a Save bar; team thread rows show the member count, not the last message; the Profile top bar has no public URL; push says it is phone-only. The Build task drawer and the responsive pages (1920, 1280, 1024, 768, 390) have not been re-checked against the design.
- 🟡 **Deploy:** `npm run build:web` produces a static site; `vercel.json` and `public/_redirects` are included. Not deployed. Initial load is about 2.8 MB raw.

### 5.12 Priority 1 builder and team intelligence
All of it is rules-based and computed from real records. No AI model and no API key. Migration 046 holds the tables; the logic is in `src/lib`.

| Feature | What it does | Status |
|---|---|---|
| **My progress** (`/progress`) | One page for your journey: current projects, open tasks, upcoming deadlines, application status, recent accomplishments, skills you have used, this week's counts, next-step suggestions | ✅ (reads existing tables) |
| **Project health** card (workspace) | On track / Worth a look / Needs attention from fixed rules over tasks, milestones, blockers, overdue work, reviews waiting and check-ins; each risk comes with the obvious next step; tasks finished per sprint | ✅ |
| **Team composition** (project page, owner) | Skills the team has, skills still missing, and builders who would fill the gap (weights: fills a missing skill 40, fits an open role 25, hours 15, working-day overlap 10, interest 10) | ✅ |
| **Sprint retrospectives** | Each member writes five short answers per sprint; the team adds action items, optionally assigned, for the next sprint | 🟡 needs 046 |
| **Notification preferences** | Mute push by kind (messages, applications, team, sprints, updates). In-app notifications always arrive | 🟡 needs 046 |
| **Availability** | Preferred collaboration hours and planned absences (up to 90 days) that only teammates can read | 🟡 needs 046 (a teammates' absences card is not built yet) |

Security (checked by 24 database tests): own-row write only, teammates-only reads, guard triggers for immutable fields and length limits, no deletes on preferences.

### 5.13 Product roadmap: what is not built
From the feature roadmap, in the order chosen ("rules first, AI later").

| Item | Status |
|---|---|
| AI Project Copilot and AI explanations | ⬜ Needs a provider and key from the owner. Rules-based versions above come first |
| Retrospective as its own web sub-nav page | ⬜ Today it sits on the workspace overview |
| Teammates' planned-absences card | ⬜ |
| Public launch pages and public builder portfolio URL | ⬜ |
| Skills growth, Demo Day events, project template enhancements | ⬜ |
| Slack, Linear, Notion and Calendar integrations; availability calendar | ⬜ |

---

## 6. Design principles

- **One palette** (`src/theme/index.ts`): warm off-white background, white cards, near-black ink. Secondary text meets 4.5:1 contrast. The tokens are ready for dark mode, which isn't turned on yet.
- **Orange means matching:** only the match % and role chips that fit your skills. Statuses are soft tints: Shipped green, Building amber, Idea gray.
- **Accessibility:** text at least 12pt, touch targets at least 44pt, monospace only for small metadata.
- **Say it once, plainly:** no alarm words ("Last activity 12 days ago", not "INACTIVE").

## 7. Architecture

- **App:** Expo SDK 58, React Native 0.88, TypeScript, Expo Router, NativeWind, TanStack Query. Web-only code lives in `.web.ts(x)` files with native stubs of the same name; web tokens are in `src/theme/webTokens.web.ts`.
- **Backend:** Supabase.
  - Every business rule lives in Postgres: RLS, SECURITY DEFINER RPCs and guard triggers.
  - Realtime for chat and presence; pg_cron for expiry and reminders; pg_net for push.
  - pgvector, pg_trgm and unaccent.
- **Edge Functions:** `embed` (gte-small), `github-verify`, `github-activity`.
- **Tests:** an in-memory copy of Postgres runs the real migrations as simulated users with RLS applied. Plus Node unit tests and Jest component tests.

## 8. Launch checklist

- [ ] Run migrations 038, 039 (on its own), 040, then 041–048.
- [ ] Deploy `embed`, `github-verify` and `github-activity`; set the `GITHUB_TOKEN` secret.
- [ ] Schedule the embedding sweep (pg_cron, every 10 minutes).
- [ ] GitHub OAuth app, Supabase GitHub provider, "Allow manual linking", redirect URL `assembly://github-linked`.
- [ ] App IDs, `eas.json`, EAS project; preview builds for iOS (TestFlight) and Android.
- [ ] Signed-in test of the web app against production (sign-up, onboarding, apply, accept, sprint, ship).
- [ ] Two-person end-to-end test on real phones against production.
- [ ] Decide where to host the web build, then deploy it (`npm run build:web`).
- [ ] Privacy policy and terms reviewed; App Store and Play listings.
- [ ] Submit to the stores.

## 9. Non-goals (for now)

- Replacing Discord, Slack or GitHub. No file storage, video or voice.
- Automatic verification of non-GitHub evidence (Figma, docs, live apps). Teammate review covers these.
- Hardware projects.
- Payments, equity or contracts between team members.

## 10. Risks and open questions

| Risk or question | Current answer |
|---|---|
| Teammates acknowledging each other's work to game the badge | The reviewer must be established on the team and never yourself; the badge needs 7+ days on the team; GitHub verification for code; the full history is visible. **Open:** should GitHub verification be required for code roles? |
| Cold start: too few projects to match | Starter picks in onboarding, Home seats, Demo Day. **Open:** seed projects for the first cohort? |
| The embedding threshold is a guess | It gets tuned with the A/B data. **Open:** start with 50/50 or a smaller embedding group? |
| Messages queued offline are lost if the app is closed | Accepted for v1; persist the outbox later. |
| Whole-catalogue loading on the phone | Fine up to about 10,000 projects; server-side feeds are next. |
| The web UI is checked against the design on mock data only | **Open:** a signed-in pass against real data, and the remaining design pages (task drawer, responsive sizes). |
| Who may DM a founder before applying? | Today: only after applying, unless the founder is recruiting and writes first. **Open.** |
