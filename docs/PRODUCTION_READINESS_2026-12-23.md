# Production readiness after cleanup (23 Dec 2026)

Read-only audit of Production (`alyvuuhcvqyugnphvton`). Nothing was changed. No credentials or personal data in this file.

## 1. Cleanup verification
- 1 Auth account (B), 1 profile, 1 project owned by B; 3 roles, 5 milestones, 5 tasks, 1 search entry. No orphans (checked earlier today).
- Public RLS policies 97 (same as the 22 Dec backup), storage policies 10, cron jobs 6 (same as backup). Confirm email ON, sign-up open, only email provider enabled.
- Storage: this audit's last storage count was taken BEFORE the owner's manual avatar delete (1 object, A's file). **Re-check that the bucket is now empty** (query: `select count(*) from storage.objects`).

## 2. Administrator access
- Table `public.admins (user_id uuid primary key references profiles(id) on delete cascade)`; RLS on, no policies, no grants to anon/authenticated: only the SQL editor (service role) can read or write it.
- `public.is_admin()` = row exists for `auth.uid()`. Functions `admin_list_reports`, `admin_resolve_report`, `admin_list_client_errors` check it; executable only by signed-in users, not anon (verified on Production).
- Production: 0 admin rows, tables/functions all present.
- **There is no admin screen in the app.** Admin work is done by calling these functions in the Supabase SQL editor.
- Migration 049 also labels an admin account "internal" in analytics, so adding B as admin excludes B from "real member" funnel counts. B is the only account, so funnel numbers stay zero until real users join anyway.
- Feedback (`proposed/051`) needs `is_admin()` and migration 047; it is **not applied** on Production (`public.feedback` does not exist). The app shows "Feedback isn't open yet" until then.
- Abuse reports: `public.reports` exists on Production and the app has a report sheet; an admin is needed to read them.

SQL to grant admin (NOT run):
```sql
insert into public.admins (user_id)
select id from public.profiles
where id = (select id from auth.users order by created_at limit 1)
on conflict do nothing;
```
(Safe because exactly one account exists. Check afterwards: `select count(*) from public.admins;` should be 1.)

## 3. GitHub and Edge Functions
- Production has 0 Edge Functions deployed and no function secrets. GitHub provider is OFF in Auth. DB side (`github_accounts`, `project_github_summary`) exists.
- Needs an Edge Function: `embed` (recommendations; fails silently, harmless), `github-verify` ("Check on GitHub" in check-in history: silently does nothing), `github-activity` ("Sync GitHub" in the pulse table: shows "Couldn't reach GitHub right now").
- Needs the GitHub provider: "Connect GitHub" (edit-profile, onboarding step, Home checklist item, github-sync page) fails with a raw provider error.
- Core journey (register, discover, apply, create, build, message, notify, ship) works without any Edge Function.
- Recommendation: hide or replace with honest text ("GitHub checking is coming soon") the four GitHub buttons above, and leave the functions undeployed at launch. Needs approval (code change).
- If deployed later: set secrets `ALLOWED_ORIGINS=https://www.assemblyapp.dev`, `GITHUB_TOKEN`, `EMBED_SWEEP_SECRET`; deploy the GitHub path fix in `githubProof.ts`; enable GitHub provider.

## 4. Checklist
Done: domain + HTTPS, production Supabase (migrations 038-049), email via Resend with Confirm email ON, backups verified, test data cleaned, production build staged and linked to the `assembly` Vercel project.
Remaining security/admin: add admin row (approval), apply proposed 050 (block-privacy leak) and 051 (feedback), re-check empty storage.
Remaining product: hide GitHub buttons, support email, legal review, Vercel Hobby terms decision, a real-account walk-through.
Deploy readiness: nothing deployed to www yet (returns 404). Next: deploy staged folder, then smoke/health checks.
