# Assembly — Product Review: Feature Inventory

**As of 18 December 2026.** Assembly is a mobile app (iOS, Android, web) where people **discover software projects, apply to join a team, build in sprints, ship, and keep verified proof of what they built**. Every feature serves that loop: **Discover → Join → Build → Ship → Showcase**.

**How to read the status column**

| Status | Meaning |
|---|---|
| **Live** | In the app and backed by migrations already run on the production database (up to 037). |
| **Ready, needs setup** | Built and tested, but production needs a one-time step first. Until then the app falls back safely. The steps are in §13. |

Stack: Expo SDK 58 / React Native 0.88 / TypeScript / Expo Router; Supabase (Postgres, Row Level Security, Realtime, Edge Functions, pg_cron, pgvector).

---

## 1. Accounts and onboarding

| Feature | What it does | Status |
|---|---|---|
| Sign up / sign in | Email and password, with clear errors (wrong password, email already used). | Live |
| Password reset | Email link → set a new password in the app. | Live |
| Onboarding | Five steps: skills, experience level, weekly hours, interests, then starter project matches with "why this fits you". | Live |
| Edit profile | Photo, name, headline, bio, skills, interests, level, hours, education, country, time zone, languages, how you like to communicate, social handles, past projects. Warns about unsaved changes. | Live |
| Delete account | Removes the account and its data. | Live |
| Connect GitHub (OAuth) | Proves which GitHub account is yours through GitHub's own sign-in; shown as "@login ✓". Replaces trusting a typed-in username. | Ready, needs setup |

## 2. Discover and matching

| Feature | What it does | Status |
|---|---|---|
| Match % on every card | 0–100, earned over available signals:<br>• role skills 34 (related skills count 0.6);<br>• profile ↔ project text similarity 22;<br>• interests 18;<br>• tech stack 12;<br>• hours vs the best-fitting role 9;<br>• experience 5.<br>A signal that can't be compared is left out, not scored as zero. Deterministic. | Live |
| Ranking | Joinable projects first; then strictly by %; equal % broken by activity, freshness and your history (saved, applied, viewed); then a daily rotation. | Live |
| Home "Seats for you" | Top 3 joinable matches with your best role and its %. Hides shipped and inactive projects, and ones you've already applied to. | Live |
| Suggested teammates (for founders) | People whose skills fit an open role, ranked by skill coverage, hours and shared language. | Live |
| Semantic matching (pgvector) | 384-dimension embeddings (Supabase gte-small) for every profile and project. In the experiment group, embedding similarity replaces word similarity in the %; suggested teammates also get a boost from meaning. | Ready, needs setup |
| Recommendation measurement | Logs each card shown (impression) and opened, once per project, place and day, with its rank and %. Every application records where it came from (Discover, search, Home, top picks, similar, or direct). | Ready, needs setup |
| A/B experiment | Server-assigned, stable 50/50 split: weighted score vs weighted + embeddings. `recommendation_lift()` gives apply rate per group, the lift %, and the share of applications that came from recommendations. | Ready, needs setup |
| Filters | Needs my skills, Remote, Role, Time each week, Experience; category chips. When nothing matches, suggests "Closest options" and the one change that would help. | Live |
| Saved and recently viewed | Library of saved projects and the last ones opened. | Live |

## 3. Search

| Feature | What it does | Status |
|---|---|---|
| On-device search | Prefix matching ("reac" finds React), accent-insensitive, tolerates one typo. Covers name, pitch, stack, roles and description. | Live (now the fallback) |
| Server search (Postgres) | Weighted full-text search: name > pitch, category, stack, roles > description. Prefix matching as you type, accent-insensitive, typo-tolerant (pg_trgm), filters run in the same query, paged. Both indexes are confirmed in use (see §11). Falls back to on-device search if unreachable. | Ready, needs setup |

## 4. Projects

| Feature | What it does | Status |
|---|---|---|
| Create wizard | Details → Roles (1–4) → Roadmap → Review & publish. Templates, cover (generated if skipped), scope "In V1 / Out of scope", tool links. | Live |
| Suggested roadmap | Milestones with week ranges and starter tasks drafted from the description; fully editable; "Suggest again". | Live |
| Project page | Cover, pitch, tags, plan, open roles with Apply, team, updates (with replies), progress timeline, health, similar projects, share / save / report. | Live |
| Card → page opening | Tapping a project card grows it into the full page. The page's top is drawn from the first frame, and Back shrinks it into its card. | Live |
| Project health | Completed / Active / At risk / Inactive, from real progress (never logins). | Live |
| Project timeline | Server-written history: created, recruiting opened/closed, member joined, sprint started/completed, milestone done, update posted, shipped. | Live |
| Edit project | All fields, recruitment on/off, delete (confirmed). Owner only. | Live |

## 5. Applying and recruiting

