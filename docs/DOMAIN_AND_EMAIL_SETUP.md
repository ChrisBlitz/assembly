# Domain, support email and email sender: findings and setup guide

> **Update, 23 December 2026:** you bought `assemblyapp.dev` and attached it to the Vercel project **`assembly-preview`**, which makes it serve the **preview** site and database. Read `docs/STAGE_4_DOMAIN_VERIFICATION_REPORT.md` first. **Wherever this guide says "main address", it means `https://www.assemblyapp.dev`** (Vercel redirects the bare domain to `www`). Phase B below already says to create a separate production project; do that and move the domain onto it before anything else. Also found: production's Auth Site URL is still `http://localhost:3000` (Phase G fixes it), and a wildcard DNS record points every made-up subdomain at Porkbun parking (leave it for now; explicit records you add override it).

**Status: PREPARED. Nothing has been bought, changed or sent.** Prepared 23 December 2026. Production was only asked read-only questions.
Dashboards change their wording. Where I say "click X", look for the nearest match. Facts I got from official documentation are marked with the page; facts I could not verify say so.

---

## Preview email test, 23 December 2026: diagnosis (Preview project only)

**Symptom:** after setting up Resend SMTP on Preview and enabling Confirm email, a sign-up went straight to builder setup and no email arrived.

**Verified (with evidence):**
| Finding | Evidence |
|---|---|
| The live preview site uses the **Preview** Supabase project, not Production | its served scripts contain the Preview project reference and not the Production one |
| Preview **Confirm email is ON now** (`mailer_autoconfirm = false`); Production is still OFF | Supabase's public settings endpoint |
| The sender domain is set up in DNS: SPF, DKIM (`resend._domainkey`) and DMARC (`p=none`) all published | DNS lookups |
| Custom SMTP was saved on Preview | Auth log at 00:22:46 UTC: the email limiter changed from 2 per hour to 30 (what Supabase does when custom SMTP is enabled in the dashboard) |
| **The first sign-up was created as already confirmed and logged in at once**, so **no confirmation email was ever attempted** | read-only query: the account has no confirmation-sent time and is confirmed; Auth log 00:24:38 UTC: `immediate_login_after_signup: true` |
| Confirm email was therefore OFF at that moment, and was saved about a minute later | Auth config reload at 00:25:39 UTC, after the sign-up |
| The second attempt was a **repeat sign-up** of the same, already-confirmed address, for which Supabase deliberately sends **no** email | Auth log 00:26:28 UTC: `user_repeated_signup` for the same user |
| No SMTP or sending errors appear in the Auth logs | log searches for smtp, mail, 535, 550 |
| The app behaved correctly: with Confirm email ON there is no session (so no signed-in access, only the "check your inbox" notice); with it OFF there is a session and onboarding starts | `src/lib/auth.tsx`, sign-in screen, tests |

**Root cause:** not SMTP, Resend or the app. The test happened before Confirm email was saved, and the retry was a repeat sign-up. **No email has gone through Resend yet, so delivery is still UNPROVEN.**

**Fixed:** the notice after sign-up said "Account created. Check your inbox", which is false for a repeat sign-up. It now says: check your inbox; if this email is new we sent a link; if you already have an account log in or use Forgot password (it does not reveal whether an address exists). Not deployed yet.

**Still to do by hand (Preview):** (1) "Forgot password" for an existing Preview account whose inbox you own: expect a message from `Assembly <noreply@assemblyapp.dev>`; open "Show original" and check SPF, DKIM and DMARC say PASS; the link must open `https://assembly-preview.vercel.app/reset-password`. (2) A fresh sign-up with a **new** address you own: expect the notice, **no** builder setup, an email, a link to `/sign-in?mode=in`, then log in. If an email does not arrive, look in Resend, Emails (logs) for the attempt and its status. Delete the test accounts afterwards in the Preview dashboard.
**Not verified:** the SMTP host, port, user and sender as typed (they cannot be read from outside); inbox delivery; spam placement; the confirmation and reset links.

## Part 1. What I found

### 1.1 Is there a backup from before migration 049?

**No.**

