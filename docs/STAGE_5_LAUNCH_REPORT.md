# Assembly: Stage 5 launch report (website only)

**Date:** 23 December 2026 · **Scope:** the public Assembly website. No mobile work.

## 0. The honest headline

**The public launch has not happened and cannot happen yet.** The brief says Stage 4 is complete. It is not: the website is **not on production** (no domain, no production hosting project, no email sender, and no go-ahead yet for the live database changes). So there is no public site to verify, no real users, and **every user number in this report is zero or absent, not estimated**.

What I did: everything that does not need those four things. I built and tested the measurement, wrote the launch materials, and prepared the strategy, feedback loop and monitoring. **I published nothing, contacted no one, spent nothing, and did not touch production.**

### Status vocabulary used below

| Label | Meaning |
|---|---|
| **Prepared** | Written or designed; not in use |
| **Implemented** | Built into the code or scripts; tested; not running on real users |
| **Published** | Live to the public. **Nothing is published.** |
| **Verified** | Checked by actually running it. The kind of evidence is stated |
| **Awaiting your approval** | I must not do it without your yes |
| **Awaiting real-user results** | Cannot be known until real people use the live site |

## 1. Public website launch status

| Item | Status |
|---|---|
| Production site live at a real domain over HTTPS | **Not done.** Blocked: domain, hosting project (yours) |
| The **preview** site (the stand-in I can test) | **Published to preview only**, noindex, smoke checks pass |
| Core journey verified on a live production site | **Not possible** (no site). See section 2 |
| Launch gate list (`LAUNCH_MATERIALS.md` section 8) | **0 of 10 boxes can be ticked today**; first blockers are domain, support email, email sender, 8 real projects |

## 2. Website verification (what I could and could not check)

The brief asks for 14 checks on a production site. None can be a production result. Honest state:

| Check | Result | Evidence |
|---|---|---|
| Site accessible, HTTPS | **Not on production.** Preview: yes, HTTPS, headers and CSP verified | Smoke checks, `curl` |
| Registration and login | **Not verified on real accounts.** Preview wrong-credential, offline and protected-route behaviour verified (Stage 3) | Real preview Auth, no account created |
| Onboarding, discovery, project creation, applications, building, messaging, notifications, account settings | **Verified only on the offline demo backend and by automated tests** (Stage 3 and component tests). **Not on real services** | Browser audits, 302 component tests |
| GitHub integration | **Not working on production** (provider off, functions not deployed). Unverified with a real account anywhere | Stage 4 probes |
| Account deletion | **Verified in the database test suite** (and now also cascades feedback); **not on a real account** | Database tests |
| No development or mock data exposed | **Verified for the production build** (bundle check: no demo data, no secrets) | `build-web.mjs` |
| No critical production errors | **Unknown.** There is no production traffic to produce errors | |
| Brand-new user's view | I looked at the signed-out sign-in page (explains Assembly in one sentence and five steps) at desktop and phone width. A signed-out visitor **cannot see any project** (projects require sign-in), so the first impression depends entirely on that page | Screenshots, section 3 |
| Known critical security or data-integrity problems | **None found above Low** in Stage 3 and 4; two Low items are fixed only by SQL I have not applied (migration 049 and `proposed/050`) | Stage 3 and 4 reports |

**Do not launch until the real-account run passes** (`docs/DEPLOY.md` section 4, using `scripts/beta/acceptance.mjs`).

## 3. Public website presentation

- **Verified in a browser (preview):** the sign-in page says *Build real projects with real teams* and lists Discover projects, Apply to a role, Build together, Ship verified work, Showcase your contributions. No horizontal overflow at 1440 or 390 wide. The dead "GitHub, coming soon" button is gone and Google appears only when the provider is enabled (Stage 4).
- **Reviewed, not changed:** empty states ("No projects yet. Be the first to publish one and start finding teammates." is honest), onboarding, discovery and project pages (Stage 3 responsive and accessibility passes).
- **One real conversion risk, not fixed:** a visitor must create an account before seeing any project. Many students will not sign up for something they cannot see. A read-only public view of a few projects would help, but it **changes who may read data** (the privacy policy says nothing is visible when signed out), so it needs your decision and a security review. I did not build it.
- **Positioning sentence from the brief** ("where students discover meaningful projects, find collaborators, build together and turn their contributions into verified proof of work"): used in spirit throughout the materials; I avoided "verified" wherever a claim is not yet true on production (GitHub checking).

