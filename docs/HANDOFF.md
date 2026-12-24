# Assembly: handoff

*Written 21 December 2026 for whoever takes this project over next (a developer, or the founder working with one). It is built from `docs/PRD.md` (the source of truth for features and status) plus what changed in the last working sessions. Where this file and the PRD disagree, trust the PRD and fix this file.*

**One-line summary:** the core loop (discover, apply, accept, sprint, check-in, review, ship) is built for iOS, Android and web. The database is on production. **Nothing is production-verified with real people yet, and the production website and Edge Functions are not deployed.** The next job is making what exists work end to end for real users, not building more.

---

## 1. Where everything stands

| Area | State |
|---|---|
| App code | Expo SDK 58, React Native 0.88, TypeScript, Expo Router, NativeWind, Supabase, TanStack Query. Web has its own interface (`*.web.tsx`); phones keep the original screens. |
| Production database (`alyvuuhcvqyugnphvton`) | Migrations through 048 applied and confirmed by the read-only diagnostic. Backed up to the owner's Mac first (Free plan has no automatic backups). **049 is NOT applied.** |
| Preview database (`sohvuzsmqyadmrhkaccz`) | Built from scratch with every migration, **including 049** (applied by the owner on 21 Dec 2026; the post-checks passed). Three Edge Functions deployed. Embeddings generated (10 projects, 10 profiles). The embedding sweep is scheduled (pg_cron job `assembly-embed-sweep`, every 10 minutes). |
| Preview website | https://assembly-preview.vercel.app (Vercel project `assembly-preview`, team `assembly10`). Points only at the preview database. |
| Production website and functions | **Not deployed.** |
| Real-account testing | **None yet.** No full real-account run on web or a phone; no real push; no real traffic, so no A/B result. |

**Rules the owner set (keep following them):** no Pro plan; never touch production (migrations, functions, secrets, data, publish) without explicit approval at each step; never ask for or print secrets in chat, terminal or git; no unrelated redesigns or new features; keep iOS and Android working; never present mocked or local tests as "ready"; say plainly what is real, mocked and untested. The owner is a beginner, so give one specific step at a time in plain language.

---

## 2. How to work in the repo

Repo root: `engineered/`. Node is at `$HOME/.local/node/bin` on the owner's Mac. Deno (for the Edge Function tests) is not installed globally; `npm i deno` in a scratch folder works.

| Task | Command |
|---|---|
| Typecheck | `npm run typecheck` |
| Unit tests (275) | `npm run test:unit`  (one timing test, "ranking 5000 projects < 400 ms", is flaky under load; rerun) |
| Component tests (258) | `npm run test:components` |
| Database tests (26 suites, in-memory Postgres) | `npm run test:db`  (slow; `load.test` alone takes minutes) |
| Edge Function tests (31, needs Deno) | `npm run test:edge` |
| Real PostgreSQL 16 checks (66) | `npm run test:backup` |
| Acceptance (mock) | `npm run test:acceptance` |
| Build and deploy the PREVIEW site | `node scripts/deploy/build-web.mjs --env preview`, then `node scripts/deploy/stage-vercel.mjs`, then `cd .deploy/vercel-preview/site && vercel deploy --prod --yes --scope assembly10; rm -f .env.local`. **Gate the deploy on a passing typecheck** (use `&&`): a chained `;` once deployed a broken build. |
| Regenerate the schema diagnostic after a migration changes | `node scripts/dev/gen-diagnose.mjs` (`--check` to verify) |

Important files: `docs/PRD.md` (status), `docs/PRODUCTION_RUNBOOK.md` (the exact production plan, rollback and configuration matrix), `docs/BETA_VALIDATION.md` (what is tested and what is not), `docs/INCIDENT_RESPONSE.md`, `docs/DEPLOY.md`, `docs/LAUNCH_SETUP.md`, `docs/PRODUCTION_READINESS.md`, `docs/BETA.md`, `docs/RECOVERY.md`, `docs/MIGRATION_STATE.md`, `docs/RECOMMENDATION_SCORING.md`, `supabase/preflight.sql`, `supabase/check_migrations.sql`, `supabase/diagnose.sql`, `supabase/preview_049_checks.sql`, `supabase/evaluate_recommendations.sql`, `scripts/deploy/` (every script needs `--env preview|production` and does nothing that changes anything without `--apply`; production also needs `--confirm-production <ref>`).

---

## 3. Stages before production deployment (in order)

Each stage says who does it. "Owner" means it needs their login, a secret or a decision. Production steps need the owner's explicit go-ahead, one at a time.