| Question | Answer | How I know |
|---|---|---|
| Does Supabase hold any backup or restore point for production? | **No.** The list is empty and point-in-time recovery is **off** | `supabase backups list` (read-only) |
| Is there a backup on your machine? | **One**, taken 19 December 2026 at 18:14 local time (`backups/production-2026-12-19T23-14-40`): schema, all `public` data, `auth` data (15 accounts, 13 projects, 9 applications), scheduled jobs, no uploaded files | its manifest |
| Is that a "before 049" restore point? | **Not really.** It is older than migrations 038 to 048 as well, so restoring it would also remove everything done since 19 December | dates |
| Was it ever test-restored? | The restore drill (21 December) was done with a **preview** backup into a local copy, not this one | `docs/RECOVERY.md` |
| What is the real undo for 049? | `supabase/rollback_049.sql`. It keeps data and restores the 048 versions of the changed functions, including the less private `rec_variant_of`. Tested locally | `docs/PRODUCTION_RUNBOOK.md` section 9 |
| Where is the production project hosted? | **us-east-1** (useful for the privacy policy) | same command |

**What to do (you, in your own terminal; it only reads the database):** take a fresh backup before anything else changes: `node scripts/backup/backup.mjs --env production --files`, then `node scripts/backup/verify.mjs` on the new folder, then copy that folder somewhere off this laptop. The script asks for the database password in your terminal; do not paste it anywhere else. Free-plan reality: there is no automatic safety net, so this is your only one.

### 1.2 Email authentication on production: what is configured and what is missing