## 4. Analytics

| Item | Status |
|---|---|
| Funnel defined: Visitor → Registered → Onboarded → Profile ready → Project interaction → Applied or created → Active collaborator → Shipped | **Prepared** (`docs/ANALYTICS.md`) |
| Funnel report with conversion between every step, plus activity counts (applications submitted and accepted, projects created and joined, sprint participation, tasks completed, contributions, shipped, returning users) | **Implemented** (`supabase/launch_funnel.sql`) |
| Funnel arithmetic and event recording | **Verified on synthetic data** (21 checks: known answer at every step; events are self-only; signed-out visitors record nothing; counts only; read-only) |
| Visitors and sign-up page views | **Implemented but OFF** (`ANALYTICS=vercel` option in staging; cookieless). **Awaiting your approval** (and check Vercel's plan and limits: I did not verify pricing) |
| Events arrive correctly from the real website | **Awaiting real-user results** (needs real accounts) |
| Privacy | Counts and labels only; no names, emails or content; signed-out visitors receive no cookies (verified); the page counter, if enabled, needs one line in the privacy policy |

**Do not quote any number until the real-account cross-check in `ANALYTICS.md` section 6 passes.**

## 5. Initial project ecosystem

**Prepared** (`docs/LAUNCH_ECOSYSTEM.md`): rules (no fake users, projects, activity or contributions), a "launch-ready" bar (clear objective, defined MVP, specific roles, 2 to 20 hours a week, 3+ milestones, active owner, recruiting), and how to recruit 8 to 12 real projects personally. **Implemented:** `supabase/ecosystem_report.sql` scores every project against the bar and lists what each owner should fix (names and yes/no flags only; 9 tests pass). **Nothing was created on production.** I cannot see whether the 13 projects there are real or test data; run the report to find out and remove any test data before launch.

## 6. Launch materials

**Prepared** (`docs/LAUNCH_MATERIALS.md`): Reddit post, LinkedIn announcement, university Discord description, two direct-invitation messages, three-length product explanation, a 12-question FAQ, and a fair comparison with LinkedIn and job platforms, plus a table of claims I may and may not make and a 10-item gate list. **Not published. All awaiting your approval.** No user numbers, no results, no testimonials, nothing about price (no decision exists), and the GitHub-checking claim is held back until it is live and tested.

## 7. Distribution channels

**Prepared** (`docs/LAUNCH_PLAN.md`): 13 channels, each with audience, relevance, rules, approach and limits. **What I verified and what I did not:**
- Hacker News Show HN rules: verified from Hacker News's own pages (must be something people can try; sign-up and landing pages don't count). **Recommendation: not yet**, because Assembly needs an account.
- Reddit: only third-party guides were available. They say moderators set the real rules, a 9:1 norm exists, and **a third-party source says r/webdev allows projects only on Showoff Saturday**. I could **not** verify r/SideProject, r/csMajors, r/learnprogramming, r/cscareerquestions, r/EngineeringStudents or r/startups. The plan says **read each sidebar on the day and ask a moderator**.
- Discord and hackathon rules are per server and per event; I verified none.
- Product Hunt and Indie Hackers: not researched; marked "later".
- No paid ads. No contact with any community has been made.

## 8. Early-user targets and acquisition (targets, not forecasts)

| Phase | Target | Gate |
|---|---|---|
| 0 | 8 launch-ready real projects, live site, monitoring, feedback channel | The gate list |
| 1 | **First 25 legitimate users** (confirmed email, onboarded, profile ready), at least 10 who applied or created a project | At least 3 teams start a sprint, or you know why not |
| 2 | 50 | Funnel steps not collapsing |
| 3 | 100 | A first project shipped |

