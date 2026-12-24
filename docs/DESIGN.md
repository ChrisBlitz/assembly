# Assembly — Design Spec

The source of truth for the UI rebuild. Part 1 is the new direction (fill it in). Part 2 records the current design system. Part 3 lists every screen, with what it must show and do.

**The rebuild rule:** the UI can change completely. Features, data, permissions and backend logic stay as they are. Every feature listed in Part 3 must still exist after the rebuild unless this file says to drop it.

---

## Part 1 — New direction (fill this in)

| Question | Answer |
|---|---|
| Mood / 3 adjectives (e.g. calm, sharp, playful) | |
| Reference apps or sites you like the look of | |
| Light, dark, or both? | Currently dark only |
| Accent colour(s) | Currently blue `#3B82F6` → cyan `#06B6D4` |
| Font | Currently system font |
| Corner style (sharp / soft / very round) | Currently soft (12–16px) |
| Density (airy / balanced / compact) | Currently balanced |
| Navigation (bottom tabs / other) | Currently 4 bottom tabs |
| Screens to merge, split or drop | |
| Anything that must NOT change | |

---

## Part 2 — Current design system

### Colour tokens (`tailwind.config.js`, `src/theme/index.ts`) — light theme, from the Claude Design file

| Token | Hex | Used for |
|---|---|---|
| `bg` | `#F5F4F0` | App background (warm off-white) |
| `surface` | `#FFFFFF` | Cards, sheets |
| `raised` | `#ECEAE4` | Segmented-control track, muted fills, skeletons |
| `line` | `#E3E0D8` | Borders, dividers |
| `ink` | `#17171A` | Primary text, primary buttons, selected chips |
| `mute` | `#45443F` | Body text |
| `faint` | `#6E6C66` | Secondary text, captions, mono labels |
| `accent` | `#C2410C` | Links, badges, progress, highlights |
| `cyan` | `#EA580C` | Gradient end (lighter accent) |
| `live` | `#2E7D4F` | Success, shipped |
| `idea` | `#B45309` | Idea stage, warnings, blocked |
| `danger` | `#B42318` | Errors, destructive actions |

Fonts: **Geist** (400/500/600/700) for everything, **Geist Mono** for small uppercase labels (`label` variant, `font-mono`). The `Text` component picks the font file from the weight class.

### Type scale (`src/components/ui/Text.tsx`)

| Variant | Size / line height | Weight | Colour |
|---|---|---|---|
| hero | 34 / 37 | semibold, tighter | ink |
| display | 28 / 32 | semibold, tighter | ink |
| title | 22 / 28 | bold, tight | ink |
| cardTitle | 21 / 26 | bold, tight | ink |
| section | 18 / 23 | semibold | ink |
| heading | 17 / 22 | semibold | ink |
| strong | 15 / 20 | medium | ink |
| body | 15 / 22 | regular | mute |
| soft | 15 / 22 | regular | faint |
| meta | 13 / 18 | medium | faint |
| caption | 12 / 16 | regular | faint |
| label | 11 / 14 | Geist Mono, UPPERCASE | faint |

### UI components (`src/components/ui/`)

| Component | Purpose |
|---|---|
| Avatar | Photo, or initials on a fallback colour |
| BackButton | Top-left back |
| Button | primary (solid ink), secondary (white + border), ghost, danger; sizes; optional icon; full width |
| Chip | Selectable / removable pill (filters, skills, tasks) |
| CoverArt | Project cover image or generated art |
| DropdownField | Select field |
| EmptyState | Icon, title, message, optional action |
| Field | Labelled text input |
| InlineBanner | Info / warning / error strip |
| LogoMark | Logo |
| PressableScale | Press-down scale animation + haptic |
| Section | Titled content block |
| Sheet | Bottom sheet (most editing happens in sheets) |
| Skeleton | Loading placeholders |
| StageBadge | Project stage pill (Idea, Building, Shipped …) |
| Tag | Small static label |
| Text | Typography variants above |
| UnderlineTabs | Segmented control (white pill on a muted track) |
| TabBar (`src/components/TabBar.tsx`) | Bottom navigation |