| Feature | What it does | Status |
|---|---|---|
| Apply | Why you want to join, what you can contribute, honest hours (1–80), skills and past work, and a **first-week plan** (required, ≤100 words). "Write it for me" drafts from the role and your skills. | Live |
| 48-hour expiry | Unanswered applications close automatically; you can apply again. | Live |
| Applicant review (founder) | The applicant's plan, hours compared with the role, skills, links, track record, team fit. Accept / Decline. | Live |
| Applications list | Sent and received, with status; withdraw your own pending ones. | Live |
| Message an applicant | Opens a 1:1 conversation from the applicant screen. | Ready, needs setup |

## 6. Sprint workspace (team only)

| Feature | What it does | Status |
|---|---|---|
| Sprint header | "Sprint N · Day x of y · z days left", then "Roadmap week X of Y", and this week's focus milestone. | Live |
| Start / next sprint | Founder starts a sprint (≤30 days). The next sprint requires a short review, which is kept in "Past sprints". | Live |
| Sprint-ended notice | The founder is told the day after a sprint ends, and reminded two days later. | Ready, needs setup (040) |
| Launchpad | One-tap GitHub, Figma, Discord/Slack links (only the ones provided). | Live |
| Roadmap board and tasks | Milestones with progress. Tasks move To Do → In Progress → In Review → Done, can be flagged blocked, and have owners and due dates. The assignee moves their own task up to review; the founder or an established teammate marks it Done. A milestone completes itself when all its tasks are done. | Live |
| Weekly check-in | Sunday 12:00 UTC cycle. Completed needs a link, evidence type and "my part"; In progress needs a description; Blocked needs a help request (founder notified). Pre-filled from your task activity. | Live |
| Member consistency | On track / Needs a nudge / Gone quiet, from missed check-ins. The founder can reinstate someone or re-open their role. | Live |
| Contribution review | A Completed check-in is Pending until reviewed. The founder or an established teammate (never yourself) can Acknowledge it, or Ask to clarify → the author answers → Acknowledge. Every step is kept in an append-only history. | Live |
| GitHub verification | For a GitHub PR or commit link, the server checks GitHub itself: the work exists, is in the project's repo, was authored by the person's OAuth-proven account, and was made after they joined. The same PR can't be verified for two people. The result shows next to teammate review (it doesn't replace it). | Ready, needs setup |
| GitHub activity | Per member: verified contributions, merged PRs and commits in the project repo. Pulled with "Sync PRs and commits from GitHub". | Ready, needs setup |
| Ship | Founder ships with a live or code link and a "what we built" note; preview of who earns the badge and why. | Live |

## 7. Team communication

| Feature | What it does | Status |
|---|---|---|
| Team discussion | Members-only project feed with @mentions (notify that teammate), task comments (notify assignee and creator), replies to updates. | Live |
| Live updates | New messages, comments and replies arrive instantly over Realtime. Before this release it checked every 20 seconds. | Ready, needs setup (045) |
| Reliable sending | Messages appear immediately ("Sending…"). A failure stays in place as "Not sent · Tap to retry". Every send carries a client id, so a retry is stored once. | Ready, needs setup (045) |
| Connection drops | The channel reconnects with backoff. After a reconnect, coming back online, or returning to the app, it refetches what it missed. Light polling runs only while live updates are down. | Ready, needs setup (045) |
| Direct messages (1:1) | Conversation list (last message, unread count), live thread, read receipts ("Read 2m"), queued while offline and sent on reconnect. "Message" on profiles and applicants. Who can message whom is enforced in the database: teammates, applicant ↔ founder, a recruiting founder reaching out, replies. Blocks apply both ways. | Ready, needs setup (045) |
| Presence | Green "online" dot in chats and the conversation list, and "N online" in team discussion. | Ready, needs setup (Realtime is already on; works once 045 is run) |

## 8. Shipping, showcase and portfolio

| Feature | What it does | Status |
|---|---|---|
| Showcase page | Goal vs what was built, gallery, links, stack, team, timeline. For each member: acknowledged accomplishments with evidence and **who acknowledged them**. | Live |
| Verified Builder badge | Awarded at ship time to members on the team ≥7 days with ≥1 completed, linked contribution acknowledged by someone else. | Live (7-day rule needs 038) |
| GitHub on the showcase | "GitHub @login · N verified on GitHub · N PRs merged · N commits" per member. | Ready, needs setup |
| Share my work | Plain-text summary with links, through the phone's share sheet. | Live |
| Profile / public portfolio | Shipped · Verified · Projects stats, shipped work with badges, earlier work, other contributions, vouches, share. | Live |
| Demo Day | Gallery of shipped projects with search and filters. | Live |

## 9. Notifications and inbox