### Stage 0: finish the PREVIEW environment
| # | Step | Who | Status |
|---|---|---|---|
| 0.1 | Verify embedding-ranked recommendations are recorded: open Discover signed in after 00:00 UTC, then run the recent-events query (it should show `ranked_with = embedding` for an embedding-group account). Until now only `weighted` rows exist because embeddings did not exist. | Owner runs query, engineer reads it | Waiting on the new UTC day |
| 0.2 | Verify application attribution with a scoring version: make one application from Discover on preview, then read `applications.source_scoring_version`. | Owner | Not done |
| 0.3 | Verify a control-group user on the real preview (needs a second account whose group is `control`; groups are decided by account id). | Owner | Not done |
| 0.4 | Google sign-in: Google Cloud OAuth client, Supabase Google provider, redirect `assembly://google-signed-in` plus the web redirect. Code is wired (`src/lib/auth.tsx`, sign-in screen); the provider is not configured. | Owner | Not done |
| 0.5 | GitHub sign-in: GitHub OAuth app, Supabase GitHub provider, "Allow manual linking" on, redirect URLs (web `/github-linked` and `assembly://github-linked`). Web returns to setup mid-onboarding now. | Owner | The preview provider reports ON (health check, 21 Dec); the full round trip with a real GitHub account is not yet seen |
| 0.6 | Supabase Auth URL configuration for the preview site (so confirmation emails return to it). | Owner | Not done |
| 0.7 | Email sending (a real SMTP provider; the default is rate-limited). Decide the provider first. | Owner | Open decision |
| 0.8 | Seed sample data on preview if wanted (`scripts/deploy/seed-preview.mjs`, `preview-sample.sql`). | Owner approves | Optional |
| 0.9 | Reset the preview database password (it was once shared in chat). | Owner | Not done |
| 0.10 | Restore drill. | Owner + engineer | **Done locally on 21 Dec 2026** (a real preview backup restored into a local PostgreSQL 17 copy: all 52 tables match; see `docs/RECOVERY.md`). **Still untested:** restore into a real second Supabase project, storage files, and signing in as a restored user |
| 0.11 | Live acceptance run with three real confirmed accounts: `node scripts/beta/acceptance.mjs --env preview`. | Owner provides accounts | Not done |

### Stage 1: a real two-person run on preview (web)
Run all 16 required scenarios from PRD section 15 with real accounts: create account, onboarding, discover, create project, apply from a second account, accept, verify the team, start a sprint, create and finish tasks, submit a contribution, review it, connect GitHub and verify evidence, messages, notifications, ship, confirm showcase attribution. Record each as pass/fail in PRD section 15. **This is the single most valuable thing not yet done.**

### Stage 2: signed-in QA of everything built recently (nothing below has been seen signed in)
The redesigns were checked only by typecheck, tests and static mockups, because no one could sign in headlessly. Owner should look at each on preview and report with screenshots:
- Web onboarding: eight steps, the languages tiles (native-script names), GitHub step states, the full-screen welcome with floating project cards and ticker.
- Home: sidebar tooltips, new checklist links, seat cards, empty state.
- Discover: filter chips, filter sheet (role/time/skills now match the same seat), seat cards, match tooltip.
- Project page: the new numbered "spec sheet" layout (fills up to 1880px, index, glance strip, ten-block match bars). Check at 1920, 1280, 1024, 768, 390.
- New logo (BrandMark) and favicon.
- Create project page: still squeezed by the browser page zoom (open: drop the preview card, exempt Create from zoom, or remove zoom).
Also from the PRD's outstanding QA list: the Build task drawer against the design, a screen-reader pass, Realtime under real connections.

### Stage 5 (launch preparation, 23 Dec): read `docs/STAGE_5_LAUNCH_REPORT.md`. Nothing is published; no launch happened (site not on production). Materials, plan, analytics and feedback are ready for your approval

### Stage 4 (production readiness, 22 Dec): read `docs/STAGE_4_DEPLOYMENT_REPORT.md`. The website is NOT on production; section 10 lists your steps (domain, hosting project, read-only migration check, backup, email sender, support contact)

### Stage 3 (web QA) is done as far as it can be without real accounts: read `docs/STAGE_3_QA_REPORT.md` (section 8 lists your steps)

### Stage 3 (old numbering): phones
| Step | Who |
|---|---|
| App IDs, `eas.json`, an EAS project (`npx eas init`); iOS needs an Apple push key, Android a Firebase key | Owner |
| Preview builds: iOS (TestFlight) and Android | Owner + engineer |
| Two-person end-to-end test on real phones; verify push delivery (does not work reliably in Expo Go) | Owner |
| Decide whether the phone setup should match the new eight-step web flow (it does not today) | Owner |