What I could see from outside (the project's public settings), and what only the dashboard shows:

| Item | State | Source |
|---|---|---|
| Sign-up with email and password | **On** | public settings |
| **Confirm email** | **OFF.** Anyone can create an account with an address they do not own, and it is marked confirmed immediately | public settings (`mailer_autoconfirm: true`) |
| Google, GitHub and other sign-in providers | **All off** | public settings |
| SMS or phone sign-in | Off | public settings |
| **Custom SMTP (your own email sender)** | **Cannot be seen from outside.** Almost certainly **not set**, because the Stage 4 health check says no sender was ever configured | dashboard only |
| Email templates, password rules, redirect URLs, Site URL, rate limits | **Cannot be seen from outside** | dashboard only |

**What this means today.** Because Confirm email is off, sign-up sends no email, so nothing looks broken. But **password reset sends an email, and Supabase's built-in sender only delivers to addresses of your own Supabase organisation's team members, at 2 emails per hour for the whole project**, and Supabase says it is not for production ([Supabase docs: custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp)). So today, **a real user who forgets their password cannot recover it.** Turning Confirm email on without a real sender would block every new sign-up. That is why the order in Part 3 matters.

**Five dashboard pages for you to look at (read-only, then tell me what you see):** in the **production** project, Authentication, then: *Sign In / Providers* (is Confirm email on?), *URL Configuration* (what are Site URL and Redirect URLs?), *Emails*, then *SMTP Settings* (is custom SMTP enabled?) and *Templates*, and *Rate Limits*.

### 1.3 What email Assembly needs, and is Resend compatible?

**Assembly sends no email of its own.** I searched the whole source: the only email in the product is what Supabase Auth sends when the app asks it to:

| Email | Triggered by | Used? |
|---|---|---|
| Confirm your email | sign-up (`signUp`) | **Yes** (once Confirm email is on) |
| Reset your password | "Forgot password" (`resetPasswordForEmail`) | **Yes** |
| Magic link, invite, change email, reauthentication | not used anywhere | No |
| Notifications, digests, marketing | **Do not exist as email.** Notifications are in the app and push | No |

So the requirement is small: **one SMTP-capable sender, on your own verified domain, that reliably delivers two kinds of transactional email.** No code changes are needed for any SMTP provider.

**Resend: compatible, yes.** Resend publishes a Supabase guide using Supabase's custom SMTP: host `smtp.resend.com`, port `465`, username `resend`, password = a Resend API key, and a sender address on a domain you have verified in Resend ([Resend: Supabase SMTP](https://resend.com/docs/send-with-supabase-smtp)). Things to know:

| Point | Detail |
|---|---|
| Free allowance | Per Resend's pricing pages: **100 emails a day, 3,000 a month, 3 domains** on the free plan ([Resend pricing](https://resend.com/pricing)). **Verify at purchase time; plans change.** A launch day with more than about 100 sign-ups plus resets would hit the daily cap. For the first 25 to 100 users it is enough |
| Supabase's own limit | Enabling custom SMTP in the **dashboard** sets the limit to 30 emails an hour; you can change it under Authentication, Rate Limits ([Supabase: custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp)). Enabling it through the API leaves it at 2 an hour |
| **Link tracking** | If any email provider adds click tracking, it can break confirmation links. Keep it off (Supabase recommends this) |
| Who sees the data | Resend processes your users' email addresses. Add it to the privacy policy's list of processors (`docs/LEGAL_REVIEW_DRAFT.md`, L6) |
| The API key | A secret. You paste it **only** into Supabase's SMTP password box. Never into chat, Vercel or this repo |
| Alternatives | Any provider with SMTP works the same way. Resend is the simplest to start with and has a Supabase guide; I have not compared alternatives in detail |

### 1.4 Everything the domain touches (nothing in the app code is hard-wired)

The app builds sign-in links from the address the person is on (`window.location.origin`), so the code needs **no change**. The domain must be set in these places:

| # | Where | What to set | Why it matters if missed |
|---|---|---|---|
| 1 | **Vercel** | Add the domain to the production project; DNS records | No site |
| 2 | **Your DNS** | Website records (A and CNAME) plus email records (SPF, DKIM, DMARC; MX for the support inbox) | No site, no deliverable email |
| 3 | **Supabase, Authentication, URL Configuration** | **Site URL** = `https://<domain>`; **Redirect URLs** include `https://<domain>/**` | Confirmation and reset links fall back to the Site URL, or fail |
| 4 | **Supabase, SMTP Settings** | Sender `Assembly <noreply@<domain>>` plus Resend details | No email, or email from Supabase's limited sender |
| 5 | **Supabase, Emails, Templates** | Review the two templates you use; they take links from the Site URL | Wrong wording or links |
| 6 | **Supabase, Rate Limits** | Email limit that matches Resend's caps | Sign-ups blocked on a busy day |
| 7 | **Edge Function secret `ALLOWED_ORIGINS`** | `https://<domain>` (exact; no wildcard; no localhost) | **Browser calls to GitHub verification and embeddings are refused** (CORS) |
| 8 | `deploy/production.env` | `SITE_URL` and `ALLOWED_ORIGINS` (same address) | The staging step refuses placeholders; the health check tests the wrong origin |
| 9 | **Google Cloud Console** (if Google sign-in) | Consent screen: app name, support email, **authorised domain**, **privacy and terms URLs** (`https://<domain>/legal/privacy`, `/legal/terms`). Redirect URI stays Supabase's `https://alyvuuhcvqyugnphvton.supabase.co/auth/v1/callback` | Google blocks or warns users |
| 10 | **GitHub OAuth app** (if GitHub) | Homepage URL = `https://<domain>`; callback = the same Supabase callback; in Supabase turn on "Allow manual linking" | "Connect GitHub" fails |
| 11 | Privacy policy and terms | Contact address, owner, processors (Resend, Vercel), region | See `LEGAL_REVIEW_DRAFT.md` |
| 12 | **Not needed** | Storage and Realtime allow browser origins by default; the site's security policy (CSP) names only `*.supabase.co`, so it does not change; the HSTS header deliberately omits `includeSubDomains` | none |

**One address only.** If both `domain.com` and `www.domain.com` served the app, you would have to allow both everywhere above, and people would have two sign-in states. Choose one as the main address and redirect the other in Vercel.

### 1.5 What will cost money or has terms to check (nothing bought)

| Item | Cost | Note |
|---|---|---|
| Domain | **Yes, yearly; price depends on name and ending; I have not checked prices** | Your purchase |
| Resend | Free tier (see 1.3); paid plans exist | Verify limits at sign-up |
| Supabase | Free plan (current) | No automatic backups; a project can be paused after a period of inactivity (**not verified today**; the uptime checks in `docs/MONITORING.md` help) |
| **Vercel** | Hobby is free, but **Vercel's terms limit Hobby to personal, non-commercial use** and say commercial use (payments, advertising, paid work) needs a paid plan ([Vercel terms](https://vercel.com/legal/terms)). Where the line falls for a free student platform is not clear to me | **Your decision**, in the context of your rule against paid plans. If you are unsure, ask Vercel support before launch. A paid plan is a billing choice for you |
| A mailbox for support@ | Forwarding is usually free; a full mailbox with its own login is paid | See Phase E |

---

## Part 2. Decide these before you buy anything

1. **The domain name and ending.** Short, easy to say, easy to spell. Check it is free and that no one else's well-known brand is the same. (I can help check a name's DNS, but not availability or price.)
2. **The main address:** `domain.com` or `www.domain.com`. Pick one. I suggest the plain `domain.com` (shorter links); Vercel's own guidance leans towards `www` for flexibility, and either works if you stay consistent.
3. **Where DNS lives.** Pick **one** place and do all the records there. Simplest for you: the registrar you buy from, or Cloudflare (free). Avoid moving nameservers to Vercel unless you want Vercel to manage the email records too.
4. **Vercel plan:** are you comfortable on Hobby given its terms, or will you use support to check?
5. **How support@ will receive mail.** Options: (a) free forwarding from the registrar or from Cloudflare Email Routing to your own inbox (the cheapest; **I have not verified Cloudflare's current limits**); (b) a paid mailbox (Google Workspace, Zoho and similar). Start with (a).
6. **Names:** sender `Assembly <noreply@domain>`; support address `support@domain` (or `hello@`). Replies to `noreply` go nowhere, so set a Reply-To of the support address.
7. **Who owns the account.** Register the domain and the Resend and Vercel accounts with an email you will always control, and turn on two-step sign-in on each.

---

## Part 3. Step by step

**Rule for every phase:** when you finish, run `node scripts/deploy/domain-check.mjs --domain <yourdomain>` (read-only; it only looks up public DNS and loads the pages) and compare with the checkpoint. A "warn" before the phase that fixes it is normal.

### Phase A. Buy the domain (you)
1. Create or sign in to a registrar account with two-step sign-in on. 2. Buy the domain. 3. **Turn off any "website builder", "parking" or default records** the registrar added (they conflict with Vercel's). 4. Tell me the domain and I will put it into the deploy settings.
**Checkpoint:** the registrar shows the domain as yours. Nothing else yet.

### Phase B. Create the production project in Vercel and add the domain (you, with commands I will give you)
1. **Create an empty project** (it deploys nothing): `vercel project create assembly --scope assembly10`. It must be a **new project, separate from `assembly-preview`**, so preview and production can never overwrite each other. (This is why I cannot just run staging first: the staging step refuses a placeholder domain on purpose, so the folder does not exist until you have a real domain.) 2. **Add the domain**: in the Vercel dashboard, the `assembly` project, **Settings, Domains, Add**, enter your main address, then add the other one (`www` or apex) too so Vercel can redirect it to the main one. (Or from the terminal: `vercel domains add <domain> assembly`.) 3. Vercel shows the exact DNS records to add. **Use the values it shows**; the apex record is normally an A record and `www` a CNAME with a project-specific target ([Vercel domains](https://vercel.com/docs/domains/set-up-custom-domain)).
**Checkpoint:** Vercel lists the domain as "Invalid Configuration" until Phase C; that is expected. No site is live and nothing is deployed.

### Phase C. Add the website DNS records (you)
At your DNS host add exactly what Vercel showed. **Delete any old A or CNAME records for the same names first** (stale ones block verification). Wait; usually minutes, up to a few hours.
**Checkpoint:** `domain-check` shows `ok [website]` for both addresses and that one of them redirects to the other. Vercel shows the domain as valid and issues the HTTPS certificate by itself.

### Phase D. Resend: create the account and verify the domain (you)
1. Create a Resend account (two-step on). 2. **Domains, Add Domain**: enter your domain (or a sending subdomain; Resend's recommendation is shown in the dashboard). 3. Resend lists DNS records (SPF, DKIM, and others). Add **exactly** those at your DNS host. 4. Click **Verify** in Resend. 5. **Add a DMARC record** (name `_dmarc`, value `v=DMARC1; p=none; rua=mailto:<your address>`): start with `p=none` and watch the reports. 6. **API Keys, Create**: give it sending access only, and copy it **once** into a safe place; it is a password.
**Checkpoint:** Resend shows the domain "Verified"; `domain-check` shows SPF, DKIM (it looks at the name `resend._domainkey`; use the name Resend shows if different) and DMARC as `ok`. **Do not send an email yet.**

### Phase E. The support address (you)
1. At your DNS host or Cloudflare, turn on email forwarding: `support@<domain>` forwards to your own inbox. 2. Add the MX records that service tells you to. (Resend's records are on their own names and do not conflict with the root MX; the provider shows what to add.)
**Checkpoint:** `domain-check` shows `ok [inbox]`. Later, send a message to `support@` from a different address and confirm it arrives. (That is an email you send yourself, to yourself; I have sent none.)

### Phase F. Switch production to your email sender (you, in the Supabase dashboard; a production change)
Do this **before** turning Confirm email on.
1. Supabase, **production** project (check the address bar says `alyvuuhcvqyugnphvton`), Authentication, **Emails, SMTP Settings**. 2. Enable custom SMTP. 3. Fill in: Sender email `noreply@<domain>`; Sender name `Assembly`; Host `smtp.resend.com`; Port `465`; Username `resend`; Password = the Resend API key ([Resend's guide](https://resend.com/docs/send-with-supabase-smtp)). 4. Save. 5. Authentication, **Rate Limits**: confirm "emails sent" is at least 30 an hour and not above what your Resend plan allows in a day.
**Checkpoint (test with care, one email):** use "Forgot password" on a throwaway address you own. It should arrive, from `noreply@<domain>`, link not rewritten. **Not before Phases C to E are green.**
**Undo:** turn custom SMTP off (Supabase's limited sender returns). Note the previous values first.

### Phase G. Tell Supabase the real address (you; a production change)
1. Authentication, **URL Configuration**. 2. **Site URL** = `https://<main address>`. 3. **Redirect URLs**: add `https://<main address>/**`. Keep `assembly://reset-password` and `assembly://github-linked` for the phone app later. Do **not** add localhost on production.
**Checkpoint:** a password-reset email from Phase F now opens `https://<domain>/reset-password`, not localhost or the old Site URL.
**Undo:** put the previous Site URL back. **Change one setting at a time**; a wrong Site URL breaks all email links.

### Phase H. Turn on Confirm email (you; a production change)
Only after Phases F and G pass. 1. Authentication, **Sign In / Providers, Email**: turn **Confirm email** on. 2. Review the two templates you use (Confirm signup, Reset password): plain wording, your name, no link tracking. 3. I will then run `health.mjs --env production`, which should report "email confirmation required".
**Checkpoint:** sign up with a new throwaway address; the confirmation email arrives; clicking it lands on `https://<domain>/sign-in?mode=in`; you can sign in. Existing test accounts are unaffected.
**Undo:** turn it off again (new sign-ups then need no email).

### Phase I. Google and GitHub sign-in (optional; you)
Only if you want them at launch. Follow `docs/PRODUCTION_RUNBOOK.md` section 5 and `docs/DEPLOY.md` section 3 with the values in table 1.4 rows 9 and 10, and keep a **separate** OAuth app for production. The sign-in page shows the Google button only when Google is enabled (built in Stage 4).

### Phase J. Edge Functions (we do together; needs your explicit "go"; a production change)
1. You set the secrets yourself in your terminal (never in chat): `ALLOWED_ORIGINS=https://<main address>`, `GITHUB_TOKEN`, `EMBED_SWEEP_SECRET`. 2. I prepare the exact command and the plan (`node scripts/deploy/functions.mjs --env production`, dry run first). 3. You say "go", then `--apply --confirm-production alyvuuhcvqyugnphvton`. 4. `health.mjs --env production`: the 12 function checks that fail today must pass.

### Phase K. Deploy the website (we do together; needs your explicit "go")
1. I set `SITE_URL` and `ALLOWED_ORIGINS` in `deploy/production.env` to your address. 2. `node scripts/deploy/build-web.mjs --env production`, then `node scripts/deploy/stage-vercel.mjs --env production` (refuses a placeholder). 3. You say "go"; deploy that folder to the production project. 4. `smoke.mjs --env production --url https://<domain>` and `health.mjs --env production` must pass. 5. Open the site in a private window; view source: you should see the title, description and social preview tags for your domain.
**Undo:** in Vercel, Deployments, promote the previous deployment.

### Phase L. Prove it with real accounts, then monitoring
The real-account run (`docs/DEPLOY.md` section 4 and `scripts/beta/acceptance.mjs`), then switch on the uptime checks (`docs/MONITORING.md`). Only then use anything in `docs/LAUNCH_MATERIALS.md`.

---

## Part 4. Who does what

| Only you can | I can do, once you say |
|---|---|
| Buy the domain; create the Vercel, Resend and registrar accounts | Put the domain into `deploy/production.env` and rebuild |
| Add DNS records; set up support forwarding | Run `domain-check` after each step and tell you what is wrong |
| Click settings in the Supabase, Google and GitHub dashboards | Prepare the exact function and deploy commands, then run them after your "go" |
| Type secrets and the database password in your own terminal | Update the privacy policy text you approve (contact, owner, processors, region) |
| Say "go" for each production change | Verify every checkpoint with read-only checks |

## Part 5. Order of dependencies (do not reorder)

`Domain` → `Vercel + website DNS` → `Resend domain + email DNS` → `Support inbox` → **`Supabase SMTP`** → `Supabase Site URL and Redirect URLs` → **`Confirm email ON`** → `OAuth` → `Function secrets and deploy` → `Website deploy` → `Real-account test` → `Monitoring` → `Launch materials`.

**What goes wrong if you skip a step:** Confirm email before SMTP means nobody can sign up; a wrong Site URL means every email link breaks; two SPF records or no DKIM means email lands in spam; no `ALLOWED_ORIGINS` means GitHub verification fails in the browser; both `www` and apex serving means two sign-in states; a wildcard CORS or `localhost` on production is refused by the scripts on purpose.
