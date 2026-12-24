# Private beta (20–50 students): acceptance, known issues, launch day, rollback

Do **not** invite anyone until every box in section 1 is ticked on the **production** deployment. Deployment steps are in `docs/DEPLOY.md`; the safety and test reports are in `docs/PRODUCTION_READINESS.md`.

## 1. Go / no-go checklist (all must pass)

**Infrastructure** (owner)
- [ ] A backup of production exists (`node scripts/backup/backup.mjs --env production --files`, verified, copied off the machine) and the restore drill has passed once on a preview project (`docs/RECOVERY.md` §4). (The Free plan has no automatic backups.)
- [ ] `supabase/diagnose.sql` on production shows every migration 038–048 as APPLIED.
- [ ] Migrations 038–048 applied on production; `node scripts/deploy/health.mjs --env production` passes.
- [ ] Edge Functions deployed; `ALLOWED_ORIGINS` is the exact site origin; `ALLOW_LOCALHOST` and `ALLOWED_ORIGIN_PATTERNS` are **not** set.
- [ ] Embedding sweep scheduled and has run once (`select * from cron.job_run_details order by start_time desc limit 5;`).
- [ ] GitHub OAuth works (connect on a test account; the profile shows the account).
- [ ] SMTP is a real sender; **Confirm email is on**; a sign-up and a password-reset email both arrive (check spam too).
- [ ] The site is on its own domain over HTTPS; `node scripts/deploy/smoke.mjs --env production --url https://<site>` passes.
- [ ] Uptime checks on the site and on `https://<ref>.supabase.co/auth/v1/health` are running.

**Real-account tests** (on the preview first, then repeat the manual part on production)
- [ ] `node scripts/beta/acceptance.mjs --env preview --cleanup` passes all checks with three real accounts.
- [ ] The 40-minute browser checklist in `docs/DEPLOY.md` §4 passes (two windows: live messages, uploads, GitHub, deep links, refresh, offline).
- [ ] Outsider account: a private workspace URL, a private conversation URL and a task URL show nothing; direct API calls (the acceptance script's section 9) are refused.
- [ ] Desktop (1440), laptop (1280), tablet (768) and phone-width (390) browsers look right; the phone app (iOS or Android build) still signs in and works.

**Safety**
- [ ] You are an administrator (`insert into admins …`) and can run `select * from admin_list_reports('open');` and `select * from admin_list_client_errors(3);`.
- [ ] Privacy policy and terms published at public URLs; `SUPPORT_EMAIL` set in `src/lib/legal.ts`.
- [ ] Invite-only decided (see section 5).

## 2. Known issues and limits (be honest with beta users)

- Push notifications work in the phone app only (needs an EAS build); the web app shows notifications in the Inbox.
- The Build task dialog is a centred form, not the side drawer in the design (accepted for beta).
- Messages typed while offline are kept only until the tab closes.
- Showcases are visible to signed-in users only; there are no public share links yet.
- Teammates' planned absences are recorded but not yet shown on a card; retrospectives live on the workspace overview.
- Matching quality data (the A/B test) starts from zero: it needs real traffic before it means anything.
- No CAPTCHA (needs a Cloudflare Turnstile or hCaptcha key and a small code change). Email confirmation, Supabase's rate limits, and the app's own limits (047) are the protection.
- Error log is the app's own (`client_errors`), web only; phones have no crash reporting yet.
- Tests ran on PGlite and mock APIs, not on Supabase itself (see `docs/PRODUCTION_READINESS.md` §11): expect to find small differences on the first real run, which is what the preview is for.

## 3. Monitoring during the beta

- **Errors:** `select * from admin_list_client_errors(3);` (grouped by message with how many people hit it) once a day; the browser reports only signed-in users, at most 30 an hour each, with credentials and emails blanked.
- **Reports and abuse:** `select * from admin_list_reports('open');` daily.
- **Backend:** Dashboard → Logs (API, Postgres, Edge Functions); Edge Function logs after each deploy; Database → Reports for slow queries.
- **Uptime:** an external check on the site and the Auth health URL; alert to your email.
- **Product health:** `select * from recommendation_report(30);` weekly (needs traffic).

## 4. Launch day

1. Morning: confirm the backup, run `health.mjs` and `smoke.mjs` against production, and look at the Edge Function logs.
2. Create your own test account on production; do the founder flow once.
3. Invite **5** people first (not 50). Watch `admin_list_client_errors` and the Auth logs for an hour.
4. If clean, invite the rest in two waves, a day apart. Reply to every report the same day.
5. Evening check: errors, reports, sweep job, uptime alerts.

## 5. Sign-up policy: keep it invite-only

Hand out the site link to the 20–50 yourself and keep email confirmation on. If you later want open sign-up, turn on a CAPTCHA first. (Supabase: Authentication → Sign In / Providers → "Allow new users to sign up"; you can leave it on and rely on confirmation, or turn it off and create accounts by invitation from the dashboard.)

## 6. Rollback plan

| Problem | Action | Time |
|---|---|---|
| The web app is broken after a deploy | Vercel → Deployments → previous good build → **Promote to Production** | 1 minute |
| A function misbehaves | Redeploy the previous version of that function (`functions.mjs --env production --apply --confirm-production <ref>`) | 5 minutes |
| A migration caused trouble | Stop inviting. Read `supabase/rollback_041_048.sql`'s header; for 041–048 run the sections you need (deletes data in the new tables); for 038 or 040 restore from the backup | 15–60 minutes |
| Data loss or corruption | Dashboard → Database → Backups → Restore (or Point-in-Time if enabled); tell beta users; re-invite | 1–2 hours |
| Abuse by one account | Block/remove them in the dashboard (Authentication → Users → ban); review reports | 5 minutes |
| A leaked secret | Rotate it (`GITHUB_TOKEN`, `EMBED_SWEEP_SECRET`: set a new value; service-role key: dashboard → API → rotate) and redeploy functions | 15 minutes |

## 7. After the first week

Review `admin_list_client_errors(7)`, reports, which steps people got stuck on (ask them), and the recommendation report. Decide on: a public showcase link, CAPTCHA and open sign-up, a phone build (EAS) for push, and an error reporter for the phone apps.