| Feature | What it does | Status |
|---|---|---|
| Inbox | All / Unread / Messages filters, Applications shortcut, mark all read; direct-message conversations at the top. | Live (DM list needs 045) |
| Push notifications | Sent from the database through Expo push for applications, acceptances, mentions, comments, replies, DMs, blocked teammates, badges, shipping and sprint endings. | Live (needs a real build, not Expo Go) |
| Deep links | Each notification opens the right screen; a DM notification opens the chat. | Live |

## 10. Trust, safety and permissions

| Feature | What it does | Status |
|---|---|---|
| Roles enforced on the server | **Outsider:** reads public project info only. **Applicant:** applies, messages the founder. **Member:** tasks, check-ins, discussion. **Owner:** sprints, accept/decline, ship. Every rule lives in Postgres, not the app. | Live |
| Row Level Security | On every table (97+ policies). Tests assert that no table lacks it and that no write policy is open to everyone. | Live |
| Tamper guards | Triggers reject client changes to shipped state, progress dates, join and reinstatement dates, review fields, application attribution and read receipts. Embeddings, GitHub verdicts and GitHub accounts can only be written by the server. | Live (+038–048) |
| Report and block | Report a user or project; blocking hides their projects and stops messages both ways. Administrators review reports in Supabase. | Live |

## 11. Data and performance

Load test: 3,000 users, 5,000 projects, 5,000 roles, 40,000 discovery events, 20,000 DMs, 20,000 team messages and 20,000 notifications. Queries run as a signed-in user (RLS applied), on WebAssembly Postgres, which is slower than Supabase.

| Query | Time |
|---|---|
| Search "quiz" (top 30) | 29 ms |
| Search with a typo "harbr" | 34 ms |
| A Discover page of 50 projects with roles | 4 ms |
| A DM thread (last 50) | 0.5 ms |
| Conversation list | 0.4 ms |
| Team discussion (last 50) | 0.7 ms |
| Inbox (newest 50) | 0.4 ms |
| Embedding similarity across 5,000 projects | 10 ms |
| Recommendation report over 40,000 events | 25 ms |

- Index use is asserted: DM thread, team discussion, inbox and discovery events seek by index. Search uses both its full-text index and its trigram index.
- The app now reads profiles and projects in pages of 1,000, so Supabase's 1,000-row limit no longer silently drops data.

## 12. Quality

| Suite | Result |
|---|---|
| Typecheck (app and Edge Functions) | Clean |
| Unit tests | 198 passing |
| Component tests | 231 passing |
| Database tests (real migrations, simulated users, RLS applied) | 18 suites, 752 checks passing, including 39 new feature checks and 6 load checks |
| Lint | No new errors. 32 errors predate this release. |

**Not verified yet:**
- a signed-in run on a phone against production;
- the Edge Functions running on Supabase. They're typechecked, and their decision logic is unit-tested.

## 13. One-time setup to switch on the "Ready" features

Full steps are in `docs/LAUNCH_SETUP.md`.

1. Run migrations **038**, **039** (on its own), **040**, then **041–048** in the SQL editor (or use `scripts/deploy/migrate.mjs`, see `docs/DEPLOY.md`). `check_migrations.sql` shows what's missing.
2. Deploy the Edge Functions: `embed`, `github-verify`, `github-activity`. Optionally set a `GITHUB_TOKEN` secret.
3. Schedule the embedding sweep (pg_cron, every 10 minutes).
4. Enable GitHub sign-in in Supabase:
   - a GitHub OAuth app;
   - "Allow manual linking";
   - redirect URL `assembly://github-linked`.
5. Make a real build (EAS) to test push notifications.

## 14. Known limitations

- Evidence links are reviewed by teammates. Only GitHub PRs and commits are verified automatically; Figma, docs and live apps are not.
- A message queued offline lives in memory: it is lost if the app is closed before the connection returns.
- The embedding threshold (similarity 0.80–0.88 rescaled to 0–1; was 0.72–0.88 until the real model was measured on a controlled corpus, see tests/unit/rec_semantic_real.test.ts) is still an estimate from a small corpus; re-measure and tune it with the A/B data.
- Showcases are visible to signed-in users only. There is no public web link yet.
- Profiles and projects still load fully into the app, now in pages. Server-side feeds are the next scale step past roughly 10,000 projects.
- Auto-generated handles (e.g. `@buildermwhdsj38`) are unfriendly. A handle step in onboarding is suggested.

## 15. Questions for the reviewer

1. Is teammate acknowledgement plus optional GitHub verification enough to back a public "Verified Builder" badge? Should a GitHub-verified contribution become required for code roles?
2. Is a 50/50 A/B split right at the current user count, or should the embedding group start smaller?
3. Should search results be ranked purely by relevance (as now), or blended with the match %?
4. Which DM rules are right: should any signed-in user be able to message a founder before applying?
5. What should count as "online": the app in the foreground (as now), or recent activity?
