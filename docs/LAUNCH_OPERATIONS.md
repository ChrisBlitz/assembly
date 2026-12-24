# Launch operations: feedback, monitoring and incidents

**Status:** the feedback screen is **IMPLEMENTED** in the app; the database table for it is **PROPOSED, not applied** (`supabase/proposed/051_feedback.sql`, tested locally). The monitoring queries are **IMPLEMENTED and tested**; nothing is **switched on**. Prepared 23 December 2026.

## 1. Feedback

### How people give it
- **In the app:** Settings, "Send feedback". They choose a topic, optionally how much it got in their way, and write at least 10 characters. A box says "You may email me about this". It records the page (with ids removed) and the topic, never project or profile content.
- **Until migration 051 is applied** the sheet tells them "Feedback isn't open yet. Please try again in a little while", so nothing breaks. **Do not tell anyone to use it until 051 is on** and you have sent yourself one.
- **Email** to the support address (not yet created) and **in person** during the first 25 users: the richest source. Sit with people; do not guide them.

### Topics (so recurring problems become one count)
Getting started · Finding projects · Applying · Creating a project · Working with my team · Tasks and sprints · Messages · Why I stopped · Something missing · Something else. Severity: small thing, annoying, it stopped me.

### How you read it
After 051: `select * from admin_feedback_summary(7);` (by topic, worst first) and `select * from admin_list_feedback('new');` (the messages; the sender's email shows **only** if they ticked "you may email me"). To triage: `update public.feedback set status = 'triaged', admin_note = '...' where id = '...';`. Statuses: new, triaged, planned, done, wontfix. You must be an administrator (`docs/LAUNCH_SETUP.md`).

### How to decide what to fix (do not build every request)
Score each **problem** (not each message), weekly:

| Factor | Question |
|---|---|
| **Frequency** | How many different people hit it? Three people independently is a pattern; one loud person is not |
| **Severity** | "It stopped me" outranks "annoying" outranks "small" |
| **Stage** | Does it block a step of the core journey (register, onboard, find, apply, build, ship)? Journey blockers come first |
| **Fix cost** | Hours, not weeks. Cheap fixes to journey blockers go first |

Rule: **fix a journey blocker that three people hit before building anything someone asked for.** Feature requests go in a list; build one only when several people independently ask and it removes a blocker. Keep a log (a spreadsheet is fine): date, source, topic, quote, severity, status. **Ask every person who stops using it why**, personally; that one message is the most valuable feedback there is.

### What to look for
Where do people hesitate, re-read, or leave? Is the first screen understood without you? Which words confuse? Which projects get opened but never applied to? Why do applications go unanswered?

## 2. Launch-day and first-month monitoring

`supabase/launch_watch.sql` (read-only, counts only, 12 signals with a rule of thumb each). Thresholds are starting points; adjust after the first week.

| When | What |
|---|---|
| Launch day: every 2 hours, then morning and evening | Run `launch_watch.sql`; look at the uptime monitor (`docs/MONITORING.md`); read `admin_list_client_errors(1)` |
| Days 2 to 14 | Every morning: `launch_watch.sql`, open reports, errors, feedback |
| Weekly | The funnel (`launch_funnel.sql`) and ecosystem (`ecosystem_report.sql`) review in `LAUNCH_PLAN.md` |

| Area | Where you see it | Honest limit |
|---|---|---|
| Availability | Uptime monitor (4 checks) | Needs your account |
| Authentication failures | Supabase, Logs, Auth; signal 3 (unconfirmed accounts) | No alert |
| Backend errors | Supabase, Logs (API, Postgres, Edge Functions) | Manual |
| Application errors | `admin_list_client_errors` and signals 9 and 10 | Browser errors only; a failing server call that the page handles gracefully may not appear |
| Database performance | Supabase dashboard, Reports | Manual |
| **Realtime failures** | **Not measured.** Test it yourself: two browsers, send a message, see it appear. Signal 11 (zero messages with teams present) is a hint | Known gap |
| Registration, onboarding, project and application activity | Signals 1 to 7 and the funnel | |
| Retention | Funnel "returning people" and "active in the last 7 days" | |

**Unusual or suspicious activity** (signals 1, 5, 8, 12): a burst of accounts, a spike of projects from one or two accounts, or several open reports at once. First action: look at **who** (SQL editor, by id). Do not act on a hunch; see section 3.

## 3. Incident response (extends `docs/INCIDENT_RESPONSE.md`)

| Situation | First 15 minutes | Then |
|---|---|---|
| **Site down** | Check the uptime alert, Vercel Deployments; **promote the previous deployment** (instant) | Read logs; fix forward; tell users only if it lasts past a few hours |
| **Nobody can sign in or confirm email** | Supabase status page; Auth logs; check the email sender and the Site URL and redirect settings | Do not change several settings at once |
| **Burst of fake sign-ups** | Look at the accounts; if abusive, delete those accounts (SQL editor); consider tightening rate limits in Supabase Auth settings | Do not turn on CAPTCHA (the app does not support it yet; it would block sign-ups) |
| **A report about harassment or abuse** | Read it; block or remove the content or account (SQL editor); reply to the reporter | Record what you did and when |
| **A privacy incident (someone saw data they shouldn't)** | **Stop invitations. Contain:** revoke the exposure (change the permission, take the page down). Write down what, who, since when | Follow `INCIDENT_RESPONSE.md` "security incident"; notify affected people honestly; get legal advice before announcing |
| **Error spike after a deploy** | Promote the previous deployment | Fix forward |
| **Data loss or corruption** | Stop writes if you can; **do not run fixes on production blindly** | Backup restore plan in `docs/RECOVERY.md` |
| **A post goes badly (public criticism)** | Do not argue. Reply once, specifically and politely; fix what is true | Learn from it |

**After every incident:** write three lines (what happened, what fixed it, what stops it next time) in the incident log. **Decide now who answers**: you, and a named backup if possible. There is no on-call service.

## 4. What is not covered

No automated alerts beyond the uptime monitor (once you create it). No realtime-failure metric. No dashboard. No A/B tooling. Those are for after real use.
