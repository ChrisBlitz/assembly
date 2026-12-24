# Product analytics (privacy-first)

**Status:** the funnel report and its tests are **IMPLEMENTED** and verified on a synthetic cohort. The visitor counter is **IMPLEMENTED but OFF**. **Nothing has run on real users, so there are no real numbers yet.** Prepared 23 December 2026.

## 1. Principle

Measure the journey, not the person. Everything below is either **counted from records the product already needs** (applications, projects, tasks, check-ins) or **a cookieless page counter**. There is no tracking script that follows people, no third-party analytics account, no fingerprinting, and no capture of messages, project text or profile content.

## 2. The funnel

**Visitor → Registered → Completed onboarding → Profile ready → Project interaction → Applied or created → Active collaborator → Shipped contribution**

| Stage | Where the number comes from | Notes |
|---|---|---|
| Website visitors | The page counter (section 4) | Not in the database. **Off until you switch it on** |
| Registration starts | Page counter: views of `/sign-in` | A proxy: it also counts people who came to log in. The free tier cannot count button clicks |
| Registered | `profiles` (one row per account) | Real count |
| Completed onboarding | `profiles.onboarded_at` | Real count |
| Profile ready | skills, bio of 20+ characters, headline, interests | An approximation of the app's own "ready to apply" score. **Stated, not exact** |
| Project interaction | `activation_events` "first_project_viewed", or any discovery "open" | Real count |
| Applied or created | `applications` or `projects` | Real count |
| Active collaborator | On a team whose project has started a sprint, and finished a task or a check-in | Real count |
| Shipped contribution | On the team of a shipped project | Real count |
| Returning people | Active on 2+ different days at least a day apart (browsing Discover, applying, tasks, check-ins, updates, messages) | Derived from existing timestamps; no extra tracking |

The report is **strict**: a person counts at a step only if they passed every step above. It shows, for each step, the number and the percentage of the previous step and of all registered. It also returns separate counts: applications submitted and accepted, projects created, projects joined, people who joined someone else's, projects that started a sprint, tasks completed, contributions submitted and acknowledged, projects shipped, returning people, people active in the last 7 days.

## 3. How to run it

`supabase/launch_funnel.sql`: paste into the Supabase SQL editor (production or preview). It changes nothing. Two settings at the top: `exclude_ids` (put your own and test accounts' ids here so they do not distort the numbers) and `since` (count only people who joined on or after a date; use it for weekly cohorts). Production lacks migration 049's account-kind marker, so **excluding yourself by id is the only way to exclude internal accounts there.**

## 4. Visitors and registration starts (opt-in; off by default)

- Option: **Vercel Web Analytics.** Cookieless, no personal data, no cross-site tracking, served from your own site (so the site's security policy needs no change).
- **To switch on (you, in two places):** (1) Vercel, the production project, Analytics tab, Enable. (2) `ANALYTICS=vercel` in `deploy/production.env`, then rebuild and stage. The staging step prints `page counter: vercel` when it is on and `page counter: off` otherwise.
- **Check the plan and its limits in the Vercel dashboard before enabling. I have not verified pricing or the event allowance, and I did not enable anything.** If it needs a paid plan, that is a billing decision for you.
- **Add one sentence to the privacy policy** (gap L4 in `docs/LEGAL_REVIEW_DRAFT.md`): the site counts page views without cookies or personal data.
- If you prefer no third party at all, leave it off. The funnel from "Registered" onward is unaffected; you lose only visitors and sign-up page views.

## 5. What is deliberately NOT collected

Names or emails in any metric; message text; project descriptions; profile content; IP addresses beyond what the hosting provider logs for operations; any cookie for signed-out visitors (verified: none); any identifier that follows a person across sites. The reports return counts and labels only; the tests check that.

## 6. Verifying the numbers before relying on them

| Check | How | Status |
|---|---|---|
| The funnel arithmetic is right | `supabase/tests/funnel.test.mjs`: a cohort with a known answer at every step, 21 checks | **Verified (synthetic data)** |
| Events are recorded only for yourself | Same file, E4 and E5: nobody can record events for someone else; signed-out visitors record nothing | **Verified** |
| The report returns counts only and cannot change data | Same file, P1 and P2 | **Verified** |
| Events arrive from the real website | **Not verified.** Needs real accounts: browse Discover, open a project, apply; then run the report and see the counts move by exactly that | **Awaiting real accounts** |
| The page counter records visits | **Not verified.** Needs it switched on; visit `/sign-in` in a private window and see one view in the Vercel dashboard | **Awaiting your approval** |
| Cross-check | Registered in the report should equal the number of rows in Authentication, Users (minus unconfirmed); applications should equal what founders see | **To do on first real data** |

**Do not quote any number externally until the real-account checks above have passed.**

## 7. Known limitations

- Visitor and sign-up-start numbers are page views, not unique people, and not conversions.
- "Profile ready" is an approximation. "Returning" is derived from activity; a person who only reads and never acts on a day is not counted.
- Time to convert (for example, signup to first application) is not in this report; the older `activation_summary` view has a median for the first application.
- There is no automated dashboard. This is a SQL report for the first cohort; a dashboard is worth building only once real numbers exist and you know which ones you check weekly.