### Stage 4: private beta (5 to 10 people), then 20 to 50 students
Goal (PRD section 14): learn whether people understand the product, whether projects receive applications, whether founders respond, whether teams stay active, whether projects ship, and whether builders value proof of work. Decide before starting: seed projects for the cold start, and whether the A/B starts 50/50 or with a smaller embedding group. Fix the A/B sample size and success criterion in advance (PRD section 11).

### Stage 5: production setup (each step needs the owner's explicit approval)
1. Apply migration **049** to production (preflight, then the file on its own, then `supabase/preview_049_checks.sql` Parts A to C). Take a fresh backup first. Rollback: `supabase/rollback_049.sql`.
2. Deploy the three Edge Functions (`embed`, `github-verify`, `github-activity`) to production with `scripts/deploy/functions.mjs --env production --apply --confirm-production <ref>`. Secrets: `ALLOWED_ORIGINS`, `EMBED_SWEEP_SECRET` (24+ characters, same value in Vault as `embed_sweep_secret`), `GITHUB_TOKEN`. Never set `ALLOW_LOCALHOST` on production.
3. Schedule the embedding sweep on production (pg_cron every 10 minutes, secret from Vault). Enable `pg_cron` and `pg_net` first.
4. GitHub OAuth app, Supabase GitHub provider, "Allow manual linking", redirect URLs; Google provider; email provider and confirmation redirects.
5. A production Vercel project, a domain, and `node scripts/deploy/build-web.mjs --env production`. Production keeps long caching only for content-hashed files.
6. Run `scripts/deploy/health.mjs --env production` and the read-only diagnostic; record the result.

### Stage 6: legal and store
Privacy Policy and Terms reviewed by a lawyer and published at public addresses (the App Store needs a privacy-policy URL); set `SUPPORT_EMAIL` in `src/lib/legal.ts`; App Store and Play listings; submit. Decide moderation ownership (who checks reports, how often; admins use the SQL editor today).

---

## 4. Work done in the latest sessions that is NOT yet production-verified

- **Migration 049 (preview only):** scoring version and `ranked_with` on events, server-derived attribution on applications, account kinds (admin, app-metadata flag via `set_account_kind`, email-pattern rules) excluded from reports, and the privacy fix (a signed-in person can read only their own experiment group). Local tests: upgrade from a 048 database, rollback, 54 recommendation checks.
- **Embeddings:** real gte-small vectors (via a local copy of the same model) show the right project ranking first on a controlled corpus. Thresholds are 0.80 and 0.88 in `src/lib/scoringConfig.ts`; they came from 25 test pairs and are **not universally calibrated**. Real preview similarities sit in a narrow band (max 0.838 so far). Re-measure with real data (`docs/RECOMMENDATION_SCORING.md`).
- **Filtering bugs fixed:** role, "needs my skills" and time now require the same open seat; the time filter uses the seat's own hours (matches the card).
- **Tracking client:** failed impression writes now retry (3 times, 30 s apart) and fall back if migration 049 is absent.
- **Web UI work** (listed in Stage 2).

---

## 5. Features still to build (from PRD sections 5 and 17)

Launch does **not** require these. Do not build them before Stages 0 to 3 are done.

