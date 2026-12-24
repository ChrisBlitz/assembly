# Legal and trust readiness: gaps to review before a public launch

**Prepared 22 December 2026 (Stage 4).** This is a list of what is missing or inaccurate, with evidence from the code, so that you (and a qualified lawyer) can decide. **It is not legal advice, and nothing here says Assembly complies with any law.** I have not changed the live Privacy Policy or Terms; they are your documents to approve.

## 1. What already exists (verified in code and in a browser)

| Item | State |
|---|---|
| Privacy Policy and Terms of Service | In the app at `/legal/privacy` and `/legal/terms` (source `src/lib/legal.ts`, dated "November 2026"). Open without signing in. Linked from the sign-up form |
| Account deletion | Settings, "Delete account" (function `delete_my_account`). Removes profile, track record, messages and saved items; projects pass to the longest-standing teammate or are deleted. Tested in the database suite (test D1) |
| Reporting and blocking | Report a person or project (`ReportSheet`), block a person. Reports are readable only by the reporter and by administrators |
| Moderation | Administrators review reports through the SQL editor (`admin_list_reports`, `admin_resolve_report`). **There is no moderation screen** |
| Cookies | A signed-out visitor receives **no cookies and no browser storage** (checked in a real browser on 22 December). A signed-in visitor has the Supabase session stored in the browser's local storage. No analytics or advertising scripts are loaded |
| Error log retention | Browser errors are stored in `client_errors` and deleted after **30 days** (migration 048) |

## 2. Gaps and inaccuracies (each needs your decision)

| # | Gap | Evidence | Why it matters |
|---|---|---|---|
| L1 | **No contact address anywhere.** `SUPPORT_EMAIL` is empty, so the policy's contact line is hidden | `src/lib/legal.ts` line 6 | Users have nowhere to send abuse reports, deletion requests, privacy questions or takedown notices. Most regulators and app stores expect one |
| L2 | **No legal entity or owner named** in either document | `legal.ts` | A policy should say who is responsible for the data and who the terms are with |
| L3 | **The Privacy Policy is written for the phone app.** It speaks of "your phone", a push token, and Expo's push service, and says nothing about the website | `legal.ts` | The website stores the sign-in in the browser; it is hosted by a different provider (Vercel); it contacts GitHub from the browser |
| L4 | **Undisclosed uses of data** found in the code (below) | migrations 041, 042, 044, 048 | A policy should describe what is actually collected |
| L5 | **A sentence that is not accurate:** "Nothing is visible to people who are not signed in." Profile pictures and project covers are served from public storage buckets, so anyone with the picture's address can open it. Until migration 050 is applied, a signed-out visitor can also list the picture file names, which contain user ids (confirmed on production, 22 December) | `supabase/proposed/050_block_privacy.sql`, Stage 3 report S-L2 | Either narrow the claim ("pictures you upload are viewable by anyone with their link") or make the buckets private |
| L6 | **Processors and where data lives** are not listed beyond "Supabase" and "Expo". Missing: the hosting provider, the email sender (not chosen yet), Google and GitHub as sign-in providers, and the **region** of the Supabase project (not recorded anywhere I can see) | `legal.ts`, deploy settings | Needed for any international-transfer statement |
| L7 | **No retention periods** except the 30-day error log. Not stated: how long backups keep deleted data, how long reports are kept, how long usage events are kept | `docs/RECOVERY.md`, `legal.ts` | "Delete my data" must say what happens to backups |
| L8 | **Age rule.** The policy says 13 and over. Some places set a higher age for consent to data processing | `legal.ts` | Needs legal input for the countries you will accept sign-ups from |
| L9 | **Terms lack:** governing law and courts, the legal entity, a copyright or takedown contact and process, how long moderation takes, an appeal route for suspended accounts, and what happens to content after deletion | `legal.ts` | Standard contents of public terms |
| L10 | **Deletion has no signed-out path.** A person who cannot sign in cannot delete their account except by writing to a contact address (which does not exist yet, L1) | `src/lib/auth.tsx` `deleteAccount` | See L1 |
| L11 | **Abuse handling is manual and unscheduled.** Nobody is assigned to read reports, and there is no target response time | `docs/LAUNCH_SETUP.md` | A public site needs a named person and a promise you can keep |
| L12 | **Cookie notice.** Because nothing is stored for signed-out visitors and no tracking is loaded, a cookie banner may not be required, but this must be confirmed for your audience | browser check above | Confirm with a lawyer; do not add trackers without revisiting |

## 3. Data the product collects that the policy does not mention (L4)

| Data | Where | Purpose in the code |
|---|---|---|
| Which projects were shown to you, which you opened, and which recommendation method ranked them (`ranked_with`, `scoring_version`), plus an experiment group | `discovery_events`, migrations 041 and 049 | Measure whether recommendations work (a planned experiment, `docs/RECOMMENDATION_SCORING.md`). Visible only to the person themself (and administrators, in aggregate) |
| Numeric text embeddings of your profile and of projects | `profile_embeddings`, `project_embeddings`, migration 042 | Recommendations. Computed inside Supabase's own function runtime; no third-party model is called |
| Your GitHub numeric id and login (from sign-in with `read:user`), your pull-request and commit counts in a project's repository, and the verdict on each linked pull request | `github_accounts`, `github_activity`, `pulse_checkins`, migration 044 | Verify contributions. Public GitHub data only |
| Browser error reports: message, stack, page address, release, your user id | `client_errors`, migration 048 | Find bugs. Deleted after 30 days |
| Rate-limit counters | migration 047 | Abuse protection |

## 4. Proposed factual additions (for a lawyer to refine; not final wording)

1. **Contact:** set `SUPPORT_EMAIL` (L1) and name the responsible person or company (L2).
2. **Website storage:** "When you are signed in, the website keeps your sign-in in your browser's local storage so that you stay signed in. It sets no advertising or analytics cookies."
3. **Recommendations and measurement:** "We record which projects we show you and which you open, to improve recommendations. Your profile and projects are converted to numbers (embeddings) inside our own database to suggest matches."
4. **GitHub:** "If you connect GitHub we store your GitHub id and username. We only read public information. We use it to check that a pull request you link to was written by your account."
5. **Pictures:** "Profile pictures and project covers you upload can be opened by anyone who has their link."
6. **Error logs:** "If the website fails, we log the error and the page, with your user id, for 30 days."
7. **Hosting and processors:** list the hosting provider, Supabase (and its region), the email provider, and Google and GitHub if their sign-in is on.
8. **Backups:** "Backups may keep deleted data for up to N days" (you choose N after deciding the backup routine).

## 5. What I did not do

I did not publish new legal text, claim compliance with any law, or write guarantees. Items L1 to L12 stay open until you decide them.