North-star measure: **active teams** (a sprint in progress with a task or check-in finished in the last 14 days), not registrations. **Biggest likely bottlenecks (hypotheses, not findings):** an empty Discover, the 8-step onboarding, the new real-answer bar when applying, slow or absent founders (applications expire at 48 hours), and teams that form but never start a sprint. The funnel shows where each would appear. **Actual acquisition numbers: none. Awaiting real-user results.**

## 9. Feedback and retention

| Item | Status |
|---|---|
| In-app "Send feedback" (Settings): topics follow the journey (getting started, finding projects, applying, creating, working with my team, tasks and sprints, messages, why I stopped, something missing, other), severity, message, consent to be contacted | **Implemented** (4 component tests). **Deployed to preview** |
| The database table behind it | **Proposed, not applied** (`supabase/proposed/051_feedback.sql`; 13 checks pass: private, only your own, flood-limited, admin-only reading, email shown only with consent, deleted with the account). **Awaiting your approval** |
| Until the table exists | The app says "Feedback isn't open yet" instead of failing (tested) |
| Prioritisation (frequency, severity, journey stage, fix cost; fix journey blockers that three people hit before building requests; ask every person who leaves why) | **Prepared** (`docs/LAUNCH_OPERATIONS.md`) |
| Real feedback | **Awaiting real-user results** |

## 10. Monitoring after launch

**Implemented:** `supabase/launch_watch.sql` (12 signals each with a rule of thumb: sign-up bursts, unconfirmed emails, onboarding, projects, applications, expired applications, open reports, browser errors, messages; 6 tests). **Prepared:** launch-day and first-month schedule, incident response (site down, sign-in, fake sign-ups, abuse reports, privacy incident, error spike, data loss, a post that goes badly). **Not switched on:** uptime monitor and alerts (your accounts, `docs/MONITORING.md`). **Known gap:** realtime failures are not measured; test it by hand.

## 11. Tests and build (final run)

| Check | Result |
|---|---|
| TypeScript | clean |
| Lint | 52 errors, 68 warnings: **same as before Stage 3.** (I added one error with the feedback sheet, found it, and fixed it) |
| Unit tests | 301 passed, 0 failed (the known load-sensitive speed test fails only when the machine is busy) |
| Component tests | 302 passed (20 suites) |
| Database tests | 28 suites, **859 checks, 0 failed** (+49 new: funnel 21, ecosystem 9, feedback proposal 13, launch watch 6) |
| Preview deploy | **Published to preview only** (not production); smoke checks pass; still `noindex`; sign-in page verified live. The signed-in Settings, Send feedback screen could not be opened live (needs an account); it is covered by component tests |

## 12. What awaits your approval (nothing happens without a yes)

1. Posting, messaging or contacting anyone (every item in the materials).
2. Applying migration 051 (feedback), 049 and `proposed/050` on production, in the order in `STAGE_4_DEPLOYMENT_REPORT.md`.
3. Switching on the page counter (check Vercel's plan and cost first).
4. Any production change: domain, hosting project, email, functions, deploy.
5. The public read-only project view (a product and privacy decision).

## 10b. Outstanding limitations

No production site; no real users; no real-account verification of any journey step; production migration state unconfirmed (run the two read-only checks); no support email or reviewed legal text; no alerting; Reddit, Discord and hackathon rules unverified; visitor and sign-up counts need the page counter; realtime failures unmeasured; Stage 3 accessibility items still open.

## 13. Completion assessment

**Stage 5 is not complete, and I am not claiming a launch.** Completion required a live site, a working journey, running analytics and real users; none exist. **Ready and waiting:** the measurement, the strategy, the materials, the feedback loop and the monitoring. **First real action:** the owner steps in `STAGE_4_DEPLOYMENT_REPORT.md` section 10, starting with the read-only migration check, a domain and a support email. After the real-account run passes and 8 real projects exist, tell me and I will help you through phase 1 step by step.
