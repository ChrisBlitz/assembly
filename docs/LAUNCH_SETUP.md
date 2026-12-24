# Launch setup: the parts only you can do

The code for these is in the app and the migrations. Each item below needs an account, a dashboard setting or a decision that can't be done from the code.

## In Supabase (dashboard)

1. **Run the migrations** in order: `014` → `021`, then `024`, `025`, then `026` **on its own**, then `027`, then `028` **on its own**, then `029`, then `030` **on its own**, then `031`, then `032` **on its own**, then `033`, then `034` **on its own**, then `035`, then `036` **on its own**, then `037`, then `038`, then `039` **on its own**, then `040`, then `041`–`048` (see below). Run `supabase/preflight.sql` first (read-only) and see `docs/PRODUCTION_READINESS.md` for the full launch guide. (`040` tells the founder the day after a sprint ends, and once more two days later if the next sprint hasn't started; it needs pg_cron.) (`038` closes audit findings: join and reinstatement dates can only be set by the server, the badge also needs a week on the team, the showcase names who acknowledged each accomplishment, and three indexes.) (`036` adds the team-discussion notification types (mention, task comment, reply). `037` simplifies contribution review (Acknowledge or Ask to clarify; open disputes become questions), makes the badge "verified work" (an acknowledged, completed contribution with proof), and adds the project timeline (`project_events`), team discussion (the existing `messages` table plus `task_comments` and `update_replies`, members only, with @mentions), what applicants can contribute and the hours they can give, and the shipped showcase (`shipped_built`, `project_showcase`). `034` adds the task-in-review notification type; `035` adds the roadmap: any total length in weeks, worked through in consecutive sprints of up to 30 days with a review between them; milestones with descriptions, week ranges, deadlines and owners; tasks inside milestones (To Do → In Progress → In Review → Done; the founder creates and assigns, the assignee moves their own task up to In Review, the founder or an established teammate marks it Done); and milestones that complete when all their tasks do. `032` adds the contribution-review notification types; `033` adds contribution review: a Completed check-in carries its evidence type and the person's own part, teammates Acknowledge or Dispute it, disputes are clarified and resolved, every step is kept in `contribution_events`, and the badge needs at least one Acknowledged contribution. Existing Completed check-ins become Pending Review. `030` adds one notification type, so run it by itself like 020/026/028. `031` is the MVP hardening: the stricter badge, reinstating a flagged teammate, optional GitHub/Figma/Discord links, a sprint length that is only a proposal until Start Sprint, the Completed / In progress / Blocked check-ins, and administrator review of reports. **If you ever re-run an older migration (for example 025 or 027 after enabling pg_cron), run `031`, `033`, `035`, `037`, `038` and `040` again afterwards, in that order**, because those files contain older versions of functions that `031` replaces.) (`022` and `023` came from a hardware experiment that was removed; the app no longer uses them, and it is safe to skip them. `024` adds the project blueprint (plan, scope, links, end date). `025` adds the Week 1 proposal and staked hours to applications, and the 48-hour auto-expiry. `026` adds the new notification types, so it must be run by itself (like 020), and `027` adds the sprint workspace: starting a sprint, the 4-week checklist, the Sunday Pulse Check, Re-open Role, and check-ins counting as credit. `028` adds the shipping notification types (run it by itself) and `029` adds shipping rules, the Verified 30-Day Builder badge and the team preview on the ship screen. All six are needed by the new screens. If you already ran 024 earlier, run it again: it is safe, and it fixes how blank descriptions are counted.) `020` must be run **on its own**. `supabase/check_migrations.sql` shows what's still missing.
2. **Push notifications:** Database → Extensions → enable **pg_net**. (The app and database are ready; without this, notifications still appear in the app, just not as phone alerts.)
3. **Scheduled jobs:** Database → Extensions → enable **pg_cron**, then re-run `025` (it schedules the 48-hour application expiry and the reminders hourly; the older daily schedule from `021` is replaced). `027` also schedules the Sunday 12:00 UTC check-in prompts (`assembly-pulse-prompts`); without pg_cron nobody gets the Sunday reminder, though the check-in card is still in the workspace all week. Without pg_cron the app still expires stale applications whenever someone opens it, but the hourly job is what keeps the rule exact. Originally: re-run `021` (or run just the `cron.schedule(...)` line printed in its notice). This reminds owners about applications waiting 2+ days and nudges quiet teams once.
4. **Password reset:** Authentication → URL Configuration → add `assembly://reset-password` to Redirect URLs.
5. **Email:** Authentication → SMTP Settings → connect a real sender (Resend, Postmark, SendGrid…). Supabase's built-in sender is heavily rate-limited and not for production. Customise the confirmation and reset email text while you're there.
6. **Moderation:** make yourself an administrator once, in the SQL editor: `insert into admins (user_id) values ('<your profile id>');`. **The SQL editor has no signed-in user, so the admin functions (`admin_list_reports`, `admin_resolve_report`, `admin_list_client_errors`, and the feedback ones from proposed 051) refuse to run there even once you are an administrator** ("Administrators only"). They are written for a signed-in administrator calling them from the app, and the app has no admin screen yet. Until there is one, review in the SQL editor with plain queries; the editor connects as the database owner, so these work and the app's protections are unchanged: `select * from reports where status = 'open' order by created_at;` then `update reports set status = 'actioned' where id = '…';` (status: reviewed, actioned or dismissed). Nobody can read or write the `admins` table from the app. The `admins` row is still worth adding, because it marks the account as internal in the reports and is what the functions check. Decide who checks this and how often (daily at first).
7. **GitHub has three separate switches; none implies another.** (a) *Connect a GitHub account* shows only when the project's GitHub sign-in provider is enabled (Supabase Auth, read from the project's public settings). (b) *Check on GitHub* and the automatic check after a check-in show only when the `github-verify` Edge Function is deployed and answers this website. (c) *Sync PRs and commits* shows only when the `github-activity` function is deployed and answers this website. The website asks each function a harmless `OPTIONS` question (no sign-in, nothing runs); only a plain 200 counts, so a missing function (404) or one whose `ALLOWED_ORIGINS` omits this site (403) keeps its button hidden. Functions also need their secrets (`GITHUB_TOKEN`) and the right `ALLOWED_ORIGINS`; the website cannot see whether those secrets are correct, so test with a real account after deploying. A plain GitHub username or link on a profile needs none of this and always works.