### Priority 2: core product improvements (next)
- **The owner's six priority features (PRD 5.18):** Project Continuity and Verified Project Milestones first, then Individual Contribution History and Reliability Signals, then the Verified Builder Passport and Team Compatibility Insights. Today the pieces exist (sprints, roadmap, retrospectives, health, badge, GitHub verification) but not the combined records.
- **Applications:** a better application centre (withdrawn and expired in one view); team invitations (a founder invites a specific builder, who accepts or declines); a clear "recruiting / full" badge.
- **Building experience (5.14):** explicit milestone outcomes; task-to-task dependencies; a per-member accountability summary and a weekly team summary; ship requirements; one chronological team activity feed.
- **Portfolio as proof of work (5.15):** public builder profile and showcase link (needs the privacy review in PRD section 10 first); project case studies; contribution history page; team attribution (separating what the team built from one person's contribution; the most important requirement here).
- **Smaller items:** persistent drafts across devices; named shortlists; retrospective as its own web page; teammates' planned-absences card; let people choose their handle (auto-generated handles are unfriendly); archived project state; changing a member's role title; move ranking to the server past about 10,000 projects.
- **From the 24-idea backlog (5.17), P2 items:** start with **moderation** (admin queue, reasons, account restrictions) before the user base grows; also saved builders and collections, sprint summaries, health alerts, milestone timeline view, project templates and starter kits, demo pages, contribution analytics, builder portfolio.

### Priority 3: differentiation (later)
- **AI Project Copilot** (needs a model provider and key from the owner; rules-based versions come first): idea to scope, milestones, tasks, roles and sprint plan; blocker detection.
- Smarter compatibility: schedule overlap, working style, complementarity, "dismiss with a reason", a feedback loop from applications, acceptances and completed projects (needs real data).
- Technical documentation workspace; decision log; activity digest (in-app first; email after a provider is chosen); experience and growth tracker (never claim proficiency from participation alone); peer reviews and feedback (private by default, with retaliation protection); Demo Day events; integrations (Slack, Linear, Notion, calendar) one at a time; public showcase URLs; project analytics; community builder discovery.
- Rule from the owner: avoid turning Assembly into a follower-based social network.

### Not started, specific items to design and test
- GitHub verification edge cases must **fail closed**: forks, renamed or deleted repositories, deleted evidence, revoked OAuth access; behaviour when GitHub is disconnected (past acknowledged work stays; to confirm).
- Account deletion: ownership transfer, retention, anonymisation (PRD section 9).
- Messages queued offline are lost if the app closes before sending (accepted for v1; persist the outbox later).

---

## 6. Open decisions (the owner should answer)

1. Email provider for sign-up emails and, later, digests.
2. Should GitHub verification be required for code roles (to deter gaming the badge)?
3. Seed projects for the first cohort, to avoid an empty Discover?
4. Start the A/B at 50/50 or with a smaller embedding group? What is the success criterion and sample size?
5. Who may message a founder before applying?
6. What is public on a builder profile and a showcase, before any public link exists?
7. Moderation: who reviews reports, and how often?
8. Create page: drop the preview card, exempt it from browser zoom, or remove zoom everywhere?
9. Should the phone setup match the new eight-step web flow? Should the phone app icon and splash get the new logo? Remove the leftover text-size scaling hook (`src/lib/textScale*.ts`, currently a no-op)?
10. When real users arrive, consider the paid plan's daily backups (the owner has said no Pro for now).

---

## 7. Known issues and technical debt

- Lint: the last full run reported 44 errors (the PRD's recorded baseline was 32). Most are React-compiler style rules (setState inside effects, refs read during render) in existing code, plus a few in new code. Not triaged.
- Preview, not production, holds all the new embedding data; production has none and no embeddings function.
- Variant versus ranking: someone in the embedding group without embeddings yet is ranked by the original score but still counted in that group. `ranked_with` and `people_ranked_with_embeddings` (in `evaluate_recommendations.sql`) now expose this; analyse by who was actually ranked with embeddings.
- `teammate_affinity` does a full scan plus sort (the pgvector index is unused for it). Fine at thousands of rows; rewrite before tens of thousands.
- The scoring version label (`w1`) is bumped by hand when scoring logic changes; only the numbers are fingerprinted automatically.
- Browser page zoom (125% on windows 1400px and wider) interacts badly with some layouts; onboarding switches it off, the Create page does not.
- Edge Function tests mock the Supabase API, GitHub and the embedding model; the real embed function has been called only unauthenticated (it refuses correctly) and by the scheduled sweep on preview.
- A signed-in user can call `rec_variant_of` but now gets nothing for anyone else; the assignment function is otherwise unchanged (stable 50/50 from the account id).

---

## 8. What "done" means here

From PRD section 15: a feature is not complete because its screen exists. It needs the UI, the backend behaviour, server-enforced permissions, input validation, loading, empty and error states, unit and database tests, verified platform behaviour, verified real production behaviour where it applies, and updated documentation. Use the six status words: Implemented, Tested, Production configured, Production verified, Not started, Proposed. Never call something production-ready because its code or migration file exists.

## Dark mode (22 December 2026)
Website only. Settings, Appearance: Light, Dark, or Match my device (default: Light; the page reloads on choosing). Phones are always light. How it works: `src/theme/scheme.web.ts` decides the scheme before anything renders; `src/theme/webTokens.web.ts` holds the light and dark colours (and restates the Tailwind classes that are baked with fixed colours); hardcoded colours in components were replaced with theme tokens or `pick(light, dark)` (light mode and phones are unchanged). Checked: tests for the resolver, matching light and dark token sets and WCAG AA contrast (`tests/unit/theme_dark.test.ts`), and headless screenshots of the signed-out pages. **Not checked:** every signed-in screen in dark (needs the owner's review). The default is Light; to change it, edit `DEFAULT_MODE` in `src/theme/themeResolve.ts`.
