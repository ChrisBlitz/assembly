# Production launch checklist (audit of 23 Dec 2026)

Read-only audit. Nothing was deployed, granted, changed or published. No credentials or personal data below (account B is shown by the first 8 characters of its id).

## 1. Admin access

- Table `public.admins (user_id uuid primary key references profiles(id) on delete cascade)`. Row-level security on, no policies, and `anon` and `authenticated` have no grants, so nobody can read or write it from the app. Only the SQL editor (database owner) can.
- `public.is_admin()` = "the signed-in user has a row in `admins`". Used by five functions: `admin_list_reports`, `admin_resolve_report`, `admin_list_client_errors`, `admin_feedback_summary`, `admin_list_feedback`. Signed-in users can execute them, signed-out visitors cannot, and each refuses non-admins ("Administrators only"). Migration 049 also labels admin accounts "internal" in analytics.
- Production: 0 admins, 1 account. Account B = id `d14411d4…`, created 2026-11-08, email confirmed, email sign-in, has a profile. It is the only account.
- What an admin can do (through those functions only, called as that signed-in admin): list and resolve abuse reports (reason, detail, reporter id, target name), read the browser error log summary (message, page, release, counts, one stack trace), read feedback (message, page, status; the sender's email only when they ticked "you may contact me") and the feedback summary. It does not give access to messages, files, tasks, or any other table, and does not change who can see what.
- Limits today: there is no admin screen, and the SQL editor has no signed-in user, so the functions cannot be called from it. Reports, feedback and errors are read with plain `select` in the SQL editor (the database owner), which works with or without an admin row. So the admin row has **no practical effect until an admin screen exists**, except that account B stops counting as a real member in the analytics reports. It is not a launch blocker.
- SQL (NOT run):
```sql
insert into public.admins (user_id)
select id from public.profiles
where id = (select id from auth.users order by created_at limit 1)
  and (select count(*) from auth.users) = 1
on conflict do nothing;
-- check: select count(*) from public.admins;   -- expect 1
```
  Rollback: `delete from public.admins where user_id = (select id from auth.users order by created_at limit 1);`

## 2. GitHub integration (Production)

| Piece | State today |
|---|---|
| GitHub sign-in provider | OFF (only `email` enabled) |
| `github-verify`, `github-activity`, `embed` Edge Functions | Not deployed (HTTP 404). The only failures in the production health check are these 12 function checks |
| Function secrets | None set |
| Database side (`github_accounts`, `github_activity`, `project_github_summary`) | Present |
| Website behaviour | Connect, "Check on GitHub" and Sync buttons are hidden (each capability is probed on its own). Plain GitHub username and public repo links still work |

To turn it on later (none of this was done): (1) create a GitHub OAuth App (callback `https://alyvuuhcvqyugnphvton.supabase.co/auth/v1/callback`) and enter its client id and secret in Supabase Auth, Providers, GitHub, with "Allow manual linking" on; (2) add `https://www.assemblyapp.dev/github-linked` to the Auth redirect allow-list; (3) set secrets `ALLOWED_ORIGINS=https://www.assemblyapp.dev`, `GITHUB_TOKEN` (otherwise GitHub allows only 60 calls an hour), and `EMBED_SWEEP_SECRET` (for `embed`); never set `ALLOW_LOCALHOST` or `ALLOWED_ORIGIN_PATTERNS` on production; (4) deploy with `node scripts/deploy/functions.mjs --env production` (dry run first, then `--apply --confirm-production alyvuuhcvqyugnphvton`), then `node scripts/deploy/health.mjs --env production`; (5) test with a real account. Each button appears by itself once its own prerequisite is met. **GitHub is not needed for launch.**

## 3. Legal and support (source: `src/lib/legal.ts`, dated "November 2026")

Facts found: `SUPPORT_EMAIL` is empty, so neither page shows any way to contact you. The domain has no MX record, so a `support@` address cannot receive mail yet. No lawyer has reviewed the text.

Statements that are missing or misleading (proposed wording is a draft for you and a qualified reviewer; it is not legal advice or a compliance claim):

1. **Contact.** Add a real address once a mailbox or forwarding exists. Until then, say nothing rather than a dead address (current behaviour).
2. **Feedback.** Not mentioned. Add to "What we collect": "Feedback you send from Settings: the topic, how serious it is, your message, the page you were on (without ids), and whether you agree to be contacted. Please do not put passwords or other people's private details in it." Add to "Keeping and deleting": "Feedback is deleted with your account."
3. **Who can read it.** Add to "Who can see what": "Reports, feedback and error logs can be read by the people who run Assembly. We read your email address next to feedback only if you said we may contact you." Today the policy lists reports as "private", which is true for other members but not for the operators.
4. **Error log.** Not mentioned. Add: "If the website hits an error, it may send us the error message, the page and your browser type, with your account id, and we delete these after 30 days." (30 days is what migration 048 does; confirm the prune job is running before saying it.)
5. **GitHub.** The text says the app contacts GitHub "from your phone", but the launch is a website, and only a profile link is used (nothing is verified or connected). Say: "If you add a GitHub username, your browser contacts GitHub's public service to show your public repositories and activity, so GitHub can see that request." If connecting an account is switched on later, add that we store your GitHub id and username.
6. **Service providers.** Currently lists only Supabase and Expo. Add the web host (Vercel) and the email sender (Resend, which handles sign-up and password-reset emails). Say where Supabase data is hosted (the project is in us-east-1) only if you want to state it.
7. **Usage events.** "A small number of usage events" is vague; the app also records what you were shown and opened in Discover and where an application came from (`discovery_events`). Describe that plainly.
8. **Deletion and backups.** Deletion removes data from the live database, but copies in backups (kept by you) persist until those are deleted. Say so, and decide a backup retention period.
9. **"Your phone" wording** (push tokens) should not suggest a mobile app exists at launch.
10. **Age 13+** is a legal question (different countries set different ages for consent). Ask your reviewer; do not rely on it as written.
11. **Dates:** update `LEGAL_UPDATED` when text changes. Terms: add that the service may change or stop (a first-version notice), and name who operates Assembly (a person or company) because the pages currently do not.

## 4. Vercel plan

- Vercel's Terms of Service (section 4) restrict the free Hobby plan to **personal or non-commercial use**, and Vercel may change or remove Hobby projects at its discretion ([Terms](https://vercel.com/legal/terms)). The pricing page says the same ([pricing](https://vercel.com/pricing)).
- What counts as commercial is not defined clearly in the current text. Community answers (not official) say it turns on financial gain by anyone involved; donations are a grey area ([thread](https://community.vercel.com/t/is-a-support-the-project-donation-button-allowed-on-the-hobby-plan/1000000316)).
- Assembly is free and has no revenue today. A public service run by one operator for many other people, with plans to grow, is not clearly "personal". I cannot give you a ruling.
- Pro costs $20 a month for one deploying seat plus $20 per extra seat, per Vercel's docs ([Pro plan](https://vercel.com/docs/plans/pro-plan)); taxes extra.
- Options (your choice, nothing changed): (a) stay on Hobby and ask Vercel support in writing whether a free student project fits; (b) upgrade to Pro; (c) host the static site elsewhere (not researched). I'd pick (a) or (b) before a public announcement.

## 5. Deployment readiness

| Item | State |
|---|---|
| Supabase migrations | Production has 038 to 049, 050 (applied 23 Dec) and 051 (applied 23 Dec); verified |
| Auth | Confirm email ON, sign-up open, only email provider; Site URL `https://www.assemblyapp.dev` with the allow-list verified earlier |
| Custom email | Resend sends from the domain; SPF, DKIM and DMARC (`p=none`) records exist. You verified a Production password-reset email arrived |
| Production sign-up confirmation email | Not yet tested end to end on Production (needs a real new sign-up) |
| Domain and HTTPS | `www.assemblyapp.dev` DNS points at Vercel; certificate valid to 22 Mar 2027; apex redirects to www. Both return 404 because **nothing is deployed** |
| Storage and RLS | 97 public policies (+2 for feedback), storage policies hardened by 050; buckets avatars and project-covers public, project-files private; 1 empty placeholder object |
| Data | 1 account (B), 1 project, 0 reports, 0 feedback, 0 errors. B's project is not "launch-ready" (needs a defined V1; founder inactive 14+ days). **Discover will be nearly empty at launch** |
| Backups | Supabase Free plan: no managed backups. Latest verified backup is 22 Dec (before cleanup, 050 and 051); take a fresh one before launch |
| Monitoring | None set up (uptime monitor and alerts) |
| Build | **The staged production build is stale** (built 22 Dec 19:41, before the toast fix and GitHub changes). It lacks all of them. It must be rebuilt and re-staged from the current working tree, then re-verified, before any deploy |
| Changes not saved anywhere else | The working tree (about 650 files) has never been committed or backed up to a remote; there is one template commit |
| Rollback | Site: after a first deploy there is no earlier deployment to promote; to undo the first one, remove the domain from the project or redeploy a fixed build. Later bad deploys: Vercel, Deployments, pick the last good one, Promote to Production. Database: backups plus the rollback SQL for each migration |

## 6. Remaining blockers (in recommended order)

1. **Decide the Vercel plan** (item 4). Needs your decision before announcing publicly.
2. **Support contact:** set up `support@assemblyapp.dev` forwarding (registrar or Cloudflare), test receiving, then I add it to the legal pages. Needs you.
3. **Legal text:** apply the changes in item 3 (I can draft them in the code once you approve), then have the pages reviewed by a qualified person.
4. **Commit the working tree** locally (and later to a private GitHub repo if you want an off-machine copy). Needs your approval.
5. **Fresh production backup** (run `node scripts/backup/backup.mjs` the way you did before, then verify), right before deploying.
6. **Rebuild and re-stage the production site** from the current tree, re-verify (production ref only, new GitHub copy present, no secrets, canonical `https://www.assemblyapp.dev`, indexable). I can do this on your word.
7. **Deploy to the `assembly` Vercel project** (`vercel deploy --prod` from the staged folder), then smoke and health checks. Needs your explicit approval.
8. **Real-account run on Production:** sign up with a new email, confirm via the emailed link, finish onboarding, create a project, apply, send feedback, change avatar, check the toast shows once, log out and back in, reset password, delete that test account. Needs your browser.
9. **Seed real content** (a few real projects) and set up an uptime monitor.
10. Optional: admin row, GitHub, error-log prune check.

## 7. Needs your explicit approval

Vercel plan choice; creating the support mailbox/forwarding; legal wording changes; commit; production deploy; admin SQL; GitHub OAuth app and function deployment (not needed for launch).