### Global patterns
- Loading uses skeletons, not spinners, on lists and pages.
- Every list has an empty state.
- Errors appear in an inline banner, or as caption text in `danger`.
- Edit flows open in bottom sheets. Full-screen pages are used for multi-step forms only.
- Destructive actions ask for confirmation.
- Haptics on press, mostly.
- Accessibility labels are on every interactive element. Tests depend on them, so **keep the labels and their wording when restyling** or update the tests too.

---

## Part 3 — Screens

Navigation: **Home · Discover · Build · Inbox · Profile** (bottom tabs, from the Claude Design file). Create opens from Home and Build. Every other screen is pushed on top.

- Home (`(tabs)/index.tsx`): greeting, current sprint card (progress, your open tasks, Open board), Seats for you (top matches with %), Team activity, get-started guide.
- Discover (`(tabs)/discover.tsx`): the former Feed — search, filters, category chips, cards sorted by match.
- Build (`(tabs)/applications.tsx`): My Projects (Created / Joined), + New Project, Applications.
- Inbox (`(tabs)/inbox.tsx`, also `/notifications`): All / Unread, typed rows, Applications entry.

Legend: 👤 = anyone signed in · 👑 = project owner only · 👥 = team members only

### Getting in

#### Welcome — `src/app/(auth)/welcome.tsx`
- Logo, "Assembly", two-line pitch.
- **Get Started** → sign up. "Already have an account?" → sign in.

#### Sign in / Sign up — `src/app/(auth)/sign-in.tsx`
- Fields: email, password; full name when signing up. Toggle between modes.
- Forgot password? link. Privacy Policy link.
- States: loading, wrong password, email already used.

#### Reset password — `src/app/reset-password.tsx`
- New password field (reached from the email link).

#### Onboarding — `src/app/onboarding.tsx` (once, after sign-up)
Steps, with back navigation:
1. **What can you do?**: skill chips plus "add your own".
2. **Where are you at?**: experience level.
3. **How much time each week?**: "A rough guess is fine."
4. **What do you want to build?**: interest chips plus "Something else?".
5. **Matches**: recommended projects, each with "Why this fits you", **View**, **Apply**. Also "Or start your own project".

---

### Tab 1 — Feed — `src/app/(tabs)/index.tsx` 👤
- Search: "Search projects, skills, roles, topics…" with a clear button.
- Filter chips (All + categories), plus **Clear all**.
- Project cards show:
  - cover;
  - title and one-line pitch;
  - stage badge;
  - roles needed;
  - remote / international tags.
- No exact matches → "Closest options" list.
- Empty states: "No projects yet", "No matches".

#### Project page — `src/app/project/[id].tsx` 👤
- Hero: cover, title, pitch, stage badge, tags (Remote, International, Shipped).
- Problem & solution, **In V1**, **Out of scope**.
- **Roles Needed**: a row per role with **Apply**. Alternatives: "No open roles right now", "Recruitment is closed for now", "This project is dormant".
- **Collaboration**: remote / on-site, hours per week, timeline.
- **The plan** (roadmap):
  - milestones grouped by phase, each with progress, date and status (done / active / next / planned / waiting);
  - "waiting on X" dependency, overdue mark;
  - opens a full roadmap sheet.
- **Team** list.
- **Updates / Announcement** feed. 👑 **Post an update**.
- 👑 **Suggested teammates**.
- **Similar projects**.
- "More options": share, save, report, block.
- 👥 entry to the Workspace. 👑 entry to Edit project.

#### Apply — `src/app/apply/[id].tsx` 👤
- Pick a role (if several).
- **What will you ship in Week 1?** (required). **Write it for me — I'll edit** helper.
- Optional:
  - About you;
  - highlight your skills;
  - show past work;
  - links (GitHub etc.), with **Add another link**.
