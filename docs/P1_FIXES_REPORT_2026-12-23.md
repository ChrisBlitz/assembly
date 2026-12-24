# P1 fixes and investigations (23 December 2026)

Follows `docs/PRD_V4_VERIFICATION_REPORT.md`. **Nothing here is deployed, applied to any database, or committed.** Production and Preview data, settings, secrets, DNS and billing were not touched. Production and Preview were read only.

## 1. Code fixes (working tree only)

| Finding | Change | Files |
|---|---|---|
| **B1** Terms and Privacy links on sign-up were not keyboard or screen-reader accessible | A small `LegalLink` renders a real link: in the browser an `<a href>` with `role=link` and `tabindex=0` (reached by Tab, opened with Enter, "open in new tab" works). The app still handles the click so the page does not reload. Phones keep a pressable word | `src/app/(auth)/sign-in.tsx` |
| **B2** Legal text scroll area not explicitly keyboard-focusable | The scroll area is now `tabindex=0`, `role=region`, named with the page title, and shows a visible focus ring (one CSS selector added to the existing focus rule) | `src/app/legal/[doc].tsx`, `src/components/AppFrame.web.tsx` |
| **B3** Google button's accessible name did not contain its visible text | The "G" was a text letter, so the button's visible text read "G Google". It is now a drawn mark (an SVG in the page's ink colour, hidden from assistive technology), so the visible text is "Google" and the name "Continue with Google" contains it. The look is nearly identical (checked in a screenshot) | `src/app/(auth)/sign-in.tsx` |

**Correction to the audit report:** B2 was overstated. My first test pressed Tab once (focus on the Back button) and then PageDown. On the live site, a second Tab reaches the text area in Chromium (which makes scrollers keyboard-focusable) and PageDown scrolls it. What was really wrong: the area was not explicitly focusable or named (axe fails it), and browsers that do not auto-focus scrollers, notably Safari, would leave keyboard users stuck. Severity lowered to Low and the report corrected.

### Tests for the fixes

- **New:** `tests/component/authA11y.test.tsx`, 5 tests: both legal words are links (`role=link`, `href`), pressing opens the page in the app and prevents a browser reload; the Google button has no stray "G" text and its name contains "Google"; both legal pages have a focusable (`tabIndex 0`), named, `region` scroll area. **Proof they work:** run against the old code, all 5 fail; with the fix, all 5 pass.
- **Real browser (Brave via Playwright, built site), re-run after the fix:**
  - Tab order on sign-up: Full name, Email, Password, Create Account, **Terms, Privacy Policy**, Google, GitHub, Log in.
  - Enter on Terms goes to `/legal/terms` **without a page reload**; clicking Privacy Policy goes to `/legal/privacy`.
  - Focus ring on the link: 2 px dark outline.
  - Legal page: Tab, Tab reaches `SECTION "Privacy Policy"` with a 2 px focus ring; PageDown moves the text 1,491 px; Home returns to the top.
  - **axe-core (WCAG 2.0 to 2.2 A and AA): 0 violations** on sign-in (sign-up and log-in modes, 1280 and 390), privacy and terms (before the fix: label-content-name-mismatch and scrollable-region-focusable).
  - The sign-in page still fits the 1280 × 720 window with no scrolling and no horizontal overflow.

## 2. Excess database privileges (B4): investigation and proposal

### What exists (read-only catalog queries on Production; Preview matches)

| Role | select | insert | update | delete | truncate | references | trigger |
|---|---|---|---|---|---|---|---|
| `anon` (signed out) | 35 tables | 31 | 31 | 31 | 35 | 35 | 35 |
| `authenticated` (signed in) | 45 | 37 | 35 | 34 | 40 | 41 | 41 |

Of 49 public tables, 14 already had their rights revoked by earlier migrations (they answer signed-out requests with 401). The rest carry Supabase's default grant of everything, to both roles. All 49 tables have RLS on; no column-level grants exist; no policy on any public table applies to `anon`. Sequences: both roles hold usage, select and update on the two sequences (`discovery_events_id_seq`, `contribution_events_seq_seq`).

### What is genuinely unnecessary (checked against all 51 migrations, all 99 policies, and every `.from()` and `.rpc()` call in the app: 30 tables used directly, 23 functions)

1. **Everything `anon` holds.** No policy applies to `anon`, and the app never reads or writes a table while signed out (it calls only the auth API and the public auth settings). The only things a signed-out visitor legitimately runs are 8 harmless helper functions, which are left alone.
2. **`TRUNCATE`, `REFERENCES` and `TRIGGER` for `authenticated`.** Row-level security does not govern these. The app never truncates; triggers and foreign-key checks run as the table owner.
3. **Rights for `authenticated` that no policy can use** (12 delete, 9 insert, 18 update on tables with no matching policy). RLS already refuses them. Removing them changes how the refusal looks (see 052b).

The app's actual needs are all kept: for every table the app touches, the privilege it uses is backed by a policy and stays granted (a new test reads the source code and asserts this).

### Proposal 1: `supabase/proposed/052_revoke_unneeded_privileges.sql` (recommended)

```sql
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke truncate, references, trigger on all tables in schema public from authenticated;
```

**Effects:**
- A signed-out request to any table now gets 401 "permission denied" instead of 200 with an empty list. Nothing in the app does this. `scripts/deploy/health.mjs` (the only probe that does) treats 401 as fine and 404 as "table missing"; I read its logic and it still passes.
- Signed-in behaviour does not change at all: every right a policy relies on stays; sequences stay for signed-in people (needed for generated ids).
- The SQL editor, Edge Functions, scheduled jobs, triggers and security-definer functions run as the owner or `service_role` and are unaffected.
- A new table created later still receives Supabase's default grants, so future migrations work as before (this migration does not change default privileges).
- Safe to re-run. Rollback: `grant all on all tables in schema public to anon, authenticated; grant all on all sequences in schema public to anon, authenticated;`
- When promoted to a numbered migration, regenerate `supabase/diagnose.sql` and `supabase/expected-schema.json` with `node scripts/dev/gen-diagnose.mjs` (a database test, D12, compares them with the migrations).

**Tests (all local, on a disposable PostgreSQL):**
- New `supabase/tests/stage6_proposed.test.mjs`, **11 checks pass**: before the file the broad rights exist; after it, `anon` holds nothing on any table or sequence, `authenticated` keeps usage on sequences and loses truncate, references and trigger; every right a policy depends on is still granted (all policies checked); every table operation found in the app source is still allowed; a signed-out read and a signed-out insert now get a permission error; a signed-in person cannot truncate; and normal signed-in use (create, read, update a project) still works; running it twice is safe.
- **The whole database suite was run with the proposal applied before every suite** (new hook `ASSEMBLY_EXTRA_SQL` in `supabase/tests/boot.mjs`, off by default): every suite ran, in two batches (the first stopped at D12, so the rest ran separately; three suites ran in both), and every check passed except two. The only two failures were artifacts of the experiment itself: D12 (the generated-schema comparison drifts because the hook changes what is generated) and G0 (its "before" precondition cannot hold when the file was already applied).
- Normal full run afterwards: **32 suites, 978 checks, 0 failed**.

### Proposal 2: `supabase/proposed/052b_revoke_dead_write_rights.sql` (optional; I do not recommend applying it now)

Removes the rights in item 3 above with one loop over the catalog. **It changes the refusal's form:** an UPDATE or DELETE on a table with no matching policy currently "succeeds with 0 rows"; afterwards it fails with "permission denied". The app never issues such a command, but existing database tests assert the "0 rows" form (the first hit: `security.test` "applicant cannot self-accept") and would need to accept either. I ran it once to see: it stopped the suite at that test. It is hygiene, not a fix; leave it until you want it.

### Optional and separate: default privileges for future tables

Commented at the bottom of 052. It would make new tables private by default, but every future migration would then have to grant what it needs, or the new table would exist yet be unusable by the app. Apply only together with that rule in your migration checklist. I do not recommend it for a first launch.

### How it would be applied (needs your approval first)

Preview first (SQL editor, paste the three lines), then run the signed-out probe (every table must refuse) and one signed-in pass; then Production the same way. I cannot run SQL on a hosted project from my tools.

## 3. The six Preview profiles without embeddings (B5): not a defect

Read-only investigation of Preview. All 6 have an empty headline, bio, skills list and interests list (accounts created and never taken through onboarding; created 20 to 23 December). `embedding_backlog()` selects a profile only when `profile_embed_text` (headline, bio, skills, interests) is non-empty, so skipping them is by design. The other 13 profiles all have text and all are embedded. Nothing was modified. A profile gets embedded as soon as its owner saves text.

## 4. The 41 dependency advisories (B7): review

`npm audit --omit=dev`: 1 critical, 15 high, 24 moderate, 1 low. I built a **development** web bundle (module paths included) and listed the packages that ship to the browser: **71 packages**. Only three flagged packages appear in it (`expo`, `react-native-svg`, `lucide-react-native`), and each is flagged only because of a **nested** dependency that is not in the bundle.

| Group | Packages | Reaches the browser? | Risk |
|---|---|---|---|
| Build and config tooling | `cross-spawn` (the one critical: command injection on **Windows** when spawning batch files), `@expo/cli`, `@expo/config`, `@expo/config-plugins`, `@expo/prebuild-config`, `@expo/metro-config`, `@expo/inline-modules`, `@expo/local-build-cache-provider`, `@expo/fingerprint`, `expo-splash-screen` (its config plugin), `xcode`, `plist`, `simple-plist` | No | Developer machine and build only. The plist, xcode and config-plugin packages generate native iOS projects (not used for the web launch). Needs hostile input or a Windows machine |
| Dev server and test tooling | `ws` (DoS via unbounded pong responses), `jest*`, `@jest/*`, `babel-jest`, `babel-plugin-istanbul`, `test-exclude`, `glob`, `minimatch`, `terser`, `postcss-selector-parser`, `node-forge` | No (the browser uses its own WebSocket; `ws` is not in the bundle) | Local development and CI only |
| Under a runtime package, but the vulnerable code is not shipped | `react-native-svg` and `lucide-react-native` (via `css-select`, `css-what`, `domutils`) | The libraries ship; `css-select`, `css-what` and `domutils` do **not** | The advisories concern parsing hostile CSS or very deep HTML in those nested packages; the app only draws fixed icons |

**Production runtime risk from these advisories: none found.** The Edge Functions run on Deno, not npm. Caveat: my check lists module paths in a development bundle, so a package pulled in only by a production-only code path would be missed; I found no sign of that. `npm audit fix --dry-run` made no change here, and the available "fixes" are Expo downgrades, which I did not pursue. **Recommended, no action now:** keep Expo SDK updates on your radar (most of these clear with a newer SDK), do not run `npm audit fix --force`, and add `npm audit --omit=dev` to CI with these tooling packages noted as accepted.

## 5. Summary of tests after the changes

| Check | Result |
|---|---|
| Typecheck | Clean |
| Lint | 52 errors, 68 warnings (unchanged baseline); the new test file and `stage6` test add none |
| Unit | 323 of 324; the one failure is the known load-sensitive speed test, **6 of 6 alone** |
| Components | **366 of 366** (24 suites; 5 new) |
| Database | **978 checks, 0 failed** (32 suites; 11 new). With 052 pre-applied: every suite ran and passed except the 2 explained artifacts |
| Real browser accessibility | **0 axe violations** on the 6 page/width combinations; keyboard checks pass (see section 1) |

## 6. What still needs your approval

1. **Deploy** the B1 to B3 fixes (Production, optionally Preview first). The live site keeps the three issues until then.
2. **Apply 052** to Preview, then Production (SQL editor). Recommended.
3. **052b** (optional, not recommended now) and the **default-privileges** step (optional, not recommended for launch).
4. Dependencies: nothing to approve; no change was made.
5. The local commit of the working tree (git identity still unset).
