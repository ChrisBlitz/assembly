# Trust, project health & proof of work

What's built, what's deliberately not, and how the rest should be done.

## Built (migrations 008 + 009)

| Area | Mechanism | Tune it in |
|---|---|---|
| Dormant projects | Daily `sweep_project_health()`: no activity for **45 days** → `lifecycle = dormant`. Hidden from Explore by default, ranking ×0.15, not taking applications. Any new activity (update, decision, reject-a-claim) reactivates it via trigger. | `009…sql` → sweep function |
| Unanswered applications | Pending for **21 days**, or on a project that goes dormant → `expired`. Applicant is notified and can re-apply. Owners see a countdown from day 14. | sweep function + `EXPIRY_DAYS` in `applications.tsx` |
| Abandoned projects | A team member can *ask to take over* a dormant project. Owner has **7 days** to approve/decline; silence = automatic transfer. Declining counts as activity (project wakes up). Owners can also hand over directly. The old owner stays on as "Former founder". | `do_transfer`, `sweep_project_health` |
| Ghosting | `leave_project` (member) and `remove_member` (owner) drop the member, **reopen the role they filled**, and notify the owner / removed person. Owners see "No posts for N days" next to teammates quiet for 3+ weeks. | `leave_project`, `remove_member` |
| Contribution credits | `contributions` table, written only by triggers: role, dates, dev-log entries, shipped flag. Survives leaving and project deletion (`project_id` nulls, the name is snapshotted). | triggers in `009` |
| Vouching | `vouch_for()`: both people must have worked on the project ≥1 day, and the project must have a completed milestone (or be shipped). One vouch per pair per project, public and permanent, skills + one line. | `vouch_for` |
| Dev logs | Updates have a type (progress / shipped / blocked / learned, plus **lab session** and **design/firmware revision** for hardware) and an optional link. | `lib/updateKinds.ts` |
| Shipped showcase | `ship_project()`: owner only, needs a GitHub or demo link and a note. Adds to the gallery, flags every active member's credit as shipped, posts a "shipped" log entry. | `ship_project` |
| GitHub signal | Public API only: commits in 30 days, active repos, languages → ✓ on skills "seen in public repos". Labelled as unverified. | `lib/github.ts` |
| Hardware basics | Per-role `remote / hybrid / on-site`, project `location`, typed lab/revision log entries. | role form, `UpdateSheet` |

To test the sweep without waiting: backdate a project (`update projects set last_activity_at = now() - interval '60 days' where id = '…'`) and run `select public.sweep_project_health();` in the SQL editor.

## Not built, and why

**Verifying skills through Figma / GrabCAD / GitHub.**
- *GitHub ownership.* Today the username is self-reported, so activity is shown as a signal, not proof. Real verification = Supabase Auth GitHub provider (you postponed it). Once enabled, store the GitHub `provider_id`, compare it to the linked username, and show a "Verified" badge only when they match. Read activity server-side in an Edge Function with a token, which also removes the 60 req/hour anonymous rate limit.
- *Figma.* Needs an OAuth app (client id/secret only you can create). Use read-only scopes; store file *metadata* (name, last modified, version count), never file contents.
- *GrabCAD* has no public API. Don't scrape. Options that work: Onshape (has an OAuth API), or treat a CAD link in a hardware dev-log entry as a *teammate-attested* artifact (the vouch is the verification).
- Model it as four levels, shown honestly in the UI: **self-reported → linked (signal) → verified (OAuth) → vouched (peers)**. Never merge them into one score.

**Vouch abuse.** Today's guards: first-hand membership, ≥1 day on the project, a completed milestone, one per pair per project. Rings of fake accounts are the real risk. Next steps: cap vouches per account per week, weight a vouch by the voucher's own shipped credits, and ignore vouches between two accounts that only ever appear on each other's projects.

**Public web dev logs.** The app already treats logs as public to signed-in users. A shareable web page needs a public route (the app has `web.output = server`), a read-only view over `projects` + `project_updates`, and an `is_public` flag so owners can opt out.

**Sprints.** There is no sprint object; milestones are the unit. If a contributor leaves mid-milestone, the role reopens and their credit is closed with `left_at`. If you later want per-task ownership, add `milestones.owner_id` and reassign on `leave_project`.