- **Edit / Preview** toggle, then submit.
- Success: "Application sent" with **Back to project** and **Browse more projects**.
- States: "No open roles", "Project not found".

---

### Tab 2 — Projects — `src/app/(tabs)/applications.tsx` 👤
- Title "My Projects". Segments: **Created** / **Joined**.
- Project cards → project page or workspace.
- **New Project** button.

#### Applications — `src/app/requests.tsx` 👤
- One list: received applications (to my projects) and sent ones.
- Each shows person / project, role and status (pending / accepted / declined). **Withdraw** on my own pending ones.
- Empty: "No applications".

#### Applicant review — `src/app/applicant/[id].tsx` 👑
- Who they are, **Applying for**, **Their note**, **Week 1 deliverable**.
- Highlighted for this role, all skills, availability, links, GitHub, proof of work, track record, team fit.
- **Accept**, **Decline**, **Close**. **View full portfolio**.

#### Sprint Workspace — `src/app/workspace/[id].tsx` 👥
The team's working area. Non-members see "Only the team can open this".

**Header**: "SPRINT WORKSPACE", **Sprint N**, roadmap week ("Week 3 of 8"), days left in the sprint.

**Before Sprint 1** — Start Sprint card (`StartSprintCard`):
- readiness checklist (team members);
- sprint length (max 30 days);
- 👑 **Start sprint**.

**Launchpad** (`LaunchpadBar`): quick links to GitHub, Figma and Discord/Slack. Only the links that were provided are shown.

**Roadmap board** (`RoadmapBoard`):
- Milestones with week range, deadline and progress (derived from tasks).
- Tasks with status **To Do → In Progress → In Review → Done**, plus a **blocked** flag, owner and due date.
- Moving tasks:
  - owner: any move;
  - members: their own tasks, with server rules.
- 👑 Task sheet (`TaskSheet`): create / edit / delete a task, assign owner, due date.
- 👑 Milestone sheet (`MilestoneSheet`): add / edit / remove / reorder milestones.

**Weekly Pulse Check**:
- My card (`PulseCheckCard`): this week's status, or a prompt to check in. Cycle resets Sunday 12:00 UTC.
- Check-in sheet (`CheckinSheet`):
  - kind: **Completed / In Progress / Blocked**;
  - summary;
  - for Completed, **evidence type** chips (code, design, document, demo …), a link and **"My part"** (required);
  - **Need help** toggle;
  - pre-filled from my task activity.
- Team table (`PulseCheckTable`):
  - each member's status this week, check-in counts and missed-streak warning;
  - flagged members, with 👑 **Reinstate**;
  - review button per person;
  - task activity.
- History sheet (`CheckinHistorySheet`):
  - a person's past check-ins with review status (**Pending / Acknowledged / Disputed / Clarification requested**);
  - reviewers can **Acknowledge**, **Dispute** (with reason) and **Ask to clarify**;
  - the author can clarify;
  - 👑 resolves disputes;
  - event history.
- Contribution card (`ContributionCard`): "My contributions", with check-ins, completed and acknowledged counts.

**End of sprint**:
- Banner "The sprint has ended".
- 👑 Next Sprint sheet (`NextSprintSheet`): sprint review notes, next sprint length (≤30 days), focus.
- **Past sprints** list with their reviews.

**Shipping**: "Ready to launch?", then 👑 **Ship the project**. Shows which members earn a badge and why or why not (badge rules are server-side).

---

### Tab 3 — Create — `src/app/(tabs)/create.tsx` 👤
A 4-step wizard: **Details → Roles → Roadmap → Review**, with a progress indicator and back / next.

1. **Details**
   - **Start from a template**.
   - Cover image (optional; generated if skipped).
   - Project Title, One-line pitch, Problem & solution, In V1, Out of scope (all required).
   - Category, Project Stage, Technologies.
   - Collaboration: Remote / On-site, Local applicants only / International welcome.
   - Hours per week, Expected timeline, Proposed sprint length.
   - Tool links (all optional): GitHub repository, Figma canvas, Discord or Slack invite.
