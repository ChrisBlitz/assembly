# Assembly — Product Requirements (v4)

**Updated 23 December 2026** (status sections 14, 15 and Appendix A brought up to date after the production deploy; the product specification itself is unchanged except 8.20). v4 is the definitive product specification. It keeps everything in v3 (verbatim where it was still true, corrected where it was not) and adds what v3 lacked: the product philosophy, user journeys, feature specifications with acceptance criteria, edge cases, data lifecycle, privacy, accessibility, analytics, platform parity, an honest status vocabulary, a migration-by-migration status appendix, and a roadmap kept apart from launch requirements. v3 is archived unchanged as `docs/PRD_v3.md`. A second, requirement-style draft of v4 supplied by the owner on 20 December 2026 has been merged in: its requirement lists are kept (sections 3, 6, 8, 9, 10, 11, 12, 13, 15, 16, 17 and 18), but its statements about production state were out of date (it still said production runs through 037) and were replaced by the checked facts in section 1.

**How to read it.** Sections 0–4 say why and where we are. Section 5 lists every feature and its status (v3's list, kept, plus the gaps found in review and the 24-idea backlog in 5.17). Sections 6–12 say how each feature should behave and how we will know it is finished. Sections 13–16 cover infrastructure, launch, verification and risks. Section 17 is the roadmap. A statement marked **(to confirm)** was not checked against the code: it is a question, not a fact.

---

## 0. Product philosophy

> Assembly exists to turn individual ambition into completed, collaborative work.

Five principles decide every trade-off:

1. **Execution over networking.** Finding people to build with, and finishing, beats accumulating connections, followers or engagement.
2. **Commitment over casual participation.** Realistic availability, clear responsibilities, structured sprints and accountability.
3. **Proof over claims.** Builders demonstrate what they personally did through reviewed work, project history and verifiable evidence.
4. **Collaboration over competition.** Complementary skills forming teams, not individuals ranked against each other.
5. **Progress over activity.** Success is projects completed, skills demonstrated and meaningful contributions, not messages sent or time spent in the app.

**The Assembly outcome.** Every builder has a path from discovering an opportunity, to joining a team, contributing meaningful work, shipping a project and showcasing credible evidence of what they did. Every founder has the tools to turn an idea into a working team, coordinate execution and ship. Assembly should become a trusted place to find collaborators, build real products and hold a credible record of experience.

**Using the principles.** A feature that raises activity but not completed work (a feed, streaks, badges for logging in) fails principle 5. A feature that lets someone claim credit others cannot confirm fails principle 3.

---

## 1. Where we are right now

*Checked against the repository and the live projects on 19–20 December 2026.*

| | Status |
|---|---|
| **App** | Core loop built for iOS, Android and web (Expo SDK 58). The browser has its own interface (section 5.11); phones are unchanged. |
| **Backend** | 48 Supabase migrations. **Production has 038–048 applied**, confirmed by the read-only diagnostic (every migration reports APPLIED). Production was backed up to the owner's Mac first (the Free plan has no automatic backups). |
| **Preview environment** | A separate Supabase project (`assembly-preview`) built from scratch with all migrations. A read-only, definition-level diagnostic confirmed it matches the migrations: tables, columns, functions and their permissions, triggers, policies, constraints, enums, buckets, scheduled jobs, extensions, signed-out access. The three Edge Functions are deployed to it and refuse missing sign-in and wrong origins. |
| **Preview website** | Live on its own Vercel project, built from the checked preview build, which points only at the preview Supabase project. A real sign-up was tried there; the confirmation link needed the preview's redirect URLs set in the Supabase dashboard. |
| **Production website and functions** | **Not deployed.** Production still needs the Edge Functions, their secrets, GitHub sign-in, email, the embedding-sweep schedule, a domain and a Vercel project. |
| **Quality (automated)** | 258 unit, 232 component, 830 database checks (24 suites), 31 Edge Function checks (real functions, mocked Supabase API), 49 acceptance checks (mock), and 66 checks on a real PostgreSQL 16 (backup, restore, deploy scripts, the diagnostic, sample data). Lint is at its 32-error baseline. |
| **Quality (real accounts)** | Not yet. No full real-account run of apply, accept, sprint, check-in, review and ship on web or a phone. No real push delivery (needs an EAS build). No real traffic, so no A/B result. |

**Next steps, in order:**
1. Finish the preview: GitHub sign-in, email, embedding sweep, a live acceptance run with three real confirmed accounts, then the restore drill.
2. A two-person test (founder and teammate) through the whole loop on preview, web and phone.
3. A private beta of 5–10 people, then 20–50 students, with the A/B test collecting data.
4. Then production setup (section 14), only with the owner's explicit go-ahead at each step.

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

### 3.1 The three problems, and the loop in full
1. **Finding collaborators:** people struggle to find teammates with complementary abilities, compatible availability and real commitment.
2. **Actually finishing projects:** side projects are abandoned for lack of accountability, defined responsibilities, deadlines and structured execution.
3. **Proving experience:** résumés rely on self-reported experience; employers cannot tell genuine individual contributions from vague descriptions.

**The core loop in full:** Discover → Match → Apply → Join → Plan → Build → Review → Ship → Showcase. Every stage should lead naturally into the next.

| Stage | What happens |
|---|---|
| Discover | Find projects that match your interests |
| Match | See how your skills, experience and availability line up |
| Apply | Explain your interest and what you can contribute |
| Join | Become part of a team with defined responsibilities |
| Plan | Organise milestones, tasks and sprints |
| Build | Collaborate, communicate and complete meaningful work |
| Review | Establish accountability and acknowledge contributions |
| Ship | Publish the completed project and its deliverables |
| Showcase | Turn verified contributions into credible evidence |

**Primary differentiator:** Assembly connects finding collaborators with actually shipping products and proving individual contributions.

**Positioning (detail).** Assembly provides the layer that connects discovery, matchmaking, recruiting, team formation, sprint planning, accountability, contribution attribution, project completion and showcasing. GitHub, Discord, Slack and Figma stay one tap away on the project Launchpad.

### 3.2 Supported project types
Software applications; websites and web applications; mobile applications; AI and machine-learning projects; developer tools; SaaS products; open-source software; APIs and backend systems; data and software-engineering projects. Hardware is excluded from the current scope.

### 3.3 Roles and permissions
- **Global states:** authenticated user, unauthenticated visitor, restricted or blocked user, administrator (reports and moderation through admin tooling).
- **Project roles** (enforced in Postgres, as in 5.10): Outsider (reads permitted public project information), Applicant (submits and manages their own application; permitted founder communication), Member (workspace, assigned work, team communication), Owner (manages the project, recruits, runs sprints, ships).
- A user can own a project and be a member of another **(to confirm whether more than one owned project is allowed)**.
- **All permissions are enforced by the backend, never only hidden in the interface.**

### 3.4 Platform structure and navigation
Five primary areas: **Home, Discover, Build, Inbox, Profile**; plus Search, Notifications, Settings, My Progress and project-specific navigation.
- **Home** (personalised starting point): recommendations and "Seats for you", current project activity, application and team updates, next actions. It surfaces relevant opportunities, not an unfiltered feed; separates opportunities from existing commitments; links straight to the project, application, task or conversation; has useful empty states.
- **Discover:** project cards, match %, role compatibility, "why it fits", search and filters, saved and recently viewed, project details, similar projects, Demo Day. It must make it easy to see which projects are worth applying to.
- **Build:** the private workspace for projects you own or joined: overview, sprint, roadmap, task board, team, contributions, health, discussions, retrospectives, activity. Access follows membership and role.
- **Inbox:** direct messages and team discussions, unread indicators, read receipts, presence, history; personal and project conversations must be easy to tell apart.
- **Profile:** identity and building history: skills, experience, education, interests, location and time zone, languages, past, current and completed projects, portfolio and showcase, Verified Builder status. Public profile pages are a future expansion; access is signed-in only today.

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

**Activation and retention metrics (added in v4).** Defined in section 11; only two events are recorded so far, the rest are derived. The funnel is: onboarding completed → first application → first accepted teammate → first sprint started → first check-in → first contribution acknowledged → first project shipped.

---

## 5. Requirements and status

**Legend:** ✅ Built and tested · 🟡 Built and tested, needs setup or real-account confirmation · ⬜ Not started.

**Status words used throughout v4 (six).** They are kept apart on purpose, so a feature never looks finished before it is proven:

| Word | Meaning | Evidence |
|---|---|---|
| **Implemented** | The code exists. | It is in the repository. |
| **Tested** | It passed the relevant automated tests on mock data or a disposable database. | A named test suite. |
| **Production configured** | The migrations, secrets, integrations and deployments it needs are in place. | The deploy checks (section 14). |
| **Production verified** | Confirmed against the deployed backend with real accounts. | A recorded manual run. |
| **Not started** / **Proposed** | Not started: nothing exists. Proposed: a recommendation, not an existing capability. | |

A feature must never be described as production-ready merely because its code or migration file exists.

In v3 a ✅ sometimes meant "implemented and tested" and was read as "live". In v4 the ✅ means exactly that and nothing more. **Nothing is production verified** except the database structure (migrations 038–048); section 15 is the place to record the rest.

### 5.1 Accounts and onboarding
- ✅ Email sign-up and sign-in, password reset, delete account (section 9 says what deletion does).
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
- 🟡 **Sprint-ended reminder** for the founder (040, applied in production; not yet seen by a real founder).
- 🟡 **GitHub verification:** the server checks the work exists in the project's repo, was authored by the OAuth-proven account, was made after joining, and hasn't been claimed by anyone else. Per-member merged-PR and commit counts.

### 5.7 Team communication
- ✅ Team discussion with @mentions, task comments, update replies.
- 🟡 **Live:** Realtime delivery, optimistic sends, retries that can't post twice, reconnect with catch-up, polling only as a fallback.
- 🟡 **1:1 direct messages:** conversation list, unread counts, read receipts, offline queue, online presence. Who can message whom is enforced in the database.

### 5.8 Ship and showcase
- ✅ The founder ships with a link and a "what we built" note.
- ✅ **Showcase:** each person's acknowledged work, with who acknowledged it.
- 🟡 **Verified Builder badge:** 7+ days on the team and at least one linked contribution acknowledged by someone else. The 7-day rule is migration 038, now applied in production; no real account has earned the badge yet.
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
- ✅ **Client error log (048)** so failures in the field can be seen by an admin.
- 🟡 **Abuse limits (047):** per-person ceilings on messages, comments, updates and applications.
- ✅ Paged loading, so Supabase's 1,000-row limit no longer cuts data off.
- ✅ **Load test** at 3,000 users and 5,000 projects: every hot query takes 35 ms or less, and index use is asserted.


---

### 5.11 Web interface (browser only)
Built from the Concept C design (26 pages). Phones keep their existing screens; web screens are `.web.tsx` files, so native bundles contain none of this code.

- ✅ **Shell:** 68px icon rail (logo tile, search, Home, Discover, Inbox, Notifications, your teams), 232px contextual sub-sidebar (Discover or the current project), a 48px top bar with breadcrumb and per-page actions, and a ⌘K command palette.
- ✅ **Pages rebuilt to the design:** Home, Discover, Project page, Profile and portfolio, Notifications, Build (Overview, Board with By teammate / By status / List, Roadmap, Team, Contributions), Create project (5 stages: Idea, Vision, Team, Collaboration, Launch), Apply, Applicant review, Inbox (direct messages and team threads with an "About this thread" panel), Ship dialog and Showcase, Settings, and a six-step onboarding with an optional GitHub step.
- ✅ **Overlays:** dialogs, confirmations and toasts use the design's sizes, radii and scrim. Page changes fade in over about 0.26 s (none for people who ask for reduced motion).
- ✅ **Type rules:** serif only on onboarding, Apply and Create titles, project names and pitch, profile and applicant names and the Ship page. Everything else is Geist.
- ✅ **Web-only helpers:** per-day availability bars and Save draft (kept on the device) on Apply; draft suggestion panel for the first-week plan.
- ⚠️ **Known differences from the design:** Demo Day stays in the Discover sub-nav; the Project page keeps "How you'd fit", the facts table and Links; Settings is one scrolling form with a Save bar; team thread rows show the member count, not the last message; the Profile top bar has no public URL; push says it is phone-only. The Build task drawer and the responsive pages (1920, 1280, 1024, 768, 390) have not been re-checked against the design.
- 🟡 **Deploy:** a checked preview build is live on its own Vercel project (section 13). The production site is not deployed. Initial load is about 2.8 MB raw.
- ✅ **Fixed since v3:** the weekly-availability control in web onboarding is a real range slider (drag, click, arrow keys; it used to show "NaN h"); the desktop inbox no longer shows the redundant "Applications" card (the sidebar link carries the pending count).

### 5.12 Priority 1 builder and team intelligence
All of it is rules-based and computed from real records. No AI model and no API key. Migration 046 holds the tables; the logic is in `src/lib`.

| Feature | What it does | Status |
|---|---|---|
| **My progress** (`/progress`) | One page for your journey: current projects, open tasks, upcoming deadlines, application status, recent accomplishments, skills you have used, this week's counts, next-step suggestions | ✅ (reads existing tables) |
| **Project health** card (workspace) | On track / Worth a look / Needs attention from fixed rules over tasks, milestones, blockers, overdue work, reviews waiting and check-ins; each risk comes with the obvious next step; tasks finished per sprint | ✅ |
| **Team composition** (project page, owner) | Skills the team has, skills still missing, and builders who would fill the gap (weights: fills a missing skill 40, fits an open role 25, hours 15, working-day overlap 10, interest 10) | ✅ |
| **Sprint retrospectives** | Each member writes five short answers per sprint; the team adds action items, optionally assigned, for the next sprint | 🟡 migration 046 is applied in production; needs real-account confirmation |
| **Notification preferences** | Mute push by kind (messages, applications, team, sprints, updates). In-app notifications always arrive | 🟡 migration 046 is applied in production; needs real-account confirmation |
| **Availability** | Preferred collaboration hours and planned absences (up to 90 days) that only teammates can read | 🟡 migration 046 is applied in production; needs real-account confirmation (a teammates' absences card is not built yet) |

Security (checked by 24 database tests): own-row write only, teammates-only reads, guard triggers for immutable fields and length limits, no deletes on preferences.

### 5.13 Project lifecycle and gaps found in the v3 review
A review of v3 listed capabilities a complete product should have. Each was **checked against the code first**; only the real gaps are new work.

**Lifecycle (target).** Idea → Recruiting → Active → Shipped → Archived.

| State | Meaning | Who can move it | Today |
|---|---|---|---|
| Idea | Published, no sprint, roles open | Owner (creates it) | ✅ `stage = idea` |
| Recruiting | Has open roles and is accepting applications | Automatic: any unfilled role | ✅ implied by open roles (no separate field) |
| Active | A sprint is running | Owner starts the sprint (needs one accepted teammate); sprints run back to back | ✅ `sprint_started_at`; stage `building` |
| Shipped | Built and delivered with a link and a note | Owner only | ✅ `shipped_at`; stage `live` |
| Archived | Closed without shipping, or retired after shipping; hidden from Discover, kept for the team's records | Owner | ⬜ not built |

| Capability from the review | What exists (checked) | Gap | Status |
|---|---|---|---|
| Application tracking | Applications are Pending, Accepted or Declined; a pipeline stage and a scheduled intro exist; they expire after 48 h unless an interview is ahead; the applicant can withdraw; a "My progress" page lists them | One tracking view that also shows **withdrawn and expired** clearly **(to confirm)** | 🟡 |
| Team invitations | Only an optional Discord/Slack invite link on a project | Founder invites a suggested builder directly; the builder accepts or declines | ⬜ |
| Team capacity | Roles carry a filled flag; cards show "team of N" and open seats | A clear "recruiting / full" badge on the project | 🟡 |
| Bookmarks | Saved and recently viewed projects exist | Named shortlists | 🟡 |
| Draft recovery | Web Apply has Save draft, kept on the device | Drafts for Create and Apply that follow the user across devices | 🟡 |
| Member management | Owner can remove a member, reinstate someone, re-open a role, transfer the project; a member can leave | Changing a member's role title **(to confirm)** | 🟡 |
| Team activity feed | Project updates with replies, a timeline, a recent-activity card on Home | One chronological team feed of meaningful events | 🟡 |

### 5.14 The building experience (Priority 2)
Assembly's promise is finished projects, so the build tools get as much definition as matching.

- **Milestones with outcomes.** Each milestone has a stated outcome and tasks linked to it; it completes only because its tasks do (✅ today: milestones complete automatically; ⬜ an explicit outcome field **(to confirm)**). The founder sees progress toward the final deliverable.
- **Dependencies.** ✅ A milestone can depend on another (cycles are refused by the database, migration 018). ⬜ Task-to-task dependencies, with a blocked task naming what it waits on.
- **Accountability.** ✅ Member consistency, weekly check-in, project health, retrospectives. ⬜ Per-member summary: open tasks, missed deadlines, unresolved blockers; ⬜ a weekly team progress summary.
- **Completion requirements.** Today shipping needs a link and a "what we built" note. Target, encouraged and not blocking: what was built, the live demo or deployment, the repository, the technologies used, and what each teammate contributed. This feeds the case study in 5.15.

### 5.15 Portfolio as proof of work (Priority 2)
Assembly differs from a matching board by showing what each person personally did.

- ✅ Today: Showcase (acknowledged work and who acknowledged it), Verified Builder badge, profile and portfolio with past projects, GitHub stats, Demo Day.
- ⬜ **Project case studies:** problem, solution, technologies, demo, repository and per-person contributions.
- ⬜ **Contribution history:** one record of acknowledged tasks, milestones, GitHub activity and accomplishments.
- ⬜ **Public builder profile** (a shareable link): completed projects, verified contributions, skills, experience. Showcases are signed-in only today.
- ⬜ **Team attribution:** the page separates *what the team built* from *what this person contributed*. This is the most important requirement here.

### 5.16 Matching improvements (future; the current system stays)
The score in 5.2 is already deliberate. Next, in order:

1. **Match explanations** that also say what gap remains (✅ "Why it fits" and "How you'd fit" exist; the gap statement is new).
2. **Availability compatibility** from overlapping hours, not weekly hours alone (✅ working-day overlap already weighs 10 in team composition; collaboration hours exist from 046; using them in the main score is new).
3. **Collaboration compatibility** (✅ a communication preference exists on profiles and projects).
4. **Experience complementarity:** prefer people who add what the team lacks (✅ team composition is the start).
5. **Recommendation controls:** dismiss with a reason (⬜).
6. **Feedback loop** from applications, acceptances and completed projects (⬜; needs real data).

Rule: matching is never skill similarity alone. Five people with identical skills are not a better team than five with complementary ones.

### 5.17 Proposed feature backlog (24 ideas from the owner, 20 December 2026)
None of these is a launch requirement and none is started unless the Today column says so. Each was checked against the code once; "Today" is what exists, "Next step" is the smallest useful version. Priorities follow section 17: **P2** next after launch, **P3** later.

**A. Matching and discovery**

| # | Feature | Today | Next step | Priority |
|---|---|---|---|---|
| 1 | **Builder matching for founders**: recommend people to a founder from skills, experience, interests, availability and past contributions | 🟡 Team composition suggests builders who fill a missing skill or open role (5.12) | Show it as a ranked "suggested builders" list per open role, with the reason for each | P2 |
| 2 | **Personalised project recommendations** that learn from searches, saves, applications and past projects | 🟡 Ranking uses profile signals and saved/viewed; an embedding experiment is measured but not yet proven (8.12) | Add search and application history as signals once there is enough real data; keep it explainable | P3 |
| 3 | **Application compatibility** for founders: matched required skills, gaps, where support may be needed. Assists the decision; never rejects anyone | 🟡 Skill match and plain-language "would we work well together" observations exist, with no number | Show matched and missing required skills on the applicant page. Keep it a guide | P2 |
| 5 | **Team formation recommendations**: spot a missing role and suggest candidates | 🟡 Same as 1: skills still missing and builders who fit | Name the gap in words ("no backend yet") and link to suggested builders | P2 |
| 21 | **Saved builders and collections**: private bookmarks of people; named project collections | 🟡 Saved and recently viewed projects exist (5.13) | Saved builders; named shortlists. Private, with no follower counts | P2 |
| 22 | **Collaboration invitations**: a founder invites a specific builder with role and expectations; the builder accepts or declines without a full application | ⬜ (5.13) | New table and notification; accepting joins the role | P2 |

**B. Starting and running a project**

| # | Feature | Today | Next step | Priority |
|---|---|---|---|---|
| 4 | **Project templates and starter kits** with suggested milestones, tasks and roles | 🟡 Templates pre-fill the Create form (category, level, description) | Add suggested roles, milestones and starter tasks to each template | P2 |
| 6 | **Milestone timeline**: planned, completed and shipped on one visual line | 🟡 Milestones, due dates and a project timeline exist | A single visual timeline view | P2 |
| 8 | **AI Project Copilot**: break an idea into tasks, suggest milestones, summarise progress. Optional, supports the team and never replaces it | ⬜ Rules-based planning exists (roadmap plan, health); no AI model | See 8.21: rules-based first; needs a provider and key from the owner | P3 |
| 9 | **Technical documentation workspace**: architecture, API notes, setup, guidelines | ⬜ | Start with team-only pages in the workspace. A link to the repository or Notion is enough for the first version | P3 |
| 10 | **Project decision log**: dated record of decisions and the reasons | ⬜ Discussions and project updates exist but are not a decision record | A "decision" kind of entry (what, why, who, date), team-only | P2 |
| 12 | **Automated sprint summaries** at sprint end: done, unfinished, contributions, blockers | 🟡 Retrospectives and a sprint-end notice exist (migrations 040, 046) | Generate the summary from the records (no AI needed) and show it with the retrospective | P2 |
| 13 | **Project health alerts**: tell the team about overdue milestones, inactive members, unresolved blockers, repeatedly delayed tasks | 🟡 Health score and risks exist on the workspace | Notify the owner when a risk first appears; do not repeat daily | P2 |
| 23 | **Activity digest**: periodic personal summary | ⬜ | Weekly in-app summary first; email only after an email provider is chosen (section 14) | P3 |
| 24 | **External integrations**: Discord, Slack, Linear, Notion, GitHub | 🟡 GitHub verification; an optional Discord/Slack invite link on a project | One at a time, opt-in. Start with notifications to Slack or Discord | P3 |

**C. Proof of work and careers**

| # | Feature | Today | Next step | Priority |
|---|---|---|---|---|
| 7 | **Project demo and presentation pages**: screenshots, demo video, repository, stack, team, verified contributions | 🟡 Showcase and Demo Day exist; shipping takes a link and a note | Case-study page (see 5.15) | P2 |
| 11 | **Contribution analytics**: tasks, merged work, milestones and consistency over time. Never reduce a person to commit counts | 🟡 Contributions, GitHub verification and consistency exist | Per-person history page. Show several measures, never a single score | P3 |
| 14 | **Builder portfolio** collected automatically from shipped work | 🟡 Profile and portfolio with past projects and GitHub stats | Pull in shipped projects and acknowledged contributions without manual entry | P2 |
| 15 | **Verified skill evidence**: a skill backed by tasks, GitHub work or shipped projects | 🟡 Verified Builder badge and "skills you have used" on My progress | Show evidence next to each skill. Say "used in", never "proficient" | P3 |
| 16 | **Experience and growth tracker** over projects | ⬜ | Timeline of roles held across projects. Never claim proficiency from participation alone | P3 |
| 17 | **Public showcase URLs** for résumés and LinkedIn | ⬜ Showcases are signed-in only | Public page per shipped project, owner-controlled, with a visibility switch. Needs the privacy review in section 10 first | P2 |
| 18 | **Demo Day and launch events** | 🟡 Demo Day exists as a Discover section | Scheduled events with a showcase list and feedback | P3 |

**D. Trust and community**

| # | Feature | Today | Next step | Priority |
|---|---|---|---|---|
| 19 | **Peer reviews and feedback** after a ship or when someone leaves; private by default; protection against retaliation | ⬜ Contribution review and retrospectives exist, but not peer feedback | Structured private feedback, visible to the receiver only after both sides have written theirs, with no public ratings | P3 |
| 20 | **Reporting and moderation** with workflows and account restrictions | 🟡 Report and block exist; admins review reports in Supabase | Admin queue, reasons, outcomes, temporary restrictions and an appeal path before opening beyond the first cohort | **P2 (do before growth)** |

**Rules for all of the above.**
- Nothing here may rank people by popularity or engagement; Assembly is not a follower network (section 0).
- Anything computed (compatibility, health, summaries, analytics) shows its reasons and is a guide for a person, never an automatic decision about membership or contribution.
- AI features (2, 8, any generated summary) are labelled as generated, editable, kept apart from verified records, and send no private team data to an outside provider without authorisation.
- Features that make something public (17, 14 if shared, 7) need the owner's switch and a privacy review first.
- Each feature gets acceptance criteria in section 8 before it is built.

**Suggested order after launch:** 20 (moderation) → 22 and 3 (invitations, applicant compatibility) → 4, 6, 12, 13 (templates, timeline, summaries, health alerts) → 7, 14, 17 (case studies, portfolio, public URLs) → everything marked P3.

---

---

### 5.18 Owner's priority list: six features (20 December 2026)
The owner ranked six features by impact. Each was checked against sections 5.6, 5.12–5.16 and 5.17 before being listed. Nothing here is built as a whole; "Exists today" is only what the code already does.

| Priority | Feature | Why (owner) | Exists today | Gap | Status |
|---|---|---|---|---|---|
| 1 | **Verified Builder Passport**: a portable, shareable record of verified work that goes beyond a single project | Makes Assembly useful beyond an individual project | Verified Builder badge; profile and portfolio; GitHub verification (5.6, 8.6) | One portable record across projects, with a public link and each entry linked to evidence | ⬜ Not started |
| 2 | **Individual Contribution History** | Builds trust and credibility | Contributions with acknowledgement and an append-only review history (8.6); GitHub PR and commit counts | One chronological record per person: tasks, milestones, acknowledged contributions, GitHub activity | 🟡 Partly (5.15) |
| 3 | **Team Compatibility Insights** | Improves the quality of team formation | Team composition, "would we work well together" observations, collaboration hours (5.12, 5.16) | Explain why a set of people fits as a team, not only pairs; keep it a guide, never a score | 🟡 Partly |
| 4 | **Reliability Signals** | Addresses a major collaboration problem | Consistency (On track, Needs a nudge, Gone quiet), weekly check-ins, project health (5.6, 5.12) | Signal of follow-through over time, shown to teammates and the founder; no public score; never a popularity measure | 🟡 Partly |
| 5 | **Project Continuity** | Helps teams actually finish projects | Sprints, roadmap, sprint-end notice, retrospectives, project health (5.6, 5.12) | Clear handover when a member leaves, an owner-change path, and a continuity check before a project is archived | 🟡 Partly; archiving not built (5.13) |
| 6 | **Verified Project Milestones** | Makes shipped work more meaningful | Milestones complete from tasks; project timeline; shipping with link and note (5.14) | Milestones tied to evidence (a link, a demo or a merged change) that a teammate acknowledges | 🟡 Partly |

**Rules for all six.** Each one is a guide for people, never an automatic decision about membership. No feature may rank people by popularity or followers (section 0). Anything shown publicly (1, 2) needs the owner's switch and a privacy review (section 10) first. Each needs acceptance criteria in section 8 before it is built.

**Suggested order.** Build 5 and 6 on the existing sprint and milestone records first, since they reuse what exists. Then 2 and 4, which need the contribution history. Then 1, which depends on 2 and needs the privacy review. Then 3, which needs real team data.

---

## 6. Design principles and accessibility

- **One palette** (`src/theme/index.ts`): warm off-white background, white cards, near-black ink. Secondary text meets 4.5:1 contrast. The tokens are ready for dark mode, which isn't turned on yet.
- **Orange means matching:** only the match % and role chips that fit your skills. Statuses are soft tints: Shipped green, Building amber, Idea gray.
- **Accessibility:** text at least 12pt, touch targets at least 44pt, monospace only for small metadata.
- **Say it once, plainly:** no alarm words ("Last activity 12 days ago", not "INACTIVE").

**Accessibility requirements (added in v4).**
- Every control works from the keyboard on web (Tab, Enter, Space, arrow keys on sliders); focus is visible.
- Every icon-only button and every custom control has an accessibility label (the hours slider is a labelled range input).
- Text contrast is at least 4.5:1; touch targets at least 44 pt; text at least 12 pt.
- Motion respects "reduce motion".
- Layouts hold at 1920, 1280, 1024, 768 and 390 px. **These five sizes have not been re-checked** (section 15).
- A screen-reader pass of onboarding, Apply and the workspace has not been done.

**Design system and UX consistency (detail from the owner's draft).**
- Warm off-white background, white cards, near-black text, shared colour tokens, Geist type, soft status colours. **Orange stays reserved for matching and compatibility**; it must not become a generic accent.
- All platforms give the same underlying functionality (platform UI may differ, product rules may not): consistent terminology, project and application states and permissions; predictable navigation; clear loading states, useful empty states, clear errors; confirmation before destructive actions; immediate feedback for successful actions.
- Accessibility additions: accessible form validation; status never conveyed by colour alone; status colours must meet contrast.

---

## 7. User journeys

**Builder.**
1. Opens the site, signs up with email, confirms it from the email link, and signs in.
2. Onboarding: skills, experience, weekly hours, interests, optional GitHub; sees starter matches with reasons.
3. Home shows "Seats for you" with a match %; Discover filters and searches.
4. Opens a project, reads the pitch, plan, team and "how you'd fit".
5. Applies: why, what they would contribute, honest hours, and a first-week plan (≤100 words).
6. Waits up to 48 hours; gets a notification on accept or decline; can withdraw.
7. When accepted, joins the workspace: sees the roadmap, takes tasks, posts check-ins every week, discusses with the team.
8. Adds evidence to completed work; a teammate acknowledges it; after 7 days on the team the Verified Builder badge can be earned.
9. The founder ships; the builder's acknowledged work appears on the Showcase and their profile.

**Founder.**
1. Signs up and onboards the same way.
2. Create wizard: Details → Roles (1–4) → Roadmap (suggested, editable) → Review and publish.
3. Applications arrive with hours versus the role, track record and team fit; the founder answers within 48 hours (else they expire).
4. Accepts a teammate; can start the first sprint (needs at least one accepted teammate; up to 30 days).
5. Runs the sprint: board, weekly check-ins, "needs a nudge" and "gone quiet" signals, project health, blockers.
6. Ends the sprint; the next one requires a short review; each member writes a retrospective.
7. Ships with a link and a note; the team's acknowledged work becomes the Showcase.

**Success for each journey** is measured by the funnel in section 11, not by time in the app.

---

## 8. Feature specifications and acceptance criteria

A feature is **finished** only when every criterion below holds and has been recorded under section 15. "Real" means a real account against a deployed backend. Where a test already proves a criterion, it is named.

### 8.1 Accounts and onboarding
- *Permissions:* anyone can sign up; only the owner of a profile edits it.
- *Acceptance:* sign-up requires a confirmed email before sign-in works (the preview health check reads "email confirmation required"); the confirmation link returns to the site, not to localhost; password reset works; onboarding saves skills, experience, hours (1–30 on the slider) and interests; the hours control never shows a non-number; deleting an account follows section 9.

### 8.2 Discover, matching and search
- *Inputs:* profile skills, interests, hours, experience; project roles, stack, hours.
- *Acceptance:* the same profile and project always give the same %; joinable projects rank above others, then by %; filters narrow the list; a search with one typo still finds the project; with embeddings on, the variant is assigned once and stays; impressions and opens are recorded once per project, place and day. *Tested by* the database suites and the 5,000-project load test; *not real.*

### 8.3 Apply
- *Permissions:* signed-in, not the owner, not already a member, not blocked.
- *Acceptance:* needs a first-week plan (≤100 words) and hours between 1 and 80; you cannot apply twice to the same role **(to confirm)**; ten applications an hour is the ceiling (047); the founder sees hours versus the role; the application expires after 48 hours unless an interview is scheduled ahead; the applicant can withdraw; accepting fills the role and adds the member; declining and expiring notify the applicant **(to confirm which of these send a notification)**.

### 8.4 Sprint workspace
- *Permissions:* team members work; only the owner starts a sprint, accepts, reinstates and ships.
- *Acceptance:* a sprint cannot start with fewer than two members; its length is the proposed 7–30 days, else 30; a second sprint needs a review of the first; tasks move To Do → In Progress → In Review → Done and can be blocked; a milestone completes when its tasks do; non-members cannot read or write any of it. *Tested by* the sprint, roadmap and security suites.

### 8.5 Weekly check-in
- *Acceptance:* due Sunday 12:00 UTC; "Completed" requires a link, the evidence type and "my part"; "Blocked" requires a help request of at most 200 characters; consistency shows On track, Needs a nudge or Gone quiet; the founder can reinstate a member or re-open their role.

### 8.6 Contribution review and proof
- *Acceptance:* only a teammate who is not the author can Acknowledge or Ask to clarify; every step is appended to a history that cannot be edited; the badge needs 7+ days on the team and one contribution acknowledged by someone else; when GitHub verification is on, the work must exist in the project's repo, be authored by the OAuth-proven account, be made after joining, and not be claimed by anyone else.

### 8.7 Messaging (team and direct)
- *Acceptance:* a message arrives in real time; unread counts update and clear on reading; a failed send can be retried and **never posts twice**; after a dropped connection the missed messages are fetched; a person outside the conversation cannot read it; who may message whom is enforced in the database; sending is rate limited (047). *Known limit:* a message queued offline is lost if the app is closed first. *Tested by* the messaging checks; *not real.*

### 8.8 Notifications
- *Acceptance:* every key event creates an in-app notification with a deep link; push goes out from the database to Expo and can be muted by kind (messages, applications, team, sprints, updates) while in-app notifications always arrive. **Push delivery is not verified** until a real EAS build receives one.

### 8.9 Ship and showcase
- *Acceptance:* only the owner ships; shipping needs a link and a note; a shipped project shows "Shipped N days ago"; the Showcase lists each person's acknowledged work and who acknowledged it; it is visible to signed-in users until the public link exists.

### 8.10 Discovery, ranking and explanations (requirements)
- **Cards** show: name, description, status, required roles, available seats, technologies, match %, the compatibility explanation, and whether applications are open. They carry the information needed to decide whether to look or apply.
- **Ranking** (joinable first, then %, then activity and history): respects application availability; never recommends a project that cannot take more members; keeps role availability distinct from compatibility; stays deterministic for equal inputs; preserves the experiment assignment.
- The % is a **compatibility estimate, not a probability** of being accepted or of finishing.
- **Explanations** reflect real signals and never claim a skill match that does not exist ("matches your Python and React skills", "a weekly commitment close to yours", "an open role matching your experience").
- **Filters** by technology, skill and project attributes, in combination, respecting visibility and joinability; a useful empty state when nothing matches. *The exact list of filter fields is kept in the implementation, not here.*
- **Saved and recently viewed:** saving updates the screen at once, persists across sessions, avoids duplicate entries, and handles deleted or inaccessible projects gracefully.

### 8.11 Search (requirements)
- Today: on-device search (prefix, accent-insensitive, one typo) as the fallback, and 🟡 server search (weighted full-text, pg_trgm typo tolerance, unaccent, filters, paging, indexed).
- Handles partial queries and common misspellings; respects visibility and permissions; paging neither repeats nor skips results; an empty query does not run an expensive search; a server failure falls back gracefully.
- Future (not implemented until verified): search people and builders, projects by technology, public showcases, specific open roles, natural-language discovery.

### 8.12 Embeddings and the recommendation experiment (requirements)
- Embeddings (384-dimensional gte-small, via the `embed` function) are generated and maintained for profiles and projects, recomputed when source content changes, retried on failure, and never trusted when stale. The non-embedding path stays as the fallback. Only the text needed is sent to the embedding model.
- The experiment records impressions (once per user, project, place and day), opens, rank and shown %, and each application's source; the 50/50 split is assigned by the server and stays stable. Distinguish missing data from zero activity, define exposure and eligibility, watch sample size and uncertainty, and **declare no winner on too little data**. Reports: `recommendation_report()` and `recommendation_lift()`.

### 8.13 Project creation, page and updates (requirements)
- **Create wizard** (Details → Roles → Roadmap → Review and publish): details are name, pitch, objectives, V1 scope, technologies; 1 to 4 roles, each with title, skills, experience, expected contribution, weekly hours and seats **(exact stored fields to be checked against the schema)**; the suggested roadmap is editable and must not silently create unrealistic commitments; publishing validates required details and cannot publish an incomplete project.
- **Lifecycle:** a *Draft* state is proposed (not discoverable until published). *At risk* is a **health** reading, not a lifecycle state; the two are kept apart. Transitions, who may make them and reopening rules must be confirmed before implementing (5.13).
- **Project page** shows pitch, V1 scope, roadmap, open roles, team, updates and replies, timeline, health, similar projects, links and "how you'd fit"; says whether applications are open; shows role availability, relevant team information and real progress; never exposes private team discussion or applicant information.
- **Updates:** founders and permitted members post; author permissions enforced; history preserved; notifications delivered; team-only updates hidden from outsiders.
- **Team capacity:** track role capacity, accepted members and remaining seats; refuse an acceptance when the role is full; handle simultaneous acceptances safely; update Discover and the project page when seats change. *Check against the database constraints before adding anything.*

### 8.14 Applications (requirements)
- **Lifecycle:** Pending, Accepted, Rejected (Declined in the database), Withdrawn, Expired, handled the same way across the app, backend and notifications. Only authorised founders decide; an application cannot be accepted twice; an expired one cannot be accepted; a decision updates seat capacity; the applicant is notified; a rejected applicant gets no access to private team resources; a withdrawal keeps its history.
- **Apply form:** validates required answers, shows role expectations and project context, prevents duplicate active applications and applying to unavailable roles **(to confirm)**, keeps history, and states the submission status clearly.
- **Drafts:** today a web-only Save draft on the device. Future: drafts that follow the person across devices, restore after interruptions, show an explicit save state, and cope with role requirements changing under an old draft.
- **Founder review** compares hours with the role, track record, skills and experience, team fit, the answers and the first-week plan, so candidates can be compared against the role's real needs.
- **Recruiting communication:** applicants can message the founder under the permission rules. Future: structured follow-up questions, application status history, reasons for a decision where given.
- **Team invitations (proposed, not built):** an invitation names the project and role; the builder accepts or declines; invitations expire; only founders issue them; capacity is checked on acceptance; they never bypass membership or security rules; duplicates are prevented.

### 8.15 Sprints, tasks and check-ins (requirements)
- **Sprints:** ≤30 days, back to back, a short review before the next; the header shows sprint number, day and roadmap week. Only the owner administers; members see the current sprint; dates are valid; a new sprint never silently erases unfinished work; the review informs the next sprint; history is preserved.
- **Roadmap:** milestones are meaningful outcomes, tasks are actionable work; tasks have owners and due dates; milestones reflect task completion; authorised people can edit.
- **Task board:** To Do, In Progress, In Review, Done, Blocked; views By teammate, By status, List; fields title, description, status, owner, due date, milestone, blocked state. Only permitted users edit; views stay consistent; finished work stays traceable; invalid transitions are rejected; blocked work is visible to the team.
- **Task dependencies (proposed):** a task can depend on another; blocked dependencies and upstream work are visible; cycles are refused; completing a prerequisite updates the dependants. (Milestone dependencies already exist.)
- **Check-ins:** Sunday 12:00 UTC; records belong to the right member and project; a missed check-in is not proof of inactivity; team members get reminders.
- **Member consistency:** classifications are explainable, never rest on one missed interaction, and should in time take planned absences into account; members have a clear path to report blockers.
- **Retrospectives:** five short answers per member per sprint, tied to the sprint, visible to the team only, action items assignable, history kept and available later. Sprint-end reminder to the founder (040).

### 8.16 Contributions and GitHub verification (requirements)
- A contribution is attributable to a member, linked to the right project, carries a description of the person's own part, and keeps its evidence. Nobody can change attribution or review outcomes by hand.
- **Review:** self-acknowledgement is refused; only eligible teammates review; the history is never silently overwritten; a clarification request is visible to the contributor; outcomes are traceable; backend rules protect attribution and verdicts.
- **GitHub verification** supplements and never replaces teammate review. It needs: a repository linked to the project; the right OAuth-proven GitHub identity; evidence from that repository; work after joining and authored by the connected account; no double claims. **A failed GitHub request must never produce a false verification.** States: unverified, pending, verified, failed (where supported).
- **GitHub sign-in:** connect and disconnect; store the provider identity securely; a typed username is never equivalent to OAuth; handle revoked authorisation and expired or invalid tokens; require the right authorisation before verifying. Identity verification is separate from verifying a contribution.
- **History** of submitted work, evidence, reviewer, acknowledgement, clarification and GitHub results is the foundation of the showcase.
- **Verified Builder** must not imply that Assembly has certified every aspect of someone's technical ability.

### 8.17 Messaging, presence and notifications (requirements)
- Team discussion: @mentions, task comments, update replies; restricted to authorised members; mentions notify the right people; history kept; removed members lose access.
- **Direct messages:** one-to-one, list, unread counts, read receipts, offline queue, presence; database-enforced eligibility: applicants may message the founder under the application rules; team members use permitted team communication; the founder may start a conversation under the recruiting exception. **The exact eligibility matrix is backend policy and is still an open question (section 16).**
- **Realtime:** persist before calling a message delivered; reconcile client and server state; tell failed sends from successful ones; fetch missed messages on reconnect; a retry never makes a duplicate; ordering is consistent; subscriptions never expose a conversation to the wrong person.
- **Offline:** a queued message is lost if the app closes (known limit). Future: persist the outgoing queue, restore it after a restart, retry safely, and show pending, sent and failed.
- **Presence and read receipts** must not expose unnecessary activity; reconnects update presence; read state belongs to the right person and conversation.
- **Notifications:** in-app filters All, Unread, Messages with deep links; categories applications, decisions, messages, mentions, team, sprints, contribution reviews, updates. Push (Expo, from database events): correct device-token association, proper permissions, no duplicates from retried events, deep links reach the right place, invalid tokens handled. **Preferences** (messages, applications, team, sprints, updates) persist, only the owner changes them, apply across devices, and in-app notifications always arrive.

### 8.18 Progress, health, composition and availability (requirements)
- **My progress** (`/progress`): current projects, open tasks, deadlines, application status, accomplishments, skills used, weekly counts, next steps; from real records, shown only to people authorised to see them; suggestions actionable; an empty state explains how to start.
- **Project health** (On track, Worth a look, Needs attention) over tasks, milestones, blockers, overdue work, pending reviews and check-ins, each risk with a next step and tasks finished per sprint; indicators are explainable, never contradict each other across views, never treat missing data as failure, and never replace the founder's judgement.
- **Team composition** (weights 40 missing skill, 25 open-role fit, 15 hours, 10 working-day overlap, 10 interest) helps a founder see whether the team has the skills to finish.
- **Availability:** collaboration hours and planned absences (up to 90 days), teammates-only; the person controls them; never shown to outsiders; planned absences should in time inform compatibility and scheduling; availability is not a guarantee of attendance. The teammates' absences card is not built.

### 8.19 Ship, showcase and portfolio (requirements)
- **Shipping:** only an authorised founder; meaningful completion information; the final state is preserved; the event is recorded; the status updates; the project reaches the relevant showcases; participants are notified.
- **Showcase** distinguishes the team's overall accomplishment from each person's contribution, and acknowledged from GitHub-verified evidence.
- **Public portfolio (proposed):** user-controlled public visibility; a public handle and URL; privacy controls and per-project visibility; no private messages, team-only or application information; the ability to turn it off; verified and self-reported information clearly distinguished.
- **Project case study (proposed):** overview, problem, solution, technologies, demo, repository, team, individual contributions, evidence and acknowledgements, a development timeline, challenges and lessons.
- **Handles (proposed):** choose a unique handle in onboarding (today they are generated), validated for uniqueness and characters, changeable, and used for public URLs.

### 8.20 Accounts, sign-in and onboarding (requirements)
- Validate required fields; handle duplicate emails; show useful authentication errors; keep sessions secure and handle expiry; protect signed-in routes; support sign-out; never expose account information to unauthorised people.
- Sign-in options: email and password always; **Google and GitHub** buttons appear only when that provider is switched on in Supabase (the app reads the project's public settings, so a provider that is off never shows a button that could fail). A GitHub sign-in is recorded as a proven GitHub account. Linking by the same verified email is Supabase's behaviour, so Confirm email stays ON.
- Onboarding collects skills, experience, weekly availability, interests and an optional GitHub connection, then shows starter recommendations. The essential profile can be finished without GitHub; it explains why each item is asked; everything can be changed later; nothing unnecessary is required; progress is kept where supported.

### 8.21 AI Project Copilot (future; rules-based versions come first)
- Idea development (structure the description, define the problem, suggest users, scope and technologies), planning (milestones, tasks, roles, dependencies, complexity), building help (progress summaries, recurring blockers, next steps, retrospective help, team-update summaries), and matching explanations (why it fits, missing skills, complementary strengths).
- **Safety:** suggestions are editable; AI never makes consequential membership or contribution decisions; it never fabricates verification; private team information is not sent to an outside provider without authorisation; people can always tell a generated suggestion from a verified record.
- Needs a provider and key from the owner.

---

## 9. Edge cases and data lifecycle

**Edge cases.**

| Situation | Required behaviour | Status |
|---|---|---|
| No matches, no projects, empty inbox | A calm empty state with one next step; never a blank page | ✅ (desktop inbox card removed on purpose) |
| Network error | A readable message with Retry; never a raw error | ✅ |
| Application older than 48 h | Expires automatically; the applicant is told; an interview ahead keeps it open | ✅ tested |
| Founder inactive | Project shows At risk, then Inactive; the sprint-ended reminder goes to the founder | 🟡 needs 040 (applied in production) |
| Member goes quiet | Flagged to the founder; can be reinstated or the role re-opened | ✅ |
| GitHub account disconnected | Past acknowledged work stays; new verification is unavailable until reconnected **(to confirm)** | ⬜ |
| User blocked or reported | Blocking and reporting exist; admins review reports; exactly what a block prevents **(to confirm)** | 🟡 |
| Sending a message twice (double tap, retry) | One message | ✅ tested |
| Offline, then app closed | Queued message is lost | Known limit |
| GitHub: forks, renamed or deleted repositories, deleted evidence, revoked OAuth access | Verification must fail closed (never a false "verified"); earlier acknowledged work stays | ⬜ to design and test |
| Notification retries, invalid device tokens | No duplicate delivery; invalid tokens dropped | 🟡 needs a real build |

**What happens when an account is deleted** (`delete_my_account`):
- Projects the person owns go to the longest-standing teammate; a project with no other member is deleted.
- Their avatar and cover images are removed (best effort).
- The sign-in account is deleted; rows tied to it are removed by the database's cascading rules. **(to confirm per table, in a data-retention review: contributions others acknowledged, messages in other people's conversations, showcase entries.)**
- Not built: a grace period, a data export, or anonymising instead of deleting.

**Account deletion: the full lifecycle to document** (the policy still needs the owner's decision). It must cover the sign-in account, profile, OAuth connections, personal messages, project memberships, contribution records, project ownership, notifications and public showcases. **Deletion must not silently destroy another person's legitimate project history or expose personal information;** the exact retention and anonymisation rules need a deliberate policy.

**Administrative operations to document:** reviewing reports; handling abusive users; investigating suspicious contributions; handling compromised GitHub connections; correcting platform data; auditing privileged actions. Admin access must be restricted and auditable.

---

## 10. Privacy: what is visible to whom

| Data | Signed out | Any signed-in user | Team | Owner | Only the person |
|---|---|---|---|---|---|
| Profiles | **No** (verified by the diagnostic) | Yes | | | edits |
| Project information (pitch, roles, team) | per database rules **(to confirm which tables)** | Yes | | | |
| Showcases | No | Yes | | | |
| Workspace: tasks, roadmap, check-ins, retrospectives | No | No | Yes | Yes | |
| Team discussion and comments | No | No | Yes | Yes | |
| Planned absences and collaboration hours | No | No | Yes (teammates only) | | edits |
| Direct messages | No | No | | | the two people |
| Applications | No | No | | applicant and owner | |
| Notification preferences | No | No | | | Yes |
| Reports and the client error log | No | No | | | admins only |

Row Level Security is on every table; the diagnostic tries to read 12 private tables as a signed-out visitor and expects no rows.

**Privacy requirements still to formalise:** which profile fields are public; which project information outsiders see; applications private to their participants; team conversations restricted; planned absences protected; OAuth credentials protected; no secrets in logs; clear account-deletion behaviour; retention and deletion rules for contributions and project records. **Report and block:** reports keep appropriate evidence and never reveal the reporter; blocking is enforced consistently; admin actions are restricted. **Abuse limits (047):** enforced on the server, with useful feedback, and not bypassable by changing the client.

---

## 11. Analytics

- **Activation funnel:** onboarding completed → first application → first accepted teammate → first sprint started → first check-in → first acknowledged contribution → first shipped project. *Today:* `onboarding_completed` and `first_project_viewed` are recorded once per person; the others are derived from existing records (applications, memberships, finished tasks).
- **Retention:** people with a check-in or finished task in week 2 and week 4 after joining a team.
- **Completion:** projects still Active after 4 weeks; projects shipped within 60 days of the first sprint.
- **Conversion:** impressions → opens → applications → accepted (from 041).
- **Experiment rule:** do not declare a winner without a pre-set minimum sample and success criterion. Suggested: at least 200 impressions per arm and a lift in application rate whose interval excludes zero. **(to confirm with the owner)**
- **Quality:** field errors from the client error log (048).

**Measurement areas (from the owner's draft).**
- *Acquisition and activation:* accounts, onboarding completion, profile completion, first project view, first saved project, first application.
- *Matching:* impressions, opens, application conversion, recommendation source, match-score distribution, experiment performance.
- *Recruiting:* applications submitted, accepted, rejected and expired; founder response time; time to fill a role.
- *Engagement:* active project members, weekly check-in completion, task completion, sprint participation, team communication, retrospective completion.
- *Shipping:* projects entering active development, projects shipped, time from first sprint to shipping, completion rate, projects still active after four weeks.
- *Proof of work:* contributions submitted, acknowledged and needing clarification, GitHub-verified contributions, Verified Builder eligibility, showcase sharing.

**North Star metric:** the number of meaningful, acknowledged contributions made by builders toward shipped projects. It reflects Assembly's purpose better than registrations, messages or time in the app (principle 5).

---

## 12. Platform parity

| Area | Web | iOS | Android |
|---|---|---|---|
| Discover, apply, workspace, messaging, profile | Own browser interface | Existing screens | Existing screens |
| Push notifications | No ("phone only") | Needs a real EAS build to verify | Needs a real EAS build to verify |
| GitHub sign-in | Redirect returns to the site | Returns to the app (`assembly://github-linked`) | Same |
| Save draft on Apply | On the device | **(to confirm)** | **(to confirm)** |
| Command palette (⌘K) | Yes | No | No |
| Responsive pages (1920, 1280, 1024, 768, 390) | **Not re-checked** | n/a | n/a |

Web screens are `.web.tsx` files, so the phone bundles contain none of that code.

**Web interface detail.** Separate browser interface from the Concept C design; phones unchanged. Shell: 68 px icon rail (logo, search, Home, Discover, Inbox, Notifications, your teams), 232 px contextual sub-sidebar, 48 px top bar with breadcrumb and page actions, ⌘K command palette. Pages: Home, Discover, Project, Profile and portfolio, Notifications, Build (overview, board, roadmap, team, contributions), Create, Apply, Applicant review, Inbox (direct and team), Ship dialog, Showcase, Settings, Onboarding. Interactions: dialogs, confirmations, toasts, scrims, 0.26 s page fades (none with reduced motion), keyboard navigation. Type: serif for selected editorial and identity titles, Geist for content, monospace for small metadata. The retrospective sits on the workspace overview, not its own sub-nav page.

**Responsive QA must cover:** navigation, sidebars, project cards, task board, task drawer, dialogs, forms, inbox, profile, tables and lists, at 1920, 1280, 1024, 768 and 390 px, with no horizontal overflow and no inaccessible control.

**Web deployment requirements:** the right environment variables; secure sign-in redirects; correct deep links; single-page route handling; production Supabase connectivity; appropriate caching; error handling; verification with real accounts.

---
## 13. Architecture and environments

- **App:** Expo SDK 58, React Native 0.88, TypeScript, Expo Router, NativeWind, TanStack Query. Web-only code lives in `.web.ts(x)` files with native stubs of the same name; web tokens are in `src/theme/webTokens.web.ts`.
- **Backend:** Supabase.
  - Every business rule lives in Postgres: RLS, SECURITY DEFINER RPCs and guard triggers.
  - Realtime for chat and presence; pg_cron for expiry and reminders; pg_net for push.
  - pgvector, pg_trgm and unaccent.
- **Edge Functions:** `embed` (gte-small), `github-verify`, `github-activity`. `embed` authenticates its own callers (a signed-in user or the sweep secret), so it does not depend on the API-key format.
- **Tests:** an in-memory copy of Postgres runs the real migrations as simulated users with RLS applied; Node unit tests; Jest component tests; Deno tests for the functions; a real PostgreSQL 16 test for the deploy, backup and diagnostic scripts.

**Two environments, one codebase.** The same code is built for *preview* or *production*; only the settings differ.

| | Preview | Production |
|---|---|---|
| Supabase project | `assembly-preview`, built from scratch, holds test data (demo people, a sample project) | The existing project, real users' data (none yet) |
| Website | A separate Vercel project, from the checked preview build | Not yet created |
| Edge Functions and secrets | Deployed and set | Not yet |
| Changes that need their own step | Database migrations, function deploys | The same, each with a confirmation code |

**Deployment safety (in `scripts/deploy/`).** Every script needs an explicit `--env preview|production`; changes need `--apply`; production also needs `--confirm-production <project ref>`; a database address must name the chosen project and never the other; the database password is asked for, hidden, and never written to a file or a command line. Scripts: `preflight`, `migrate` (`--full` only on a fresh preview), `diagnose` (read-only, compares every definition with the migrations), `functions`, `health`, `build-web` (refuses a bundle that mentions the other project or holds a secret), `stage-vercel`, `seed-preview` (preview only), plus `scripts/backup` (backup, verify, restore).

**Free plan.** The Supabase Free plan has no automatic backups. A tested backup and restore tooling (`scripts/backup`, `docs/RECOVERY.md`) replaces them; a production backup exists on the owner's Mac and contains personal data.

**Preview website pitfalls (learned).** Uploading a built folder with the Vercel CLI silently skips any folder named `node_modules`, and Expo keeps its fonts there; `stage-vercel.mjs` renames it to `assets/vendor`. The preview also revalidates its files on every load, because files are rewritten after Expo names them.

**Technical detail.**
- **Frontend stack:** Expo SDK 58, React Native 0.88, React 19.3, TypeScript, Expo Router, NativeWind 4, Geist, Reanimated 4, TanStack Query, the Supabase client. Native builds must never accidentally include browser-only code.
- **Backend responsibilities:** authentication, data, authorisation, business rules, RPCs, guard triggers, Realtime, scheduled workflows, push triggers. Technologies: PostgreSQL, RLS, SECURITY DEFINER functions, pgvector, pg_trgm, unaccent, pg_cron, pg_net.
- **Edge Function requirements:** authenticate callers; validate input; enforce authorisation; handle external failures; never leak credentials; return predictable errors; be safe against duplicate execution.
- **Migrations:** maintain the appendix (number, purpose, tables, functions, triggers and policies, dependencies, deployment and verification status, rollback). Migration files being present never means production has applied them: always check with the diagnostic.
- **Data integrity:** foreign keys, uniqueness, atomic membership and application transitions, protected attribution and review history, consistent timestamps, safe concurrent updates, indexes, paging, no business rules left to the client.
- **Performance:** load-tested at 3,000 users and 5,000 projects (hot queries ≤35 ms, index use asserted). Next: measure production, watch slow queries, stop loading the whole catalogue (the phone approach is fine to about 10,000 projects), add server-side ranking and feeds, and optimise large workspaces and conversation histories.
- **External services:** Supabase (auth, Postgres, RLS, functions, Realtime, storage, scheduled jobs), GitHub (OAuth, verification, activity), Expo (builds, push), Vercel (static web hosting and routing). Future: Slack, Linear, Notion, calendars. Integrations follow least privilege and expose no unnecessary project information.

---

## 14. Launch checklist

**Database and backend**
- [x] Production backed up first; migrations 038, then 039 on its own, then 040 through 048 applied in production (read-only diagnostic: all APPLIED).
- [x] A separate preview project built from scratch and verified against the migrations.
- [x] The three Edge Functions deployed to **preview** and checked (no sign-in refused, allowed origin accepted, other origins refused).
- [x] Production migrations **049, 050 and 051** applied (049 by the owner; 050 and 051 on 23 December, each tested locally and on preview first and verified on production read-only). Production migrations are now 038 to 051.
- [ ] Deploy `embed`, `github-verify` and `github-activity` to **production**; set `ALLOWED_ORIGINS`, `EMBED_SWEEP_SECRET`, `GITHUB_TOKEN`; never set `ALLOW_LOCALHOST` there.
- [ ] Schedule the embedding sweep (pg_cron, every 10 minutes) with the secret stored in Vault.
- [x] Preview: GitHub and Google providers enabled and used. **Production: providers still OFF.** The web app now also offers "Continue with GitHub" (sign-in code deployed to production but hidden until the provider is on).
- [ ] Production: create separate Google and GitHub OAuth apps, enable both providers in Supabase, turn on "Allow manual linking", confirm the redirect allow-list (`docs/OAUTH_PRODUCTION_SETUP.md`). Needs the owner.
- [x] Production email: custom sender (Resend) on `assemblyapp.dev` with SPF, DKIM and DMARC (`p=none`); Confirm email ON; Site URL `https://www.assemblyapp.dev` and redirect allow-list set. Password-reset delivery confirmed by the owner. **Not yet tested end to end:** a brand-new production sign-up confirmation.

**Web**
- [x] A checked preview build live on its own Vercel project.
- [ ] Preview redirect URLs set in Supabase so confirmation emails return to the site.
- [ ] Signed-in pass of the web app on preview (sign-up, onboarding, apply, accept, sprint, check-in, review, ship) with three real confirmed accounts (`acceptance.mjs --env preview`).
- [x] Production Vercel project `assembly` (team `assembly10`, **Hobby plan; the owner decided to stay on Hobby**, whose terms are personal/non-commercial: reassess if Assembly becomes commercial or grows), domain `www.assemblyapp.dev` (apex redirects to www), HTTPS valid to March 2027, and the production build deployed on 23 December (latest `dpl_127vBfzvHs27qy5pqWNUVqdzWzHQ`).
- [ ] Real-account run on production (sign up, confirm email, onboarding, create a project, apply, feedback, avatar, reset password, delete the test account). Needs the owner's browser.

**Phones**
- [ ] App IDs, `eas.json`, EAS project; preview builds for iOS (TestFlight) and Android.
- [ ] A two-person end-to-end test on real phones.

**Safety net and legal**
- [ ] Restore drill on a fresh database, then record the result (`docs/RECOVERY.md`).
- [ ] Reset the preview database password (it was shared in chat).
- [x] Privacy policy and terms **drafted and implemented** (23 December; every statement checked against the code and production: feedback, error logs, providers, GitHub, usage events, deletion, backups; evidence in `docs/LEGAL_DRAFT_REVIEW_2026-12-23.md`). Support address `support@assemblyapp.dev` configured; Porkbun forwarding records exist; **inbound delivery not tested**; **operator name unset** (the launch gate `legalLaunchBlockers()` lists it).
- [ ] Privacy policy and terms **reviewed by a qualified person**; App Store and Play listings; submit.

**The first cohort (20–50 students, after a private beta of 5–10) is there to learn:** whether people understand the product; whether projects receive applications; whether founders respond; whether teams stay active; whether projects ship; and whether builders value the proof-of-work system.

---

## 15. Verification status and outstanding QA

| Area | Implemented | Tested | Production verified |
|---|---|---|---|
| Database structure (038–048) | Yes | Yes | **Yes** (read-only diagnostic) |
| Matching, search, A/B measurement | Yes | Yes (mock/in-memory) | No |
| Apply, accept, sprint, check-in, review, ship | Yes | Yes (mock/in-memory) | No |
| Live messaging, presence | Yes | Yes | No |
| Notifications in-app | Yes | Yes | No |
| Push notifications | Yes | Partly | No (needs an EAS build) |
| GitHub verification | Yes | Yes (mocked GitHub) | No |
| Edge Functions | Yes | Yes (mocked Supabase API) | Preview only: access and origin checks |
| Web interface | Yes | Component tests; Stage 3: real-browser audit on the demo backend (5 widths, axe, keyboard, task drawer); Lighthouse on preview | Preview site loads and is deployed with the Stage 3 fixes; **no signed-in run on real data yet** |
| Backup and restore scripts | Yes | Yes (real PostgreSQL 16) | Production backup taken; restore drill not done |

**Stage 3 results (22 December 2026; full report in `docs/STAGE_3_QA_REPORT.md`).**

| Area | Result |
|---|---|
| Responsive (1920, 1280, 1024, 768, 390) | 140 page loads across 28 routes on the demo backend: no overflow, clipping or blank pages. Not run on real data |
| Accessibility | axe (WCAG 2.2 AA) and keyboard runs found and fixed unnamed form fields, dialogs and icon buttons, missing ARIA states on the web, tab and list structure, contrast (light and dark, including the dark phone tab bar), a skip link and a main landmark. **Still open:** label-in-name (28 patterns), seat cards containing a second button, no `h1`. No real screen reader was used |
| Build task drawer | Opens by keyboard, named dialog, focus trapped and restored, Escape, edit and save: 24 of 24 checks after fixes, on the demo backend. Live sync with the board not verified |
| Security and RLS | Catalog audit and 24 database suites (810 checks, 0 failed): nothing above Low. 1 Low fixed in code (GitHub link parsing), 2 Low proposed as `supabase/proposed/050_block_privacy.sql` (tested locally, **not applied** to preview or production) |
| Authentication | Real preview Auth: protected routes, wrong credentials, offline, 404 pass. One defect fixed (sign-out failed silently offline). **Not tested:** session persistence, expiry, multi-tab sign-out, GitHub and Google sign-in, email |
| Realtime | Code review only (retry, resync, cleanup are sound). **Not tested** with real connections |
| Performance | Lighthouse on the live preview: desktop 98, mobile 75 (LCP 3.6 s on a throttled phone connection; not fixed) |
| Error handling | Offline and failed sign-in give clear messages; duplicate-submit guards reviewed |
| Regression | typecheck clean; unit 292, components 296, database 810 checks, all passing; lint unchanged; web, iOS and Android builds succeed (bundling only, no device) |

**Stage 4 results (22 December 2026; full report in `docs/STAGE_4_DEPLOYMENT_REPORT.md`). The website is NOT deployed to production.**

| Area | Result |
|---|---|
| Production site, domain, HTTPS | **None.** `SITE_URL` is still the placeholder `app.example.com`. Blocked on the owner: a domain and a production hosting project |
| Production build | Builds locally; points only at the production project; no secrets, source maps or demo data. A production staging step (`stage-vercel.mjs --env production`) now exists, refuses a placeholder domain, and was rehearsed locally with a temporary domain |
| Production database | Read-only, signed-out probes only. Migrations 041 to 048 present; **049 absent**; objects from **022 and 023 not exposed** (the web app does not use them). The exact applied list needs the owner to run `supabase/check_migrations.sql` and `supabase/diagnose.sql` (read-only). **No migration was applied** |
| Production auth | Email confirmation **OFF**, no email sender, GitHub and Google providers **OFF** |
| Production Edge Functions | **Not deployed** (404); origins not set |
| Production security (signed out) | 50 tables probed: nothing readable, signed-out writes refused. Confirmed on production: avatar file names listable, experiment group readable (fixed by 050 and 049 respectively, not applied) |
| Public pages and trust | Sign-in page now explains Assembly and the five-step flow; SEO tags, social preview image, touch icon, sitemap and robots prepared (preview is now noindex). Legal gaps listed in `docs/LEGAL_REVIEW_DRAFT.md`; nothing published; no support email exists |
| Regression | typecheck clean; lint unchanged; unit 300, components 298, database 810 checks, all passing; preview deployed and smoke checks pass |
| Real-user workflow on real services | **Not run** (needs accounts) |
| Monitoring | Planned in `docs/MONITORING.md`; **not switched on** |

**Stage 5 results (23 December 2026; full report in `docs/STAGE_5_LAUNCH_REPORT.md`). There has been no public launch: the website is not on production, nothing has been published or sent, and there are no real users.**

| Area | State |
|---|---|
| Public launch | **Not done.** Blocked on the Stage 4 items (domain, hosting project, email sender, go-ahead for live database changes) |
| Website verification on production | **Not possible** (no site). Preview verified; real-account journey **not run** |
| Analytics | Funnel report **implemented and verified on synthetic data** (`supabase/launch_funnel.sql`, 21 checks); visitor counter **implemented, off, awaiting approval**; **no real numbers exist** |
| Initial project ecosystem | **Prepared**: launch-ready bar and recruiting plan (`docs/LAUNCH_ECOSYSTEM.md`); audit query **implemented** (`supabase/ecosystem_report.sql`, 9 checks). No project created; no mock projects |
| Launch materials | **Prepared, not published**, all awaiting approval (`docs/LAUNCH_MATERIALS.md`): no invented numbers or claims |
| Distribution channels | **Prepared** (`docs/LAUNCH_PLAN.md`, 13 channels). Hacker News rules verified from official pages; Reddit, Discord and hackathon rules **not verified** (read on the day) |
| Early-user targets | 25 / 50 / 100 legitimate users are **targets, not results**; measured by active teams, not registrations |
| Feedback system | **Implemented** in the app (Settings, Send feedback; deployed to preview); its database table is **proposed, not applied** (`supabase/proposed/051_feedback.sql`, 13 checks) |
| Monitoring | Launch-watch query **implemented** (`supabase/launch_watch.sql`, 6 checks); schedule and incident procedures **prepared** (`docs/LAUNCH_OPERATIONS.md`); uptime alerts **not switched on** |
| Regression | typecheck clean; lint unchanged (52 errors, 68 warnings); unit 301, components 302, database 859 checks; all passing |

**Domain verification (23 December 2026; full report in `docs/STAGE_4_DOMAIN_VERIFICATION_REPORT.md`). Read-only; nothing was changed. The site is NOT safe to launch.**

| Area | Result |
|---|---|
| `assemblyapp.dev` DNS, redirect, HTTPS | **Confirmed working:** apex A and `www` CNAME resolve on two public resolvers; root redirects to `www` (308); valid Let's Encrypt certificates (TLS 1.3, to March 2027); security headers present. Main address is **`www.assemblyapp.dev`** |
| Which site the domain serves | **The preview site, wired to the preview Supabase project** (the production project reference is absent from the served scripts); `noindex`; canonical and social-preview tags name `assembly-preview.vercel.app`. The domain is attached to the Vercel project `assembly-preview`; **no production Vercel project exists** |
| Vercel environment variables | None set in any environment (expected: the Supabase address is baked in at build time). No Git repository connected |
| Supabase Auth, production | **Site URL is `http://localhost:3000`**; no real address on the redirect allow-list |
| Supabase Auth, preview | Site URL is the `vercel.app` address; the new domain is not on its allow-list |
| Edge Functions | **Production: none deployed, no secrets.** Preview: deployed, but they refuse the new domain's origin (HTTP 403) |
| Email | Confirm email OFF on production; no email sender, SPF, DKIM, DMARC or MX records exist yet; password reset does not work for real users on the default sender |
| Backups | None from Supabase (Free plan); only a local backup from 19 December |
| Not verifiable from outside | Production SMTP and templates, OAuth app settings, real-account journey, Realtime permissions, administrator status, logged errors |
| Next action | Create a separate production Vercel project and move the domain onto it; do not share or sign up on the domain until then |

**Production status (23 December 2026, late). This supersedes the "not deployed" statements in the Stage 4 and Stage 5 tables above, which are kept as history.**

| Area | State |
|---|---|
| Production website | **Deployed and live** at `https://www.assemblyapp.dev` on the Vercel Hobby plan (decision recorded). Smoke checks pass; live files match the staged build; indexable; security headers set. Real-account run **not yet done** |
| Production database | Migrations 038 to 051 applied and verified. Row-level security 97 public policies plus 2 for feedback; storage listing of avatars and covers restricted (050); block-privacy leak closed (050); feedback table with private reads, admin-only functions and a rate limit (051) |
| Production data | Test data removed on 23 December by a gated, rehearsed script (14 test accounts, 12 projects and their records; the owner's own account and project kept; a backup taken just before it was verified; an encrypted copy of it exists on the owner's computer, and the owner reports two off-device copies, which the tooling cannot confirm). Now 1 account, 1 project, 0 reports, 0 feedback. The project is not launch-ready and Discover is nearly empty |
| Auth and email | Confirm email ON; Resend sender with SPF, DKIM, DMARC; password reset delivery confirmed. Google and GitHub **OFF** on production (sign-in code deployed, awaiting the owner's OAuth apps) |
| GitHub features | Gated by three independent capabilities: connect (provider on), verify (`github-verify` deployed and answering this site), sync (`github-activity` deployed). Production has **no Edge Functions**, so Check and Sync are hidden; plain GitHub username links and public repo display work |
| Administrators | `admins` table and five admin-only functions exist; **no admin row** and **no admin screen**; reports, feedback and error logs are read with plain queries in the SQL editor |
| Legal and support | Draft text implemented (see section 14). Operator name unset; inbound support mail untested; no qualified review yet |
| Backups | Free plan, no managed backups; manual backups with `scripts/backup/`; **no retention period is implemented** and none is promised in the policy. The owner's off-device copies are not confirmed by the tooling |
| Monitoring | Not switched on |
| Source control | The working tree has never been committed beyond the template commit and nothing is pushed anywhere |
| Regression | typecheck clean; lint unchanged (52 errors, 68 warnings); unit 324, components 361, database 967 checks, all passing at the last full runs |
| Accessibility, toast and feedback | Duplicate toast on web fixed (one host); feedback sheet live; responsive and accessibility fixes from Stage 3 included |

**Next actions (owner):** run the real-account scenario on production; test the support mailbox; decide the operator name; have the legal text reviewed; create and enable the Google and GitHub OAuth apps; confirm off-device backups; approve a local commit. **Claude can:** rebuild and redeploy with the operator name, verify new backups, deploy the Edge Functions when secrets exist, and run the post-deploy checks.

**Outstanding QA (explicit).** Everything in the Stage 4 table marked blocked or not run; a signed-in browser pass on real preview data (including the task drawer against the Build board); sign-out and session behaviour across tabs; Realtime under real connections; GitHub sign-in and verification with a real account; email delivery and confirmation redirects; Storage uploads; a real phone pass; push delivery; a screen-reader pass with VoiceOver or NVDA; redeploying the Edge Functions to preview for the GitHub-link hardening; the decision on `proposed/050_block_privacy.sql`; the open accessibility items above; the restore drill. (Responsive pages and the task drawer were audited in Stage 3 on the demo backend and are no longer open there.)

**Definition of done.** A feature is not complete because its screen exists. Each needs: the UI; the backend behaviour; permissions enforced on the server; input validation; loading, empty and error states; relevant unit tests; relevant database tests; platform behaviour verified; real production behaviour verified where it applies; documentation updated.

**Required real-account scenarios (end to end).** 1 Create an account. 2 Complete onboarding. 3 Discover projects. 4 Create a project. 5 Apply from a second account. 6 Accept the application. 7 Verify the team. 8 Start a sprint. 9 Create and finish tasks. 10 Submit a contribution. 11 Review it. 12 Connect GitHub and verify eligible evidence. 13 Send messages. 14 Receive notifications. 15 Ship. 16 Confirm showcase attribution.

**Test coverage that should exist for each area.** *Database:* owner, member, applicant and outsider permissions; unauthorised reads and writes; contribution and review integrity; application and membership transitions; concurrent operations. *Unit and component:* matching, search, project creation, form validation, application states, task transitions, sprint, progress and health calculations, responsive behaviour. *Platform:* web, iOS and Android; sign-in persistence; navigation; responsive layouts; notifications; offline and reconnect; reduced motion; accessibility.

### Built and tested on real Preview data (23 December 2026, evening)

Method: three disposable accounts driven through the real website (Brave via Playwright) against Preview, with real confirmation emails, backend state checked by read-only queries after each step, accounts deleted afterwards with 0 residual rows. 98 recorded checks: **94 pass, 3 fail, 1 not tested**. Full list: `docs/FINAL_PRELAUNCH_QA_REPORT.md`. Mocked suites (component, Edge, acceptance) are not counted as proof here.

**Approve as built and tested (real Preview evidence):**
sign-up and email confirmation; login, logout (the button is on the **Profile** page, not Settings) and protected-route redirect; 8-step onboarding; profile edit; avatar upload, replace and delete; project creation (the wizard has **5 stages**) with roles, milestones and tasks; project edit and search re-indexing; Discover with match %; command-palette search; apply; accept and decline; notifications and deep links; sprint start; task assign, start, review, done, blocked flag and comments; weekly check-in with evidence and teammate acknowledgement; project updates; ship and showcase; team chat and direct messages with realtime, presence, read receipts and reconnect catch-up; feedback; report and block; account deletion with full cascade; embeddings for new profiles and projects; row-level security with real user tokens (30 of 31 boundary checks; the retrospective boundary could not be tested because no retrospective rows exist); layout at 5 widths on 16 signed-in pages (0 overflow, blank or console errors).

**Built but FAILED testing (fix needed before launch; the reset item below is already fixed on Preview):**
- ~~Password reset cannot be completed~~ **Fixed and re-tested on Preview** (real email, new password works, old refused, expired/reused/invalid links handled; 22 of 22 checks). **Not yet deployed to Production.**
- Signed-in accessibility: axe violations on 24 of 32 page/width combinations (button and field names on Edit project, nested interactive controls on Discover, label/name mismatch on several pages).
- Minor: three rapid synthetic clicks on Send in a task comment store 3 copies; project stage stays "Idea" after sprint start and ship; raw provider error text for an invalid OAuth code; an assignee can reopen a Done task.

**Only you can test (cannot be automated), write results here:**
| Item | Why only you | Result |
|---|---|---|
| Finish Google sign-in and GitHub sign-in on Production | needs your real provider accounts | |
| GitHub verification and PR/commit sync | needs a linked GitHub account; functions not deployed on Production | |
| Support mailbox receives mail at support@assemblyapp.dev | owner configured and tested it | Done (owner-confirmed) |
| Production smoke test: sign up, confirm, reset, delete with an address you control | Production is read-only for me | |
| Real phone, Safari, Firefox, screen reader | not available to me | |
| Push notifications | phone app only | |
| Time-based behaviour: 48 h application expiry, Sunday check-in prompt, sprint-end reminder | needs days to pass; database-tested only | |
| Second-sprint review and retrospectives, saved projects and filters, cover-image upload | not exercised yet | |
| Legal review, operator name, backup retention decision | people decisions | |

**Update, end of 23 December (supports the sign-off for the first 5–10 supervised testers):** password reset is **fixed and verified on Production** (19 of 19 real-email checks); Production sign-up, confirmation, onboarding, login and deletion passed **13 of 13**; the live site carries the reset fix and accessibility fixes B1–B3; support forwarding is set up and tested (owner-confirmed). Of 127 audited requirements: 68 built and tested, 38 built but not fully tested, 4 partially implemented, 16 not implemented, 1 phone-only (`docs/PRD_V4_VERIFICATION_REPORT.md` section 13). Still before public promotion: operator name, legal review, SQL 052 (optional hardening, not applied), monitoring, restore drill, signed-in accessibility fixes. Still manual for the owner: Google and GitHub completion, real phone, Safari, Firefox, screen reader.

**Update, later 23 December (Preview-only verification of the remaining testable features):** 76 more real-Preview checks (71 pass). Now **93 built and tested, 12 built but not fully tested, 5 partially implemented, 16 not implemented, 1 phone-only** (of 127, after the seat-capacity fix reached Production and the Group A tests below; `docs/PRD_V4_VERIFICATION_REPORT.md` section 15). One real defect found and **not fixed** (needs approval): a seat can be over-filled, because accepting is not refused when the role already has someone and two pending applications can both be accepted (PRD 8.13 requires refusal). Four low findings. Founder-inactive state change could not be observed (needs 45 quiet days).

**Seat-capacity fix (N8):** `supabase/proposed/053_role_capacity.sql` is **applied to Preview and verified there** (hosted real-account tests: second acceptance refused with a plain message, simultaneous acceptances give exactly one winner, other roles unaffected, re-opened seat can be filled again; baseline restored). **Also applied to Production by the owner and verified there** (function and index confirmed read-only; 8 real disposable-account checks; Production restored): the defect is closed on the live site.


### Built but not fully tested: what is left (23 December 2026, night; Group A done)

**Group A is finished on Preview: AU9, ON2, PR2, AP9, TS5, WB4, WB5, AN1, DP3 and P1c are now built and tested** (50 checks: 48 pass, 1 low finding, 1 blocked; evidence in `docs/FINAL_PRELAUNCH_QA_REPORT.md` section 18). Low findings: Share portfolio does nothing on desktop browsers without a share sheet; the error log keeps test rows after account deletion; the screen is logo-only for 10 to 20 seconds before the error message when the server is unreachable; Settings "Save changes" shows no confirmation; the project page omits the tagline; reopening the apply page for an already-applied role shows an empty form.

**12 built-but-not-fully-tested requirements remain (of 127; SE4 was closed afterwards):**
| ID | Feature | Why not finished | Who can close it |
|---|---|---|---|
| SH3 | Profile/portfolio, Demo Day, share sheet, GitHub stats | Everything but real GitHub stats passes; the share button has the low finding above | GitHub stats need a real linked account (you) |
| CK2, CK4, ED1 | Sunday check-in prompt, sprint-end reminder, founder-inactive state | Need real time to pass (up to 45 days); the jobs exist and run | Time |
| AU11, AU13, AU14, ON5 | Google sign-in completes, GitHub sign-in completes, provider linking with the same verified email, connect/disconnect GitHub | Need real provider accounts | You |
| GH2, GH3, GH4, GH5 | Server GitHub verification, PR and commit sync, failure cases, repository display | Only ever run against a mock; need a linked GitHub account, a server token and the functions deployed (not on Production) | You (and a deploy decision) |
| SE4 | Search respects blocks | **Done: applied to Preview and Production and verified on both** (one direction only: the blocker stops seeing the blocked person's projects in search; the blocked person and bystanders see everything) | Nothing |

**Partially implemented (5):** TS4 no admin screen for reports; TS10 the private file bucket works but no screen uploads to it; WB3 signed-in accessibility violations; DP2 only the embed function is deployed on Production; DP6 operator name unset and legal text unreviewed.

**Honest summary:** 92 of 127 requirements are built and tested. Of the 18 gaps among built features, 8 need your accounts or the GitHub decision, 3 need time, 1 needs a small approved database change, and 5 are product, accessibility or legal work. Nothing remaining can be closed by more automated testing today.

**Design change (23 December 2026, local only, not deployed):** the Assembly logo was removed from the sign-in page and from the signed-in side rail (so it no longer appears on Discover); generated project covers are now one calm style for every project: the site's ink colour with a single centred category symbol (no per-category colours, tilt or gradients). Component tests 376 of 376; typecheck clean; sign-in still fits without scrolling at 1440x900, 1280x600 and 390x844.

**Prepared, not applied:** `supabase/proposed/052_revoke_unneeded_privileges.sql` (recommended) and `052b` (optional). Apply to Preview first, then Production, only on your approval.

---

## 15A. Assembly Copilot (24 December 2026)

**Purpose.** Help someone go from an idea to a well-defined project other people can understand, join and build: Idea → Structured project → Teammates → First sprint → Building. Copilot is a planning assistant inside existing workflows, not a general chatbot.

### What is built (local working tree; see "Status" for what is live)

| # | Capability | Where | What it does | Approval rule |
|---|---|---|---|---|
| CP1 | Create Project chooser | `/create` | First screen offers **Create with Copilot** (recommended) or **Start from scratch** (the existing form, unchanged). `?manual=1`, or an unfinished manual draft, goes straight to the form. | — |
| CP2 | Guided creation | `/create-copilot` | Conversation (left) + live editable project document (right; tabs on phones). One question at a time, quick-reply suggestions, follow-ups for vague answers, sensible defaults when the person is unsure. The document covers name, pitch, category, problem and solution, who it is for, where it could go, V1, not in V1, technologies, roles (skills, hours, what they do), first sprint and milestones with tasks. Every section is editable by hand; hand edits are sent back with each turn and kept. "Rewrite" changes **one** section (optionally with a note) and the server keeps every other section byte-for-byte. The conversation and draft are saved on the device, so a refresh loses nothing; "Start over" clears them. | Review screen lists anything still missing (the same minimums as the manual form); **Create project** is disabled until complete and is the only thing that creates anything. |
| CP3 | Publishing | Review → Create project | Uses the existing `createProject` (same tables, ownership, RLS, triggers). Draft fields map to existing columns: description = problem and solution + "Who it's for" + "Where it could go" (300-word field), V1 and out of scope as bullet text, milestones with their tasks, roles with skills/hours/description. Defaults (changeable later): idea stage, remote, open internationally, English, 14-day first sprint, communication not set. Opens the new project and clears the saved draft. | Explicit press. |
| CP4 | One-button plan in the manual form | Create → Shape the vision | "Generate the plan" fills the Vision page and the roadmap from the Idea step (name, pitch, category, technologies). Asks before replacing text the founder wrote. | Founder edits before launch. |
| CP5 | Application help | Apply page, step 1 | "Help me apply": the server reads the real project and role and the applicant's **own** profile, past projects and acknowledged work, as the applicant (RLS). Shows skills that match, relevant experience, gaps (plainly), what they could take on, cautions, and suggested note / contribution / first-week plan. **Use this** fills one field; the person edits and submits as usual. Instructions forbid inventing skills, projects, accomplishments or GitHub work. | Nothing is filled until "Use this"; nothing is ever submitted by Copilot. |
| CP6 | Improve a published project | Edit project → Basics | "Improve with Copilot" under the pitch, problem and solution, In V1 and Out of scope, with an optional note ("more appealing to developers"). Founder only (server checks ownership). | Suggestion replaces the text only on "Use this", and only becomes live when the founder saves the project. |
| CP7 | Suggest tasks for a milestone | Workspace roadmap, each milestone (founder) | Proposes 3 to 8 concrete tasks with a "done when", never repeating existing tasks; a vague milestone gets a clarifying question instead. | Founder ticks which to add; tasks are created with the existing `createTask` only on "Add". |

| CP8 | Copilot button on every signed-in page | `CopilotDock` (all signed-in pages except Create, Create with Copilot, Apply, onboarding, sign-in) | A floating **Copilot** button opens a panel that knows the page and offers the help that fits it (see CP9 to CP12). Everything comes back as a suggestion to read, copy or tick; the Copilot never sends, saves, creates or publishes. | Nothing happens without the person pressing a button. |
| CP9 | Discover and Home | `/discover`, `/` | **Find projects for me**: the person describes what they want in words; the server loads open projects (not their own, not blocked people's, not drafts or archived) and the person's own profile, and returns up to 5 real projects with why they fit and honest gaps. Recommended ids are checked against the list the server loaded, so an invented project is dropped. **What should I do next?**: from the person's own open tasks, applications and projects. | Links to the real project pages. |
| CP10 | Project page | `/project/<id>` | **Would I be a good fit?** (matching skills, relevant experience actually on the profile, gaps, learning value; no score) and **Explain this project** (grounded in the project's own text). | — |
| CP11 | Workspace (team members only) | `/workspace/<id>` | **Ask about the project** (approach, tradeoffs, dependencies using the real milestones and tasks), **Draft a project update** (from real task and milestone activity), **Summarise the team discussion** (decisions, open questions, suggested action items; the chat text is treated as data), **Plan the next sprint** (founder only: goals plus tasks with a "done when", never repeating existing tasks). Non-members get a plain message and the server refuses (403). | A drafted update is text to copy. Sprint tasks are added to the board only for the ones the founder ticks and confirms. |
| CP12 | Profile, messages | Settings/profile pages, `/inbox`, `/chat` | **Improve my profile** (a draft built only from what the profile and past projects say, plus a list of what looks incomplete; never adds skills), **Describe my verified work** (from teammate-acknowledged contributions; distinguishes acknowledged work from the person's own claims), **Draft a message** (optionally for a team the person is on). | Text to copy and edit. Profile changes are made by the person in Settings; messages are sent by the person. |

| CP13 | Help inside a task | Task panel (any member of the team) | **Help with this task**: Explain this task / Break it into steps / How should I approach it? / your own question, using the task, its project and milestones. The founder can tick suggested steps and add them as tasks in the task's milestone; teammates only read them. | Tasks are created only for the ticked ones, only by the founder, only on the button. |
| CP14 | Sprint-end review | Review Sprint sheet (founder) and the Copilot panel | **Draft the review with Copilot**: from the tasks finished since the sprint started (by completion time) and the ones still open, blocked or overdue, plus milestone status, it writes a short review and suggests a focus for the next sprint into the two boxes. It is told to say plainly when little was finished. Founder only (server-checked). | Asks before replacing text already written; nothing is posted until the founder starts the next sprint as usual. |
| CP15 | Streaming answers | Guided creation chat, Copilot panel, task help (web) | The reply or answer appears as it is written instead of after a wait; the structured result (draft, projects, tasks) follows. If streaming is not possible (phones, older browsers, a dropped stream) the normal call is used. Problems before any text (not allowed, over the limit) are ordinary errors. | — |

### AI behaviour and safeguards

- **One server function** (`supabase/functions/copilot`, Deno) with jobs `draft`, `revise`, `chat`, `section`, `application`, `rewrite`, `tasks`, `assist` (twelve page-aware kinds, context loaded by `_shared/copilotContext.ts`). Model **Claude Opus 5.5** (`claude-opus-5-5`), structured JSON outputs (schemas in `supabase/functions/_shared/copilotPlan.ts` and `copilotTasks.ts`), Anthropic's server-side refusal fallback (`fallbacks: "default"`), low effort for conversation turns and rewrites, medium for plans, applications and tasks.
- **Context is loaded on the server as the caller** (a Supabase client carrying the caller's token, so Row Level Security applies); the browser cannot widen it. Only the fields a job needs are sent. Founder-only jobs check ownership. User-written text is marked as data, not instructions.
- **Every answer is validated and capped** to the form and database limits before the app sees it; week ranges are clamped to the roadmap; nothing the model returns is written to the database by the function.
- **No secrets in the browser.** `ANTHROPIC_API_KEY` is a Supabase secret.
- **Limits:** `COPILOT_DAILY_LIMIT` calls per person per 24 hours (default 60) and `COPILOT_MONTHLY_CAP_USD` (default 15; cost estimated conservatively at $5/$25 per million tokens). Usage record (`copilot_usage`, migration 059/060) stores who, when, which job, tokens and cost; never prompt text or answers; nobody can read it from the app; deleted with the account.
- **Errors:** plain sentences; the person's message and draft are kept; "Try again" re-sends without duplicating. An empty or malformed answer is treated as "not available".
- **Privacy Policy** says what is sent to Anthropic and that it is only sent when the person presses a button.

### Not built (from the platform-wide brief)

A Copilot button inside the Inbox thread itself that reads the open conversation (the team discussion summary lives in the workspace; direct messages are never read by Copilot); fetching GitHub activity (it only describes work already acknowledged on Assembly); cancelling a request that is in progress; streaming for the one-shot plan, section rewrites, application help and field improvements (they show a short wait instead); carrying a conversation across pages; a native-app (iOS/Android) check. Copilot cannot see source code.

### Backend dependencies and setup

Supabase Edge Function `copilot` (deployed with `--no-verify-jwt`; it authenticates the caller itself), secret `ANTHROPIC_API_KEY`, `ALLOWED_ORIGINS` (already set), migrations 059 (applied on Production) and **060 (proposed, not applied)**. Until 060 runs, the new jobs are recorded as `draft`/`revise`, so limits still work.

### Known limitations

- Quality and cost of real answers are **not yet measured**: every automated test uses a local stand-in for Claude. A conversation is roughly 6 to 12 calls; expect a few cents each (not measured).
- Fields with no database column (audience, vision) are folded into the description, so they cannot be edited separately after publishing.
- The guided page saves on one device only; the manual form's draft and the Copilot draft are separate.
- Daily limit counts every call, including conversation turns.

### Testing coverage (executed 24 December 2026)

| Suite | Result |
|---|---|
| Unit (`tests/unit/copilot_plan`, `copilot_client`, `copilot_tasks`, `copilot_draft`, `copilot_assist`, `copilot_pages`, `copilot_stream`) | 36 tests, all pass |
| Components (`copilotStudio`, `copilot`, `copilotApply`, `copilotImproveTasks`, `copilotDock`, chooser in `create`) | 7 + 3 + 4 + 4 + 10 + 2 new tests, all pass; `copilotTaskSprint` 6, `copilotStreamClient` 5, streaming case in `copilotStudio`; full component suite 437 of 437 |
| Edge function on real Deno with the real Anthropic SDK and a local stand-in for Claude (`tests/edge/copilot.mjs`) | 56 checks pass: auth, missing key, input checks, request shape (model, structured output, fallback, streaming), key never leaked, usage recorded, daily limit, monthly cap, refusal, non-JSON answer, provider outage without internal details, website origins, chat turns, section-only rewrite, application context read as the applicant with no other user's data, cross-project role refused, own project refused, non-owner rewrite and task suggestions refused, streaming (pieces add up to the answer, the final event equals the normal reply, refusal and provider failure end plainly, early errors stay ordinary JSON), sprint review (founder only, this sprint's tasks only), task help (404 for another project's task), page-aware help: invented projects dropped, team pages refused (403) for non-members and non-founders, only the asker's own profile sent, chat text labelled as data, nothing written by the function |
| Database (`copilot_usage_proposed`) | 8 checks pass (059/060 kinds, no app access, deleted with the account, re-runnable) |
| Browser (local demo build) | Chooser and guided page at 1440×900 and 390×844, no console errors; the "not available" path keeps the message and shows Try again. A real Claude conversation was **not** run. |

**Status (24 December 2026, late):** the `copilot` function with all jobs and the website with CP1 to CP8 were deployed to Production on the owner's instruction; CP9 to CP12 (page-aware help and the button) followed in a second release. CP13 to CP15 (task help, sprint review, streaming) are built and tested but **not deployed**. SQL 059 is applied; SQL 060 is proposed and not applied (until it runs, new job kinds are recorded as `draft`/`revise`, so limits still work). Real-Claude quality and cost are still unmeasured.

## 15B. Trust, care and team memory (24 December 2026)

Built on the website only (no phone work). Every database rule lives in `supabase/proposed/061a`, `061` and `062`; none of it is applied to Production until the owner pastes it. Each item below says what exists and what it deliberately does not do.

| # | Feature | What it does | What it does not do |
|---|---|---|---|
| T1 | Moderation | An administrator can warn, limit an account for 1 to 90 days, or archive/restore a project, always with a written reason. The person is notified, sees the reason on `/moderation`, and can appeal each decision once; an administrator keeps or reverses it. A limited account can read and appeal but cannot post projects, apply, message or post updates. | No permanent bans and no deleting a person from this screen. |
| T2 | Handover | Leaving a team asks for a handover note: open tasks are un-assigned and the note goes to the team chat. A founder quiet for 3 weeks alerts the team once. Archiving shows what would be left behind (open tasks, unfinished milestones, teammates, applications). | It does not transfer a project by itself; the existing takeover rule (45 days dormant) still decides that. |
| T3 | Health alerts | A daily check tells the founder once when a milestone is overdue, a task is overdue, or a blocker has waited 2 days. | Never repeats an alert for the same item. |
| T4 | Applicant skills | The applicant page lists the skills the seat needs as Has / Missing with a count. | No score invented beyond the existing match percentage. |
| T5 | Timeline | Each milestone as a bar across the plan's weeks, with today's marker and Done / In progress / Late. | Read-only; editing stays on the roadmap. |
| T6 | Case study | Founder-only write-up of a shipped project (Copilot can draft it from real data); shown on the public showcase only if the founder made that public. | Never published without the founder saving it. |
| T7 | Team notes | One Notes page: decision log (what, why, who, when) and documentation pages, team-only. | No public pages, no version history. |
| T8 | Peer feedback | After shipping, teammates leave private feedback; the receiver sees it without the author's name; never public. | Not shown to the founder or anyone else. |
| T9 | Skill evidence | "React, used in 3 projects (1 shipped)" from real project membership. | Never says proficient, expert or a rating. |
| T10 | Saved builders | Private named shortlists (up to 20 lists, 200 people each). | The people are never told. |
| T11 | This week | One line on Home: tasks finished, milestones reached, new applications, waiting answers, new projects. | Not an email (see T13). |
| T12 | Slack / Discord | A founder pastes a webhook; new updates, finished milestones and new teammates post there. Only slack.com and discord.com addresses are accepted; the address is never readable again. | Never posts messages, tasks or anything private. |
| T13 | Email | Opt-in per person, for applications, invitations, reviews and moderation decisions, with no message text. Ships OFF: sends nothing until the owner deploys the function and sets EMAIL_ENABLED, a Resend key and a secret. Capped at 80 a day. | Direct messages and team chat are never emailed. |
| T14 | Passport visibility | A person can hide their Verified Builder badge from other people and from their public page. | They keep the badge. |
| T15 | Report a problem | A button in the sidebar on every signed-in page opens the existing private feedback form. | |
| T16 | Better empty Discover | Explains that the site is new, says Copilot can help write the idea, and that people with fitting skills get notified. | Never fake projects. |
| T17 | Quick answer | Accept or Decline an application straight from its notification (Decline still asks first). | |
| T18 | Admin: Copilot use, unused accounts | Requests, people, failures and cost by job; a preview then a deliberate button to remove accounts that never finished setting up (older than 45 days, no data). | Nothing runs by itself; the removal is never scheduled. |
| T19 | Copilot: stop and stream | A Stop button on Copilot requests; the one-shot plan streams its first part as it is written. | |
| T20 | Dark mode | Already existed (Settings > Appearance). | |

Deferred on purpose: moving ranking to the server (only matters beyond about 10,000 projects, and today's ranking is fast and tested), and Copilot reading direct messages (never).

## 15C. The sprint board (25 December 2026)

A founder-led sprint workflow on the website. All rules live in `supabase/proposed/063a` and `063` (the screens only reflect them). Mobile apps are untouched.

**Flow:** founder plans a sprint and writes and assigns its tasks, then releases it. Members start and submit their own tasks (each asks for a written note). Only the founder approves. The sprint completes only when every task is approved. The founder then releases the next one.

| Rule | How it is enforced |
|---|---|
| Only the founder creates, edits, assigns, reassigns and deletes tasks, and plans sprints | row-level security on `tasks` and `sprint_plans` (unchanged for tasks) |
| Every task belongs to one sprint; members see only released sprints; future tasks stay hidden | `tasks.sprint_no` and the read policy (`sprint_no <= projects.sprint_number`) |
| One active sprint | a single sprint counter on the project |
| Status changes only by `start_task` (assignee, To Do to In Progress, note of 10+ characters), `submit_task` (assignee, In Progress to In Review, summary of 20+ characters, optional https link), `review_task` (founder only: approve to Completed, or send back with 10+ characters of feedback) | a trigger refuses any direct status change, even by the founder; `set_task_status` is closed |
| Nothing is overwritten | every start, submission, request and approval is kept in `task_events` |
| A sprint cannot complete with unapproved tasks; the next cannot be released before completion | `complete_project_sprint`, `release_next_sprint` (row-locked, so two clicks cannot race) |
| A finished sprint is closed to new tasks; planning is limited to 5 sprints ahead | trigger on `tasks` |

**Board:** four columns (To Do, In Progress, In Review, Completed) with small cards (title, one line, owner, priority dot). Drag To Do to In Progress opens "Start working on this task"; In Progress to In Review opens "Submit task for review"; the founder drags In Review to Completed (approve) or back to In Progress (request changes). Invalid drops explain why and the card stays put. Clicking any card opens it, and its buttons do the same moves (keyboard and touch alternative). The header shows the sprint name, objective, dates and progress (reviews are not counted as completed). "Plan" (founder only) holds future sprints. Existing tasks join the current sprint; none are deleted.

**Not done:** native drag on phones (the website only), and the apply/Production steps below, which need the owner.

**Board redesign (25 Dec 2026, web only, no new database changes).** By status is the default view. A sprint header shows the sprint's name, a status pill (Draft, Active or Completed, separate from the project's stage), objective, dates, progress ("4 of 8 approved"), and only real attention chips (awaiting review, blocked, check-in due). Founders get a sprint selector to view earlier sprints (read-only) and drafts, plus Plan sprints, Complete sprint and Release. Cards show priority, title, two lines of description, owner and due date; columns scroll and narrow windows show one status at a time. A task opens in a read-first drawer (details, acceptance criteria, work plan, submission, founder feedback, history); the founder edits on request and can choose the task's sprint. By teammate is now a workload overview (count, progress, tasks by status, blocked and review flags, "heavy load" over 6 open tasks); only the founder can drag a task onto a teammate, and the database refuses anyone else. Overview picks one sprint at a time with status tabs. Text on the website is upright (the phone apps keep their italics). The empty Contribution review and History cards no longer sit under the board.

Tested: 51 database checks (`sprint_board_proposed.test.mjs`), 9 rule unit tests, 8 board component tests, plus the updated workspace tests and a real-browser check of the drag popups and the invalid-drop message.

## 16. Non-goals and risks

### Non-goals (for now)

- Replacing Discord, Slack or GitHub. No file storage, video or voice.
- Automatic verification of non-GitHub evidence (Figma, docs, live apps). Teammate review covers these.
- Hardware projects.
- Payments, equity or contracts between team members.
- Becoming a general-purpose project-management suite, or replacing Figma.
- Built-in voice or video calls, or general-purpose file storage.
- Employment guarantees, or independently certifying anyone's technical competence.
- Becoming a follower-based social network.
### Risks and open questions

| Risk or question | Current answer |
|---|---|
| Teammates acknowledging each other's work to game the badge | The reviewer must be established on the team and never yourself; the badge needs 7+ days on the team; GitHub verification for code; the full history is visible. **Open:** should GitHub verification be required for code roles? |
| Cold start: too few projects to match | Starter picks in onboarding, Home seats, Demo Day. **Open:** seed projects for the first cohort? |
| The embedding threshold is a guess | It gets tuned with the A/B data. **Open:** start with 50/50 or a smaller embedding group? |
| Messages queued offline are lost if the app is closed | Accepted for v1; persist the outbox later. |
| Whole-catalogue loading on the phone | Fine up to about 10,000 projects; server-side feeds are next. |
| The web UI is checked against the design on mock data only | **Open:** a signed-in pass against real data, and the remaining design pages (task drawer, responsive sizes). |
| Who may DM a founder before applying? | Today: only after applying, unless the founder is recruiting and writes first. **Open.** |
| No backups on the Free plan | A tested backup and restore tooling, a production backup, and a restore drill still to do. **Open:** when real users arrive, consider the paid plan's daily backups. |
| Browser caching hid a fix | The preview revalidates on every load; production keeps long caching only for files whose names change with their content. |
| Default email sending is limited | **Open:** choose an email provider before the beta. |
| Nothing is production verified except the schema | Section 15 lists what to verify and the order. |
| Credentials shared in chat | Reset the preview database password; never paste secrets again. |
| GitHub verification limits | Forks, renamed repositories, deleted evidence and revoked OAuth access must fail closed; test each. |
| Public portfolio privacy | Define what is public and what is private before the public link exists (8.19). |
| Account deletion | Decide ownership transfer, retention and anonymisation (section 9). |
| Inactive teams | Better blocker handling, availability awareness and founder intervention. |
| Notification reliability | Monitor retries, invalid device tokens and duplicate delivery once a real build exists. |
| Recommendation experiment quality | Fix the sample size and success criterion in advance (section 11). |

---

## 17. Roadmap

Launch requirements are sections 14 and 15. Everything below is **not** required to launch.

**Priority 1 — launch readiness (do first).** Section 14 in full; real-account testing on web and phones; responsive web QA; verified messaging, notifications and GitHub sign-in; privacy policy and terms.

**Priority 2 — core product improvements (next).**
- The owner's six priority features (5.18): project continuity and verified project milestones first, then contribution history and reliability signals, then the Builder Passport and team compatibility insights.
- Better application tracking (withdrawn and expired in one view); team invitations; team capacity badge.
- Milestone outcomes and task dependencies; per-member accountability and a weekly team summary; ship requirements.
- Persistent drafts across devices; named shortlists.
- Public builder profile and showcase link; project case studies; contribution history; team attribution.
- Items marked P2 in the 24-idea backlog (5.17), starting with moderation before the user base grows.
- Retrospective as its own web page; teammates' planned-absences card; move ranking to the server past about 10,000 projects; let people choose their handle.

**Priority 3 — differentiation (later).**
- Items marked P3 in the 24-idea backlog (5.17): personalised recommendations, documentation workspace, activity digest, integrations, skill evidence and growth tracker, peer feedback, Demo Day events.
- **AI Project Copilot** (high priority among these): turns an idea into a realistic scope, milestones, tasks, roles and a sprint plan, and helps teams find blockers. Needs a model provider and key from the owner; the rules-based versions in 5.12 come first.
- Smarter compatibility: schedule overlap, working style, complementarity, dismissal and a feedback loop (5.16).
- Project analytics: completion rates, sprint velocity, contribution trends, engagement, health history.
- Skills development tracking from demonstrated work.
- Community Demo Days: present shipped projects, discover teams, get feedback.
- Integrations: Slack, Linear, Notion, calendar; an availability calendar.

Do not build all of this before launch. The next job is making what exists work together, end to end, for real people.

**Also on the roadmap (from the owner's draft):** a better application centre; team invitations; persistent drafts; task dependencies; a team activity timeline; richer case studies; skills growth (never claiming proficiency from participation alone); Demo Day enhancements; community feedback and public project pages; builder discovery; project analytics (sprint trends, milestone progress, throughput, blockers, contribution summaries, health history). Rule: avoid turning Assembly into a follower-based social network.

## 18. Final product vision

Assembly should become a trusted platform where people find collaborators, create software products, build practical experience and establish credible proof of what they built. It connects the whole journey:

**Idea → People → Team → Execution → Contributions → Product → Proof**

- *For builders:* a path to meaningful practical experience and a portfolio backed by real work.
- *For founders:* the infrastructure to recruit suitable collaborators, organise execution and ship.
- *For the wider community:* an environment where collaboration leads to tangible outcomes.

The defining principle: **Assembly does not just help people find people to build with. It helps them build something together and prove what they accomplished.**

---

## Appendix A. Migration status (038–051)

Production and preview status come from the read-only diagnostics run on 19–20 December 2026 and re-checked on 23 December 2026 (049, 050, 051). 003 is a demo seed and is applied only to preview, by `seed-preview.mjs`.

| Migration | What it adds | Production | Preview | Note |
|---|---|---|---|---|
| 038 | Audit fixes: membership guard, badge 7-day rule, showcase | Applied | Applied | |
| 039 | Enum value `sprint_ended` | Applied | Applied | Must run alone |
| 040 | Sprint-end notice and a daily job | Applied | Applied | |
| 041 | Recommendation measurement | Applied | Applied | |
| 042 | Embeddings (pgvector) | Applied | Applied | Needs the pgvector extension |
| 043 | Server search | Applied | Applied | |
| 044 | GitHub verification | Applied | Applied | Needs the functions and GitHub sign-in to be useful |
| 045 | Live messaging | Applied | Applied | |
| 046 | Priority features (preferences, retros, absences) | Applied | Applied | Re-run once in production |
| 047 | Abuse limits | Applied | Applied | |
| 048 | Client error log | Applied | Applied | |
| 049 | Scoring version, internal/test account kinds, private experiment group | Applied | Applied | Production applied by the owner; preview applied earlier |
| 050 | Block-privacy fix (`is_blocked_between` answers only the two people involved) and avatar/cover listing restricted to your own folder | Applied (23 Dec) | Applied (23 Dec) | Verified on both; public image addresses still work, bucket listing is refused |
| 051 | In-app feedback: private `feedback` table, own-row reads, 10 an hour rate limit, admin-only summary and list | Applied (23 Dec) | Applied (23 Dec) | Includes revokes (no anonymous rights; signed-in users keep insert and select). A real submission was verified on preview |

The rollback for 040 through 048 is `supabase/rollback_041_048.sql`; read its header first, because it deletes the new tables' data.

## Appendix B. What changed from v3

- Added: product philosophy (0); status words Implemented / Tested / Production verified; lifecycle and gap review (5.13); building experience (5.14); portfolio as proof of work (5.15); matching improvements (5.16); user journeys (7); acceptance criteria (8); edge cases and data lifecycle (9); privacy matrix (10); analytics (11); platform parity (12); environments and deployment safety (13); verification status and outstanding QA (15); a roadmap separated from launch (17); migration appendix.
- Corrected: production now has 038–048 (v3 said 037); the Verified Builder badge is no longer called live; the quality counts; the web deploy status; the "✅ Live in production" legend, which overstated what was proven.
- Fixed in the product since v3: the NaN weekly-availability control, the redundant desktop inbox card, and missing fonts on the preview site.
- Added 20 December 2026: section 5.17, a 24-idea feature backlog from the owner, each checked against the code and given a priority and smallest next step.
- Kept unchanged: every v3 feature, weight, rule and security statement.
- Merged on 20 December 2026 from the owner's requirement-style v4 draft: the three problems and the full loop (3.1), project types (3.2), roles and navigation (3.3, 3.4), detailed requirements by area (8.10–8.21), GitHub and notification edge cases and the account-deletion and admin lists (9), privacy requirements (10), measurement areas and the North Star metric (11), web and architecture detail (12, 13), the first-cohort questions (14), the definition of done, the six status words and the end-to-end scenarios (15), extra non-goals and risks (16), and the final vision (18). Its claim that production runs through 037 was **not** carried over.
