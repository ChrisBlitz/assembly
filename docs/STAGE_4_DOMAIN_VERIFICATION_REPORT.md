# Stage 4: custom domain verification and production readiness audit

**Date:** 23 December 2026 · **Domain:** `assemblyapp.dev` (Porkbun) · **Method:** read-only only. I changed no DNS, no Vercel setting, no Supabase setting and no data; deployed nothing; ran no migration; printed no secret value; bought nothing.

> **Update, 23 December 2026 (later):** the owner moved `assemblyapp.dev` to the new Vercel project `assembly` (nothing deployed; `www` answers 404), set `SITE_URL` and `ALLOWED_ORIGINS` in `deploy/production.env` to `https://www.assemblyapp.dev`, and changed **production Supabase Auth, URL Configuration**. A read-only probe then confirmed: production **Site URL is exactly `https://www.assemblyapp.dev`**, links to `https://www.assemblyapp.dev/**` (sign-in, reset-password, github-linked, deep paths) are accepted, and the bare domain, plain http, the preview address, localhost, a look-alike host and a stranger are all refused. Preview is unchanged. This resolves blocker "Production Auth Site URL is `http://localhost:3000`". The rest of the report still applies.

## 0. The result in one paragraph

**The domain itself is set up correctly, but it currently serves the wrong site.** `assemblyapp.dev` was attached to the Vercel project `assembly-preview`, so it serves the **preview build wired to the preview database**, tells search engines `noindex`, and names `assembly-preview.vercel.app` as its address. **There is no production Vercel project.** Production's Supabase Auth Site URL is still `http://localhost:3000`. **The site is not safe to launch publicly.** Do not share the domain or create accounts on it yet: any account made there lands in the **preview** database.

## 1. Confirmed working (with evidence)

| Check | Result | Evidence |
|---|---|---|
| Apex DNS | `assemblyapp.dev` → `216.198.79.1`, same answer from two public resolvers | `dig` at 1.1.1.1 and 8.8.8.8 |
| `www` DNS | CNAME → `36c25ca32b617d9c.vercel-dns-017.com`, resolves | `dig`, `domain-check.mjs` |
| Redirect | Root → `www`: **308** to `https://www.assemblyapp.dev/`; `www` answers **200**. Plain `http://` redirects to `https`. **Main address is `www.assemblyapp.dev`** | `curl -I` |
| HTTPS certificates | Both names have valid Let's Encrypt certificates, **TLS 1.3**, verified OK, valid 22 Dec 2026 to 22 Mar 2027 (renewed automatically by Vercel) | `openssl s_client` |
| Security headers on the domain | CSP (scripts from the site only), HSTS, `X-Frame-Options: DENY`, `nosniff`, referrer and permissions policies all present | `curl -I` |
| No env file leaked | `/.env` returns the app's own page, not a file | `curl` |
| Auth allow-lists reject hostile addresses | Both Supabase projects refuse `evil.example` | invalid-token probe |
| Realtime reachable | A WebSocket connects on both projects (this proves the service answers, **not** who may read which rows) | WebSocket open |
| Production database | Migrations 038 to 049 applied (your `diagnose.sql` output plus my probes); signed-out visitors read no rows from any of 50 tables and cannot write | Stage 4 report and probes |
| Nameservers (Vercel shows ✘) | **Not a problem.** DNS is hosted at Porkbun on purpose; Vercel only needs the A and CNAME records | Vercel domain record |

## 2. Production versus preview audit (the critical part)

| Question | Answer | Evidence |
|---|---|---|
| Which Supabase project does the site at `assemblyapp.dev` use? | **PREVIEW** (`sohvuz…`). The production project reference appears **0** times in the served JavaScript; the preview one appears | Downloaded the public scripts and searched for the project references |
| Which Vercel project serves the domain? | **`assembly-preview`** | `vercel domains inspect assemblyapp.dev` |
| Is there a Vercel production project? | **No.** The team has exactly one project | `vercel project list` |
| Environment variables in Vercel (Production / Preview / Development) | **None set in any environment.** That is expected here: the Supabase address is baked into the bundle at build time by `build-web.mjs --env …`, not read from Vercel | `vercel env ls` (names only) |
| Is production "built from the intended production branch"? | **Not applicable.** No Git repository is connected to Vercel (and the repository has no remote). Deployments are prebuilt uploads from your machine | `vercel project inspect` |
| Does preview still use preview Supabase? | **Yes** | same bundle check |
| Is any production URL or credential in the preview build? | **No.** The build and staging scripts refuse it, and the bundle has no production reference | script checks plus search |
| Is any preview URL in what the domain serves? | **Yes, by design of the wrong project:** canonical link, social-preview image address and `robots` meta all name `assembly-preview.vercel.app`; `X-Robots-Tag: noindex, nofollow` and `robots.txt Disallow: /` | page source and headers |
| Edge Functions on the new domain | The **preview** functions refuse the new domain's origin (HTTP 403), accept only the old address | CORS preflight |
| Supabase **production** Auth Site URL | **`http://localhost:3000`**, and **no real address is on the allow-list** | invalid-token probe |
| Supabase **preview** Auth Site URL | `https://assembly-preview.vercel.app`; the new domain is **not** on its allow-list | same probe |