### Migrations 041–048 (matching metrics, pgvector, search, GitHub verification, live messaging, priority features, abuse limits)

Run in order, each in one go: `041` … `048`. (`scripts/deploy/migrate.mjs` does this for you, see `docs/DEPLOY.md`.) None of them adds an enum value, so none has to run alone. All are safe to re-run, and nothing in them deletes data.

- **041:** what each person is shown and opens (`discovery_events`), where each application came from, a 50/50 A/B split ("control" = weighted score, "embedding" = the same score with pgvector similarity in place of word similarity), and two reports you run in the SQL editor:
  ```sql
  select * from recommendation_report(30);   -- per variant & surface: impressions, opens, applications, rates
  select * from recommendation_lift(30);     -- apply rate per variant, lift %, share of applications that came from recommendations
  ```
  For the fuller question, "did the embedding variant lead to better *outcomes*?", run `supabase/evaluate_recommendations.sql` in the SQL editor. It compares **people** (not impressions) per variant: opened, applied, accepted, became a contributor, had work acknowledged, plus a z-score so you can tell a real difference from chance. It only reads data.
- **042:** pgvector (`create extension vector`, done by the migration). Embeddings fill in once the `embed` function is deployed (below).
- **043:** full-text + typo-tolerant search (`pg_trgm`, `unaccent`); indexes every existing project when it runs.
- **044:** GitHub accounts proven by OAuth, the server's verdict on each check-in's GitHub link, and per-member PR/commit counts.
- **045:** direct messages with read receipts and a conversation list; idempotent sends; realtime on every chat table.
- **046:** notification preferences, sprint retrospectives, planned absences, collaboration hours.
- **047:** abuse limits (30 messages or comments a minute, 20 updates and 10 applications an hour per person).
- **048:** a small error log the web app writes to (read it in the SQL editor with `select created_at, route, release, message from client_errors order by created_at desc limit 50;`; `admin_list_client_errors` needs a signed-in administrator, see the Moderation step).

### Migration 049 (prepared, not applied): scoring version, account kinds, a private experiment group

Run it **on preview first**, on its own, after 048. It is additive and safe to re-run; events and applications written before it keep empty scoring-version values and show as `unknown` in reports. For production, only with explicit approval. To undo it: `supabase/rollback_049.sql` (read its header).

