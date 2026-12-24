# Track record and shipped projects: audit (22 December 2026)

**Short answer:** most of what was asked for already exists and is enforced by the database. The real gaps are a public shareable profile (needs your privacy decisions), one inconsistency in how "counted" work is decided, and endorsements being per project rather than per contribution. This audit maps each of the six goals to what is built, where it lives, and what is missing. Nothing here was invented: every row points at code or a migration.

## 1. Project contribution history: BUILT
| Asked for | Where | Notes |
|---|---|---|
| Which projects someone was on | `contributions` table (written **only by database triggers**, no insert policy for people); `useTrust()`; `ContributionsList`; web profile "Shipped and past projects" | The row survives leaving and deleting the project (name is snapshotted) |
| Role | `contributions.role_title` | |
| Contribution period | `joined_at`, `left_at`, `ended_reason` (left or removed) | Shown as "Role · Mon YYYY – Mon YYYY / now" |
| Whether it shipped | `contributions.shipped`, set by `ship_project()` for every active member | |
| Responsibilities | the role's own description lives on the project; the person's own words are `summary` | Shown as "In their words" (labelled self-written) |

Changed in this pass (web profile): shipped work now comes first and is the centerpiece; every project card shows the person's role and period; past projects the person typed in are labelled **Self-reported**.

## 2. Verified contributions: BUILT, with one inconsistency
- **Tied to real activity:** counts come from triggers (updates posted, tasks finished, check-ins). Nobody can edit them (`contribution_events` is append-only; attribution and review outcomes are protected by guards, migrations 033/037/038).
- **Owner and teammates confirm:** `confirm_contribution()` (015): not your own, only people who worked on the project, not within a day of joining, only if something is recorded. The newer **check-in review** (033/037) lets an eligible teammate Acknowledge or Ask to clarify a specific contribution; the **Verified Builder badge** needs 7+ days on the team and one acknowledged contribution from someone else (038).
- **GitHub evidence:** `github-verify` checks the work exists in the project's repo, was authored by the OAuth-proven account, was made after joining, and is not claimed by anyone else (044).
- **Preventing credit without contributing:** being on a team is "listed" and never counts (`creditFor` in `src/lib/trust.ts`).

**Inconsistency found.** `creditFor` also lets a person's **own recorded activity** count toward their stats ("Active contributor": 3 or more updates, tasks or check-ins across a week) with **no second person involved**, while the Verified Builder badge and the "Verified contributions" list require someone else's acknowledgement. Someone could post three small updates over a week and have the project count. This is an explicit earlier design choice (tested in `tests/unit/collaboration.test.ts`), so I did **not** change it. **Decision for you** (section 8).

## 3. Project showcase: BUILT
`/showcase/[id]` and the profile cards show: description or the shipped note, technologies, GitHub repository (with repo line), demo, up to six screenshots, cover, and a per-person list of **acknowledged** contributions with who acknowledged each (037/038). The owner can edit it (`ShowcaseGallery`). The "what the team built" versus "what this person did" separation exists on the showcase page; there is no standalone **case study** (problem, solution, challenges, lessons).

## 4. Team vouches: BUILT, per project
`vouch_for()` (009/015): both people worked on the project, at least a day, something recorded, the project completed a milestone or shipped, one vouch per pair per project, a few skills and one line, public and permanent. It cannot be given to yourself or a stranger, so it is not a popularity count. **Gap:** a vouch is tied to a project, not to one specific contribution; changing that needs a migration.

## 5. Profile presentation: PARTLY BUILT
Built: profile and portfolio, past projects, GitHub, badges, Demo Day, a share sheet. Changed now: shipped work first. **Not built:** a **public** shareable profile or project link. Everything is visible only to signed-in people today (`docs/PRD.md` 5.8, 5.15, 8.19). This needs a public handle, per-project visibility, and a read-only public view that excludes messages, applications and team-only data, plus an off switch. I will not build it without your decisions (section 8).

## 6. Trust: verified versus user-provided
Labels already present: "Confirmed", "Active contributor", "On the team", "In their words" (self-written), and now "Self-reported" on typed-in past projects. Recorded numbers (dev-log entries, tasks, check-ins) are system-recorded; the summary and past projects are self-written. Abuse limits (047) cap messages, updates and applications per person. **Not solved by design:** two accounts that are friends can acknowledge each other's trivial work; the defences are the 7-day rule, "not yourself", the contributor history being public to teammates, and GitHub verification for code. A cap on vouches per account per week is still a suggestion.

## 7. Duplicates to be aware of
There are two verification paths: the older `contribution_confirmations` ("Confirm their work", 015) and the newer check-in review (033/037) that the Verified Builder badge uses. They overlap. They should be merged into one story (the newer one) before a public profile, so the public page shows one clear definition of "verified".

## 8. Decisions needed before the remaining work
1. **Public profile:** may a person publish a public page? Per-person switch, per-project switch, and which fields (name, handle, shipped projects, role and period, acknowledged contributions, skills; never messages, applications or private data). Needs a migration, a public handle in onboarding and a public route.
2. **The "counted" rule:** should stats count only work a second person has confirmed or acknowledged (consistent with the badge), or keep today's rule (3 recorded actions across a week)?
3. **Vouch granularity:** tie a vouch to one acknowledged contribution (a migration, the strictest) or keep it per project.