**What would happen today if someone signed up on `assemblyapp.dev`:** the account is created in the **preview** database; a confirmation or reset link would send them to `assembly-preview.vercel.app`; GitHub verification calls from the page would be refused; search engines would ignore the site.

## 3. Launch readiness audit

| Area | State | Evidence or limit |
|---|---|---|
| Auth redirect URLs and Site URL | **Not ready (production).** Site URL is `http://localhost:3000`; none of our addresses is allowed | probe |
| GitHub OAuth callback | **Not ready.** The GitHub provider is **off** on production. Preview's callback settings are not readable from outside | public settings |
| Email sender | **Not ready.** Confirm email is **off**; custom SMTP cannot be seen from outside and is very probably not set; Supabase's built-in sender reaches only your team's addresses at 2 per hour, so password reset is broken for real users. No Resend or domain email records exist yet (no SPF, DKIM, DMARC or MX) | public settings, DNS |
| CORS and allowed origins | **Not ready.** Production has no functions and no `ALLOWED_ORIGINS`; preview allows only the old address | `supabase functions list`, `secrets list` (names), preflight |
| Edge Functions and secrets | **Production: none deployed, no secrets set.** Preview: 3 functions deployed; secrets present: `ALLOWED_ORIGINS`, `ALLOW_LOCALHOST`, `EMBED_SWEEP_SECRET`, `GITHUB_TOKEN` (names only) | CLI |
| Database migrations | Production through **049** (confirmed). **Open:** objects from migrations 022 and 023 are not exposed (the web app does not use them); the full `check_migrations.sql` result was not shared | `diagnose.sql` output, probes |
| Storage | `project-files` and covers: signed-out listing empty. **Avatar file names (which contain user ids) can still be listed by anyone** until `proposed/050` is applied | probe |
| Realtime | Service reachable. **Permissions under real connections not verified** | WebSocket |
| Error monitoring and logging | `client_errors` exists (browser errors, 30-day retention). **Not verified:** whether you are an administrator, or whether any error has been logged. **No alerts, no uptime monitor** | `docs/MONITORING.md` |
| Privacy and security | Headers and RLS good. **Open:** no support email; legal text not reviewed; `LEGAL_REVIEW_DRAFT.md` L1 to L12 | Stage 4 |
| User-facing errors | Unknown paths return the app's own "Page not found" page (checked in Stage 3). Note: the server answers those with HTTP 200, so search engines may treat them as real pages (a small SEO issue, not a safety one) | `curl` |
| Backups | **None** from Supabase (Free plan, no point-in-time recovery). Only a local backup from 19 December. **Take a fresh one** before further production changes | `supabase backups list` |

## 4. Also found

