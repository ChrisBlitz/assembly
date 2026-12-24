# Monitoring and operations plan (website only)

**Prepared 22 December 2026 (Stage 4).** What to watch, how, and what each signal means. Incident steps are in `docs/INCIDENT_RESPONSE.md`; undo steps are in `docs/PRODUCTION_RUNBOOK.md` section 9 and `docs/RECOVERY.md`. Everything marked **owner** needs an account only you can create. Nothing here has been switched on for production.

## 1. What exists today (verified)

| Signal | How | State |
|---|---|---|
| Browser errors | The web app writes uncaught errors to `client_errors` (route, message, stack, user id), grouped by `select * from admin_list_client_errors(3);` (administrators only). Kept 30 days | **Exists on production** (migration 048 present) but only works once you are an administrator (`admins` row) |
| Backend health | `node scripts/deploy/health.mjs --env production`: Auth up, tables present, RLS on, functions locked down, CORS. Read-only, exits non-zero on any failure | Works now |
| Site health | `node scripts/deploy/smoke.mjs --env production --url <site>`: headers, CSP, deep links, assets, bundle scan | Works once a production site exists |
| Deploy history and logs | Vercel project, Deployments and Logs | After the production project exists |
| API, Postgres, Auth, Edge Function logs | Supabase dashboard, Logs | Exists |
| Abuse reports | `select * from admin_list_reports('open');` | Exists; nobody is assigned yet (Legal gap L11) |

**There is no automatic alerting.** Nobody is told when the site goes down. That is the first thing to fix.

## 2. Set up, in order (owner, about 30 minutes, all free tiers)

1. **Uptime monitor** (UptimeRobot or Better Stack, free). Create four checks, interval 5 minutes, alert by email (and by phone push if offered):

   | Check | URL | Expect | Why |
   |---|---|---|---|
   | Site | `https://<site>/sign-in` | HTTP 200 and the text `Assembly` | The public page loads |
   | Site assets | `https://<site>/robots.txt` | HTTP 200 and `Sitemap:` | Static hosting works |
   | Auth | `https://<project-ref>.supabase.co/auth/v1/health` | HTTP 200 | Nobody can sign in if this fails |
   | API | `https://<project-ref>.supabase.co/rest/v1/` with header `apikey: <publishable key>` | HTTP 200 | The database API answers |

   The Supabase checks also **keep a Free-plan project from being paused for inactivity** (see section 4).
2. **Vercel notifications:** Project, Settings, Notifications: turn on failed-deployment emails.
3. **Supabase notifications:** Project, Settings: turn on any usage and health emails the dashboard offers.
4. **Make yourself an administrator** (`docs/LAUNCH_SETUP.md`) so `admin_list_client_errors` and `admin_list_reports` work for you.
5. **Write down who answers an alert** and by when (Legal gap L11).

## 3. Routine (after launch)

| When | What | Where | Act if |
|---|---|---|---|
| Every morning for the first two weeks | Errors in the last day | `select * from admin_list_client_errors(1);` | A new message with many `people`, or one that appears on sign-in or apply |
| Every morning | Open reports | `admin_list_reports('open')` | Anything open more than a day |
| After every deploy | `health.mjs` and `smoke.mjs` | terminal | Any `FAIL` |
| Weekly | Database size, storage size, egress, monthly active users | Supabase dashboard, Reports and Settings | Above 70 percent of a plan limit |
| Weekly | A backup, copied off the machine | `node scripts/backup/backup.mjs --env production --files`, then `verify.mjs` | The backup does not verify |
| Monthly | Restore drill into a scratch project | `docs/RECOVERY.md` section 4 | It fails |

## 4. Free-plan facts to verify before launch (the plan limits change; check the current Supabase pricing and docs)

These were true when I last looked and are **not verified today**; confirm each in the dashboard:

- **No automatic backups** and no point-in-time recovery. The only safety net is the manual routine above. This is a launch risk, not a detail.
- **Projects with no activity for about a week can be paused** and need a manual restore. Real traffic or the uptime checks above prevent it; check the dashboard.
- **Default email sender is tightly rate-limited** (a few messages per hour). Connect your own sender before signing people up (runbook B2).
- Database size, storage, egress and monthly-active-user caps exist. Your 20 to 50 person first cohort should be far below them; check anyway.

## 5. What an alert means, and the first action

| Alert | Likely cause | First action |
|---|---|---|
| Site check fails | Bad deploy, Vercel outage, domain or certificate problem | Vercel, Deployments: promote the previous deployment (instant) |
| Auth check fails | Supabase incident, or the project is paused | Supabase status page and dashboard; restore if paused |
| API check fails | Same, or an exhausted plan limit | Dashboard, Reports |
| Error spike in `client_errors` after a deploy | A regression | Promote the previous deployment, then fix forward |
| Reports pile up | Nobody assigned | Assign, then `docs/INCIDENT_RESPONSE.md` "Someone saw data they should not have" if it is a data issue |

## 6. Not set up, deliberately

- **A third-party error tracker (Sentry and similar).** It needs an account, a DSN and a privacy decision (it would send stack traces and page addresses to another company, and the policy would have to say so). The built-in `client_errors` log covers the first cohort.
- **Performance monitoring in production.** Run Lighthouse by hand after big changes (Stage 3 results are in `docs/STAGE_3_QA_REPORT.md`).