**Hardware sync (next level).**
1. *Revision-pinned milestones:* a milestone can reference the CAD/firmware revision it needs, so remote contributors know which version the lab is building from.
2. *Lab session logs with photos:* add a storage bucket for build photos attached to `lab` entries.
3. *Handoff checklist:* when a `lab` entry is posted, prompt "which open revision did this test?" and flag the revision as validated or failed.
4. *Availability windows:* on-site roles list when the lab is open, so remote people can plan syncs.

---

# Acceptance → team hub (migration 010)

## What happens when an owner taps Accept
1. `decide_application()` marks the role filled, adds the person to the team, **and posts a system message in the team chat** ("👋 Maya joined as Frontend engineer. Say hi!").
2. The applicant gets an in-app notification and a live toast — *"You're in! Patchwork accepted you · Open hub"* — that opens the **team hub** directly.
3. Their dashboard changes in four places: Explore starts with a **Your teams** strip; the Applications card flips from *Pending* to a green *"You're on the team — Open hub"*; the project page shows an **Open team hub** card instead of Apply; their profile records the role as an Active contribution.

## The hub (`/hub/[id]`, members only)
Welcome card from the lead → getting-started checklist → project brief (expectations, time commitment) → **Where the team works** (Discord/Slack first, then repo, Figma, Onshape, Trello, Notion, Drive) → team chat preview → your role + status → sprint → build-credit tracker → roster.

- **Checklist** mixes automatic items (joined a workspace, said hi in chat, first dev-log entry) with the lead's own setup steps. The lead sees how many teammates finished each step.
- **Status** (Onboarding → Active → Quiet) is derived, not self-reported: Onboarding until the checklist is done (max 14 days), Quiet after 21 days without a dev-log entry.
- **Sprints** are lead-started, 1–4 weeks, with a goal. Completing one gives every current member `sprints_completed + 1` on their permanent contribution record.
- Leads edit everything in **Edit hub**; an empty hub shows the lead a "Set up your hub" prompt so the first accepted teammate doesn't land on nothing.

## Team chat (`/chat/[id]`)
Group chat per project, Realtime, members only. It is deliberately the *bridge*: a new person's first contact with the lead happens here, with ice-breaker chips and the Discord/Slack link pinned at the top for when the team moves. Joins and sprint events appear as system lines. Unread state is per-device. No push notifications for messages yet.

## Email on acceptance — not built (needs your account)
Supabase can't send arbitrary email on its own. To add it:
1. Create a Resend (or Postmark) account, verify a sending domain, create an API key.
2. Add an Edge Function `notify-email` that receives a **Database Webhook** fired on `INSERT` into `notifications` where `type = 'application_accepted'`, looks up the recipient's email via the Admin API, and sends the message below. Keep the API key in Edge Function secrets, never in the app.
3. Respect an opt-out: add `profiles.email_notifications boolean default true` and check it in the function.

**Copy**
- *Subject:* You're in — {Project} accepted you 🎉
- *Preheader:* Meet the team and get set up in two minutes.
- *Body:* Hi {FirstName}, {Owner} accepted your application to join **{Project}** as **{Role}**. Your team hub is ready — it has a welcome note, the checklist to get set up, and the team's workspace links. Say hi in the team chat to get started. **[Open your team hub]** — *If the button doesn't work, open Engineered → Explore → Your teams.*
- *Footer:* You're getting this because you applied on Assembly. Manage email notifications in Profile.

Deep link target: `assembly://hub/{project_id}` (the app scheme is `assembly`).


---

# Round 3 additions (migrations 011 + 012)

**Run order:** `011_enum_values_2.sql` first (its own run), then `012_international_and_collaboration.sql`.

- **International:** profiles gain country, time zone, languages, university, degree. Projects gain remote / international flags, country, communication channel and languages. The database now *enforces* "no international applicants" (an application is rejected if the project is local-only and the applicant's country differs) and "recruitment closed".
- **Availability overlap** is computed on the device from the two people's time zones (9–6 workdays). It is a hint, not a guarantee.
- **Direct messages** are limited by the database to people who share a project or have an application between them; owners who are recruiting can message anyone (e.g. suggested teammates) and anyone who receives a message can reply.
- **Shared files** live in a private bucket; storage rules only allow project members. **Covers** use a public bucket.
- **Not built (needs your accounts):** weekly summary emails and saved-search alerts need an email provider and a scheduled job — see the acceptance-email notes above for the same Resend + Edge Function setup. Google/Apple sign-in need provider credentials (Apple also needs a paid developer account).
