# Google and GitHub sign-in on Production: what is ready, and what you configure

Production is `alyvuuhcvqyugnphvton` (`https://www.assemblyapp.dev`). Preview is `sohvuzsmqyadmrhkaccz` and is the reference. Nothing below has been changed in any dashboard, and nothing is deployed.

## 1. What I found

| | Preview (reference) | Production |
|---|---|---|
| Google provider | **On.** Authorize redirects to Google with `scope=email profile`, callback `https://sohvuzsmqyadmrhkaccz.supabase.co/auth/v1/callback` | **Off.** The authorize call answers HTTP 400 |
| GitHub provider | **On.** Redirects to GitHub with `scope=user:email`, same callback pattern | **Off.** HTTP 400 |
| Email/password | On, confirm email required | On, confirm email required (unchanged) |
| Provider credentials | Preview has its own Google and GitHub OAuth apps | **None exist.** Nothing for Production is configured, and I cannot see or create them |

The app asks Supabase's public settings which providers are on, and shows a button only for a provider that is on, so **nothing breaks if a provider is switched off**, and no code change is needed to switch one on.

## 2. What was missing in the code (now added, tested, NOT deployed)

The app already had Google sign-in. It had **no GitHub sign-in**, only "connect GitHub to an existing account" in Settings. I added:

- `auth.signInWithProvider('google' | 'github')` in `src/lib/auth.tsx` (Google behaves exactly as before). GitHub uses Supabase's default scope (`user:email`, needed to receive an email address). No secret is ever in the browser: Supabase holds the OAuth secrets.
- A **"Continue with GitHub"** button beside Google on the sign-in page, shown only when the GitHub provider is on.
- After a GitHub sign-in, the account is recorded as a proven GitHub account (`sync_github_identity`, the same server function Settings uses), so the person does not see a "Connect GitHub" prompt for an account they just used. If that call fails, the sign-in still succeeds.
- Legal text: the Privacy Policy now says what a Google or GitHub sign-in shares and that those providers learn you signed in to Assembly. It is worded with "If you…", so it is accurate whether or not a provider is switched on.

Tests (all pass): provider buttons for every on/off combination, each button starts only its own provider, a disabled provider shows a plain message, an OAuth error stores no session, a failed exchange runs nothing else, a GitHub sign-in is recorded, a Google sign-in records nothing about GitHub, and a failure while recording can never break the sign-in. Email sign-up, login and password reset tests are unchanged and pass.

## 3. What you configure (nothing here can be done by me, and secrets are typed only by you)

### A. Google (Google Cloud Console, then Supabase)
1. Google Cloud Console, your project, **APIs & Services, OAuth consent screen**: app name Assembly, support email `support@assemblyapp.dev` (after you have tested it), authorized domain `assemblyapp.dev`, privacy policy `https://www.assemblyapp.dev/legal/privacy`, terms `https://www.assemblyapp.dev/legal/terms`, scopes `openid`, `email`, `profile` only. **Publish the app** (status "In production"); while it is "Testing", only listed test users can sign in. Follow whatever verification prompt Google shows.
2. **Credentials, Create credentials, OAuth client ID, Web application.** Make a **new client for Production**; do not reuse Preview's. Authorized redirect URI: `https://alyvuuhcvqyugnphvton.supabase.co/auth/v1/callback`. (Authorized JavaScript origins can stay empty, or `https://www.assemblyapp.dev`.)
3. Copy the client ID and secret into **Supabase dashboard, Production project, Authentication, Sign In / Providers, Google**: enable, paste both, leave "Skip nonce check" off, Save.

### B. GitHub (GitHub, then Supabase)
1. GitHub, **Settings, Developer settings, OAuth Apps, New OAuth App**. Make a **new app for Production**. Homepage URL `https://www.assemblyapp.dev`. Authorization callback URL `https://alyvuuhcvqyugnphvton.supabase.co/auth/v1/callback`. Decision for you: an OAuth app shows its **owner** to every person who signs in, so create it under an organisation (or the account whose name you want public). This ties to the operator-name decision.
2. Generate a client secret. In **Supabase, Production, Authentication, Providers, GitHub**: enable, paste the client ID and secret, Save.
3. In Supabase **Authentication, settings**, switch on **"Allow manual linking"** (needed for the Settings "Connect GitHub" card; the sign-in button does not need it).

### C. Redirect addresses (Supabase, Production, Authentication, URL Configuration)
Site URL must stay `https://www.assemblyapp.dev`, and the redirect allow-list must contain `https://www.assemblyapp.dev/**` (already set and verified in December; just look at it). The app returns to `/sign-in` after sign-in and to `/github-linked` after connecting; both match that pattern.

### D. Keep these as they are
Confirm email stays **ON** (it is what stops someone taking over an existing account by signing in through a provider with the same email address, because providers link to an account with the same verified email). Do not reuse Preview's client IDs or secrets.

## 4. Things that will change the day the GitHub provider is switched on

- Settings gets a **Connect with GitHub** card, and onboarding step 7 offers **Connect your GitHub account** (instead of "Connecting GitHub isn't available yet").
- "Check on GitHub" and "Sync PRs and commits" **stay hidden**, because they need the `github-verify` and `github-activity` functions, which are not deployed. Connecting is sign-in only; it does not verify any work.
- The first GitHub sign-in creates the profile from the GitHub name and email local part. A person whose GitHub has no email address available cannot sign in with GitHub (Supabase refuses), and sees an error.

## 5. How to test safely before publishing

1. **Preview first (needs your approval to deploy):** I deploy this build to the Preview site. Preview already has both providers on, so you can test **Google sign-up, GitHub sign-up, signing in again, and email login** there with throwaway accounts, with no effect on Production.
2. **Production dashboard setup (section 3)** has no visible effect on visitors until a provider is saved as enabled.
3. **Deploy this build to Production** (my job, your approval), with both providers still off. The sign-in page looks the same.
4. **Switch on one provider at a time** in the Supabase dashboard. The button appears within a minute (the app caches the answer per visit). Test it at once with your own account, then delete the test account (Settings, Delete account).
5. **If anything is wrong:** switch the provider off in the Supabase dashboard. The button disappears and email sign-in is untouched. No data is lost.
6. Use a Google or GitHub account that has **not** been used on Assembly, plus one test using the same email as an existing Assembly account, to see the account-linking behaviour with your own eyes.

## 6. Limits and open decisions

- The app uses Supabase's default **implicit** sign-in return (tokens come back in the address and are cleared from the bar at once), which is what Preview and email links use today. The more secure **PKCE** flow is a client-wide setting that would also change the password-reset link behaviour, so I did not change it. Worth a separate, tested change later.
- Google "In production" may show Google's own verification notices depending on the scopes and branding; follow the console.
- I cannot test either provider against Production, and I have not clicked through a real Google or GitHub sign-in on Preview with the new button. That is step 1 above.
- New privacy items to give your reviewer: sign-in providers, GitHub username stored.