2. **Roles**: 1 to 4 roles, each with a name and "What will this person do?".
3. **Roadmap** (`RoadmapEditor`)
   - Box: "Suggested by Assembly for a [web app / mobile app …]", plus **Suggest again from my description**.
   - Per milestone:
     - number, week range, move up / down, remove;
     - title, "What does done look like?";
     - From week / Done by week steppers;
     - starter task chips (removable), plus an "Add a task" input.
   - **Add a milestone**. Validation errors.
4. **Review**: summary of everything, then **Approve roadmap & publish**.

- Success: "People can now find it and apply to your roles", with **View project** and **Create another**.

#### Edit project — `src/app/edit-project/[id].tsx` 👑
- Sections:
  - Basics;
  - Cover image;
  - Stack & stage;
  - Team & milestones;
  - Collaboration;
  - Links.
- **Accepting applications** toggle ("Turn off to close recruitment").
- **Ready to ship?** → Ship project.
- **Danger zone**: Delete project (confirm).
- "Only the owner can edit" for others.

---

### Tab 4 — Profile — `src/app/(tabs)/profile.tsx` 👤
- Avatar, name, headline. Stats: **Projects · Collaborators · Updates**.
- Skills (or "Add your skills — They help teams find you."), Interests.
- **Track record**, **Shipped work** ("Ship something to feature it here"), **Past work**.
- Links:
  - Your Projects;
  - Saved & recently viewed;
  - Demo Day;
  - GitHub;
  - Notifications;
  - Settings;
  - Public view.
- **Edit Profile**, **Log out**.

#### Edit profile — `src/app/edit-profile.tsx` 👤
- Photo ("Photos save instantly") and fallback colour.
- Name, Headline, Bio.
- Skills, Interests, Experience level, Availability.
- Education: University, Degree / major.
- Location & languages: Country, Time zone, Languages.
- Preferred way to communicate, social handles.
- Previous work: add / remove past projects.
- Blocked people, Privacy Policy, Terms of Service.
- **Delete account**.
- "Unsaved changes" guard on leaving.

#### Public profile — `src/app/u/[id].tsx` 👤
- How others see you: avatar, headline, skills.
- **Shipped work** (with badges), **Earlier work**, **Other contributions**, **Vouches from teammates**.
- **Share portfolio**. More options: report / block.
- Empty: "Nothing shipped yet". Missing: "Profile not found".

---

### Other screens

| Screen | File | Contents |
|---|---|---|
| Notifications | `src/app/notifications.tsx` | List of who, what and when, with an unread marker. **Mark all as read**. Empty: "You're all caught up". |
| Saved & recently viewed | `src/app/library.tsx` | Saved projects plus recently viewed. |
| Demo Day | `src/app/shipped.tsx` | Public gallery of shipped projects. Search ("name, technology or idea") and filter chips. |
| GitHub Sync | `src/app/github-sync.tsx` | GitHub username field, "Connected as …", **Feature on your profile** toggle, **View on GitHub**, **Disconnect**. |
| Legal | `src/app/legal/[doc].tsx` | Privacy Policy / Terms text. |

There is no admin screen. Reports are handled in Supabase (`admin_list_reports`, `admin_resolve_report`).

---

## Part 4 — Rebuild checklist

- [ ] Fill in Part 1.
- [ ] New tokens go in `tailwind.config.js` **and** `src/theme/index.ts` (keep them in sync).
- [ ] Restyle `src/components/ui/*` first. Most screens inherit the change.
- [ ] Then rebuild screens one at a time, keeping every feature in Part 3.
- [ ] Keep accessibility labels (or update tests).
- [ ] After each screen, run `npm run typecheck`, the unit tests and the component tests.
- [ ] Check the web version too (keep `darkMode: 'class'` in `tailwind.config.js`).
