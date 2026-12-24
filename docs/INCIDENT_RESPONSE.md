# Incident response

*For the owner and whoever helps them. Plain steps for the things most likely to go wrong. Read the first two sections once now, not during an incident. Rollback commands are in `docs/PRODUCTION_RUNBOOK.md` (section 9) and `docs/RECOVERY.md`.*

## 1. Where to look first

| What | Where |
|---|---|
| Is the site up and the backend sane? | `node scripts/deploy/health.mjs --env production` (read-only, signed-out probes) and `node scripts/deploy/smoke.mjs --env production --url <site>` |
| Browser errors people hit | In the Supabase SQL editor: `select * from admin_list_client_errors(3);` (last 3 days, grouped). Needs you to be an administrator. |
| Website deploys and runtime | Vercel, the project, Deployments and Logs |
| Database and API errors | Supabase, Logs (API, Postgres, Auth, Edge Functions) |
| Edge Function errors | Supabase, Edge Functions, the function, Logs. Server failures are logged there (the caller only sees a plain message). |
| Which migrations are applied | `supabase/diagnose.sql` (read-only) in the SQL editor |
| Reports from users | `select * from admin_list_reports('open');` |

There is no automated alerting. Check these during the beta once a day. If you want alerts, the smallest step is a free uptime monitor on the site and `health.mjs` run by hand after every change.

## 2. Severity

| Level | Meaning | Response |
|---|---|---|
| P0 | Data exposed to the wrong person, data lost, or nobody can use the app | Stop inviting people now; contain first, then fix |
| P1 | A core step is broken (sign-in, apply, accept, workspace, messages) | Fix the same day; tell beta users if it lasts more than a few hours |
| P2 | Important, with a workaround | Fix this week |
| P3 | Cosmetic | Backlog |

## 3. Scenarios

### The site is down or shows a blank page
1. Run `health.mjs` and open the site in a private window. If the API probes fail, it is Supabase (section: database). If only the site fails, it is Vercel.
2. Blank page with a console error "Missing EXPO_PUBLIC_SUPABASE_URL": the Vercel environment variables are missing or set for the wrong environment. Fix them and redeploy.
3. A bad deploy: Vercel, Deployments, promote the last good one. Then investigate.
4. Verify: smoke test passes, sign in works.

### Nobody can sign in, or confirmation emails do not arrive
1. Supabase, Logs, Auth: look for the error (rate limit, SMTP failure, redirect not allowed).
2. Email not arriving: SMTP provider status and credentials; the built-in sender is rate-limited. Check Authentication, Rate Limits.
3. A link returns to the wrong page or an error: Authentication, URL Configuration. The Site URL and Redirect URLs must include the site's `/sign-in`, `/github-linked` and `/reset-password`. Change one setting at a time and note the old value first (the backup does not hold them).
4. Google or GitHub sign-in fails: the provider's callback must be exactly `https://<project ref>.supabase.co/auth/v1/callback`; the consent screen must be published (Google); "Allow manual linking" must be on (GitHub).
5. Verify by signing up with a fresh test address.

### A migration failed or something looks wrong after one
1. `migrate.mjs` stops at the failing file and says which. Nothing after it ran. The files are safe to re-run: fix the cause, then continue with `--from <number>`.
2. Run `supabase/diagnose.sql` to see exactly what is present (it names every missing object).
3. If the app breaks because of a change: use that migration's rollback (`rollback_049.sql` keeps data). `rollback_041_048.sql` deletes data in the new tables, so take a backup first.
4. If data is damaged: stop writes (tell people), restore the latest verified backup into a new project (`docs/RECOVERY.md`), re-enter the Auth settings, and re-point the app.

### GitHub verification or activity fails
1. Symptom "Couldn't connect GitHub": the provider is off, "Allow manual linking" is off, or the redirect URL is not allowed.
2. Symptom "couldn't reach GitHub" or everything unverified: check the Edge Function logs; the usual causes are GitHub rate limiting (set `GITHUB_TOKEN`, which raises the limit from 60 to 5,000 an hour) or an expired token (rotate it).
3. The app degrades safely: check-ins keep teammate review and the GitHub rows hide. Nothing blocks sprints.
4. A function misbehaving can be disabled by redeploying the previous version; secrets are not affected.

### Someone saw data they should not have (security incident)
1. **Contain:** if it is a function, redeploy the previous version or delete the function; if it is a table or policy, restore the correct policy from the migrations immediately (read-only tables first); if an account is abused, remove it in Authentication, Users. Stop inviting people.
2. **Preserve evidence:** do not delete logs. Note times, accounts and what was exposed.
3. **Rotate what might be exposed:** the `GITHUB_TOKEN`, the `EMBED_SWEEP_SECRET` (and the Vault copy), the OAuth client secrets. If the service-role key may have leaked, reset the project's API keys in Supabase and update Vercel and the functions.
4. **Assess:** use the signed-in policy tests (`supabase/tests/security.test.mjs`) to reproduce; fix the policy in a migration; add a test.
5. **Tell the people affected** plainly, what was exposed and what you did.
6. Record it in the PRD risks table.

### The embedding sweep stops (recommendations stay on the original score)
This is a graceful degradation: Discover keeps working. Check the cron job exists (`select * from cron.job;`), the Edge Function secret and the Vault secret still match, and the function logs. Re-run the schedule statement from `docs/LAUNCH_SETUP.md`.

### A deployment failed
Web: nothing changed for users until a deployment is promoted; fix and redeploy, or keep the old one. Functions: redeploy the previous files. Migrations: see above. Never leave a half-applied change: finish it or roll it back, then run `diagnose.sql`.

## 4. After any incident
Write three lines in `docs/PRODUCTION_READINESS.md` (what happened, how it was found, what changed), add a test if the cause was code, and check the backup is still current.