- **A wildcard DNS record (`*` → `pixie.porkbun.com`)** is Porkbun's parking default. Every made-up subdomain (for example `anything.assemblyapp.dev`) resolves to Porkbun. Over HTTPS such a name fails the certificate handshake (no padlock page is served), so it is not an immediate danger, but it lets anyone type any subdomain and reach Porkbun's parking, and it is unwanted clutter. **I did not touch it.** Explicit records you add later (Resend's `send`, `resend._domainkey`, `_dmarc`, the mailbox MX) override it for those exact names. Consider deleting the wildcard once the real records exist.
- **Because `www` is the main address**, everything in `docs/DOMAIN_AND_EMAIL_SETUP.md` that says "main address" means `https://www.assemblyapp.dev` (Supabase Site URL, Redirect URLs, `ALLOWED_ORIGINS`, `SITE_URL`, OAuth homepage). The bare `assemblyapp.dev` stays a redirect.
- **The `www` CNAME value is specific to the Vercel project.** When the domain moves to a new project, Vercel may show a **different** CNAME target. Update that one record if it does.

## 5. Could not be verified from here (what you do)

| Item | Why not | What to do |
|---|---|---|
| Whether custom SMTP, templates and rate limits are set on production | Dashboard-only; I have no way to read them without extracting your login | Supabase, **production**, Authentication: *Emails / SMTP Settings*, *Templates*, *Rate Limits*; tell me what you see |
| GitHub and Google OAuth app settings | Provider dashboards | Part 3, Phase I of the setup guide, once the production address exists |
| Real sign-up, sign-in, onboarding, apply, build, message, ship on real services | Needs accounts | The real-account run in `docs/DEPLOY.md` section 4 |
| Realtime permissions, uploads, push | Need sign-in | Same run |
| Whether you are an administrator on production; any logged errors | Need sign-in | `docs/LAUNCH_SETUP.md` |
| Whether a backup was taken before 049 | No record exists | Tell me; and take a fresh one now |

## 6. Is the site safe to launch publicly? **No.**

| Blocker | Why | Fix |
|---|---|---|
| The domain serves the **preview** site and database | Real users would be created in the wrong database | Section 7, steps 1 and 2 |
| No production Vercel project | Nothing to deploy production to | Step 1 |
| Production Auth Site URL is `http://localhost:3000` | Every email link would be wrong | Step 4 |
| No working email sender; Confirm email off | Password reset broken; sign-ups unverified | Steps 5 to 7 |
| Production Edge Functions not deployed; no origins set | GitHub verification and recommendations cannot work | Step 9 |
| No real-account verification, no support email, no alerting, no fresh backup | Unproven and unprotected | Steps 3, 11 |

## 7. Exact remaining actions, in order

Each step that changes production or a provider needs your decision. I can prepare the exact commands and run the checks.

1. **Create the production Vercel project and move the domain** (you). In a terminal: `vercel project create assembly --scope assembly10`. Then in Vercel, project `assembly-preview`, **Settings, Domains**: remove `www.assemblyapp.dev` and `assemblyapp.dev` from it. In project `assembly`, **Settings, Domains**: add `www.assemblyapp.dev` (main) and `assemblyapp.dev` (redirect to www). If Vercel shows a different `www` CNAME target, update that one record in Porkbun. Nothing is deployed to `assembly` yet, so visitors get a Vercel "not found" page, which is the safe state. *Keep preview on `assembly-preview.vercel.app`; if you want a nicer preview address later, add `preview.assemblyapp.dev` (an explicit CNAME overrides the wildcard).*
2. **Do not share the domain or sign up on it** until step 10.
3. **Take a fresh production backup** (`node scripts/backup/backup.mjs --env production --files`, in your terminal) and copy it off this machine.
4. **Supabase production, Authentication, URL Configuration:** Site URL `https://www.assemblyapp.dev`; Redirect URLs `https://www.assemblyapp.dev/**`. (Also useful on the **preview** project: add `https://www.assemblyapp.dev/**` only if you want to keep testing on that address; otherwise leave it.)
5. **Resend:** create the account, add the domain, add the records it shows in Porkbun (they go on explicit names, so they override the wildcard), add DMARC, then verify. Setup guide Phase D.
6. **Supabase production, Emails, SMTP:** enable custom SMTP with the Resend details; set the email rate limit. Phase F.
7. **Then** turn **Confirm email ON**. Phase H. Never before step 6.
8. **Support inbox:** forwarding for `support@assemblyapp.dev` (Phase E); then send me the address and who answers.
9. **Edge Functions (we do together, after your "go"):** you set `ALLOWED_ORIGINS=https://www.assemblyapp.dev`, `GITHUB_TOKEN`, `EMBED_SWEEP_SECRET` in your terminal; I prepare the dry run; then deploy to production and re-run `health.mjs --env production`.
10. **Deploy the website (after your "go"):** I set `SITE_URL=https://www.assemblyapp.dev` and `ALLOWED_ORIGINS` the same in `deploy/production.env`, build, stage (`stage-vercel.mjs --env production`), you deploy that folder to `assembly`; then `smoke.mjs` and `health.mjs` for production, and confirm the served JavaScript now names the **production** project and the page is **not** `noindex`.
11. **Real-account run**, then monitoring on, then (only then) anything in `docs/LAUNCH_MATERIALS.md`.

## 8. The single most important next action

**Create a separate production project in Vercel and move `assemblyapp.dev` onto it (step 1), and in the meantime do not use or share the domain.** Until then it points at your preview database.