- **Scoring version:** every impression and open now records which scoring ranked it (`scoring_version`, for example `w1:3fa9c2d1`, from `src/lib/scoringConfig.ts`) and whether pgvector was used (`ranked_with`: `weighted` or `embedding`). An application copies it, server-side, from that person's own latest impression of that project. `select * from recommendation_report_by_scoring(30);` shows it.
- **Which accounts count:** reports count real members only. An account is `internal` if it is an administrator, or `test`/`internal` if flagged from the SQL editor with `select set_account_kind('<user id>', 'test');`, or `test` if its email matches a rule you add once: `insert into internal_email_rules (pattern, note) values ('%@yourtestdomain.dev', 'test accounts');`. The flag lives where signed-in people cannot edit it. Check one with `select account_kind('<user id>');`.
- **Privacy:** a signed-in person can learn only their own experiment group. The assignment itself did not change.
- Calibration of the semantic score and how to re-measure it: `docs/RECOMMENDATION_SCORING.md`.

### Edge Functions (needed for embeddings and GitHub)

Install the Supabase CLI once (`brew install supabase/tap/supabase`), then from `engineered/`:
```bash
supabase login
supabase link --project-ref <your-project-ref>
supabase functions deploy embed
supabase functions deploy github-verify
supabase functions deploy github-activity
supabase secrets set GITHUB_TOKEN=<a GitHub fine-grained token with public-repo read access>   # optional but strongly advised: 5,000 GitHub calls/hour instead of 60
```
`embed` uses Supabase's built-in `gte-small` model; no API key is needed.

Fill embeddings for everything that already exists, then keep them fresh every 10 minutes (SQL editor; needs `pg_net` and `pg_cron`, already used for push and reminders). The sweep proves itself with a shared secret, so it does not depend on which kind of Supabase API key the project uses. Make up a random string of at least 24 characters, then (1) store it in **Project Settings → Vault → New secret** named `embed_sweep_secret`, and (2) set the same value as the function secret `EMBED_SWEEP_SECRET` (`supabase secrets set EMBED_SWEEP_SECRET=… --project-ref <ref>`; your own value, never pasted into chat or files).
```sql
select cron.schedule('assembly-embed-sweep', '*/10 * * * *', $$
  select net.http_post(
    url := 'https://<your-project-ref>.supabase.co/functions/v1/embed',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-sweep-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'embed_sweep_secret')),
    body := '{}'::jsonb)
$$);
```
`embed` is deployed with `verify_jwt = false` (set in `supabase/config.toml`), because it checks every caller itself: a signed-in user's token, or this secret.
Each run embeds up to 50 new or changed profiles and 50 projects. The app also refreshes a profile or project right after it is saved.

### GitHub sign-in (for "Connect with GitHub")

1. On GitHub: **Settings → Developer settings → OAuth Apps → New OAuth App**. Callback URL: `https://<your-project-ref>.supabase.co/auth/v1/callback`.
2. In Supabase: **Authentication → Sign In / Providers → GitHub**: enable it, and paste the Client ID and Secret.
3. **Authentication → Sign In / Providers → "Allow manual linking"**: on. (This connects GitHub to an existing account instead of making a new one.)
4. **Authentication → URL Configuration → Redirect URLs**: add `assembly://github-linked` (and `exp://**` while you test in Expo Go).

Until these steps are done, the app still works: Connect GitHub shows a clear message, check-ins keep teammate review, and the GitHub rows stay hidden.

## For phone alerts to reach phones (Expo)

- Create an EAS project (`npx eas init`) so the app has a project id, and build with EAS (push does not work reliably in Expo Go). iOS needs an Apple push key (EAS can create it for you); Android needs a Firebase (FCM) key.

## In the app

- `src/lib/legal.ts`: set `SUPPORT_EMAIL` (the contact line stays hidden until you do).
- **Privacy Policy and Terms** are written in plain language to match what the app does, but they are not legal advice: have a lawyer review them, and publish copies at public web addresses (the App Store asks for a privacy-policy URL).

## Decisions still open

- **Public web pages** for profiles and projects (for sharing verified work): needs a place to host them and your decision on what becomes public. Today everything is visible only to signed-in people.
- **Who pays:** employers/recruiters, universities/clubs, or project owners. Don't build billing until you've asked.
