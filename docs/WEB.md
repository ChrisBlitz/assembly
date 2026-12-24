# Assembly on the web

The web app is the same Expo Router app as iOS and Android, running in the browser through React Native Web. It uses the same Supabase project, the same accounts, the same Row Level Security and the same queries. There is no separate backend, database or login.

## Run it

```sh
cd ~/newApp1/engineered
export PATH="$HOME/.local/node/bin:$PATH"
npx expo start --web            # dev server, opens http://localhost:8081
npm run build:web               # production build into dist/
```

With mock data and no network (screenshots, layout work): `GALLERY=1 npx expo start --web`, then open `/?as=dana` (or `marcus`, `leo`, `ana`).

## Deploy

`npm run build:web` writes a static single-page app to `dist/`. Any static host works (Vercel, Netlify, Cloudflare Pages, S3 + CloudFront). The host has to send every unknown path to `index.html`, so links like `/project/123` load the app. Both configs are already in the repo:

- **Vercel:** `vercel.json` (SPA rewrite, long-lived caching for hashed assets, basic security headers).
- **Netlify / Cloudflare Pages:** `public/_redirects` is copied into `dist/`.
- HTTPS is required in production (OAuth redirects, the clipboard and Web Share APIs, and secure session storage all need it). Every host above gives it automatically.

The build needs the same `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_KEY` as the phone app. That key is the public anon key; RLS protects the data. **Never put the service-role key in an `EXPO_PUBLIC_` variable.** The production build was scanned and contains no service-role key.

## Security headers (`vercel.json`)

Every page is sent with a Content-Security-Policy, HSTS (one year), `X-Frame-Options: DENY`, `nosniff`, a strict referrer policy and a locked-down permissions policy.

| CSP directive | Value | Why |
|---|---|---|
| `default-src` | `'self'` | everything else is blocked unless listed |
| `script-src` | `'self'` | the app is static files only; no inline scripts, no `eval` |
| `style-src` | `'self' 'unsafe-inline'` | React Native Web writes its styles into `<style>` tags at run time |
| `img-src` | `'self' data: blob: https://*.supabase.co` | avatars, covers and screenshots from Supabase Storage, previews of a photo you just picked. Images from other hosts are deliberately blocked (no tracking pixels) |
| `font-src` | `'self'` | the fonts are shipped with the app |
| `connect-src` | `'self' blob: data: https://*.supabase.co wss://*.supabase.co https://api.github.com` | Supabase (database, auth, storage, Edge Functions), Realtime over a WebSocket, GitHub's public API for repo and profile panels, and `blob:` for photo uploads |
| `frame-ancestors` / `base-uri` / `object-src` / `form-action` | `'none'` / `'self'` / `'none'` / `'self'` | no embedding, no plugins |

Signing in with GitHub is a full-page redirect, so it is not limited by the CSP. **If you use a Supabase custom domain** (for example `api.yourdomain.com`), add `https://api.yourdomain.com wss://api.yourdomain.com` to `connect-src`.

Other headers: `Strict-Transport-Security: max-age=31536000` (no `includeSubDomains` or `preload` on purpose; add them only once every subdomain is HTTPS-only), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`. Not set: `Cross-Origin-Opener-Policy` (not needed: sign-in uses redirects, not popups) and `unsafe-eval` / inline scripts (not allowed, not needed).

**If you use a Supabase custom domain**, add it to `connect-src` (`https://api.example.com wss://api.example.com`) and to `img-src`.

### Checking the policy

`scripts/csp-check.mjs` serves a build with the exact policy from `vercel.json` and does two things: it runs 12 policy probes (Supabase and GitHub API hosts allowed; other hosts blocked, for `fetch`, WebSocket and images) and it opens pages, failing on any violation or blank page.

```bash
GALLERY=1 npx expo export --platform web --output-dir /tmp/dist-csp      # the offline demo backend
npm i --no-save playwright-core                                          # once; needs a Chromium (set CHROME=/path/to/chromium)
node scripts/csp-check.mjs /tmp/dist-csp "/ /discover /profile /inbox /workspace/p-budget /create"
```

| Proven locally by this script | Needs a real Vercel preview (not provable here) |
|---|---|
| the app's pages run under the policy (scripts, styles, fonts, images, no eval) | sign-in and session refresh against real Supabase Auth |
| allow and deny decisions for Supabase, GitHub API and other hosts | Realtime over a WebSocket (messages, presence) |
| `blob:` and `data:` fetches used by photo upload | uploading an avatar and a cover to Storage and seeing them render |
| | GitHub OAuth redirect and return to `/github-linked` |
| | GitHub-related calls: connect, verify a check-in link, sync activity, repo and profile panels |
| | Edge Function calls from the browser (CORS with your real origin) |

### Vercel preview checklist (browser console open; any "Refused to …" line means the policy needs a change)

1. Open the preview URL, refresh on a nested page, open a deep link in a new tab.
2. Sign up with a throw-away email; the confirmation link returns to `/sign-in`; sign in.
3. Reload; you stay signed in. Sign out and in again.
4. Open two browsers (two accounts), send a direct message each way: it appears live without a refresh, and "online" shows.
5. Upload an avatar and a project cover; both render after a reload.
6. Connect GitHub; you return to the app and the profile shows the account. Check "Not connected" and "cancel" paths too.
7. Submit a check-in with a GitHub PR link and run the check; read the verdict. Press "Sync GitHub" twice quickly: the second says "Synced a moment ago".
8. From the browser console of the preview site, call a function from a **different** origin (for example paste a `fetch` on another site): it must fail with a CORS error. From the preview site itself it must work.

## Supabase dashboard (once per web domain)

Authentication → URL Configuration → **Redirect URLs**, add:

- `https://<your-domain>/sign-in` (the sign-up confirmation link; the app sends people to `/sign-in?mode=in`, so allow the page and its query, or use `https://<your-domain>/**`)
- `https://<your-domain>/reset-password` (the password-reset email link)
- `https://<your-domain>/github-linked` (returning from GitHub after "Connect GitHub")
- the same two with `http://localhost:8081` for local development

If the web app is the main site, set **Site URL** to `https://<your-domain>`. The phone redirects (`assembly://…`) stay as they are.

## Bundle size

Metro doesn't tree-shake, so three things used to ship whole to the browser. Each is fixed with web-only code; phone builds are unchanged.

| Change | Saved (raw) |
|---|---|
| `scripts/babel-lucide-per-icon.js` rewrites each `import { X } from 'lucide-react-native'` to a per-icon import, for web builds only (see `babel.config.js`) | ~1.8 MB |
| `push.web.ts`: no `expo-notifications` in the browser (it can't receive Expo pushes anyway) | ~40 KB |
| `GestureRoot.web.tsx`: no `react-native-gesture-handler` in the browser (nothing on web uses it) | ~270 KB |
| `polyfills.web.ts`: browsers already have `URL` | ~20 KB |

## Web design ("Concept C")

Web-only; phones are untouched (all of it is in `.web` files, or behind `useShell()`, which is always false on phones).

- **Tokens:** `src/theme/webTokens.web.ts` maps the design's palette onto the existing token names. It updates the `colors` object in the browser and appends CSS for the compiled NativeWind classes. Native keeps `theme/index.ts` as it was.
- **Type:** Newsreader (the one new dependency, `@expo-google-fonts/newsreader`, imported only from `webFonts.web.ts`) for page titles and project names; Geist for everything else.
- **Shell** (`components/web/Sidebar.tsx`): a 64px icon rail (search, Home, Discover, Inbox, Notifications, your Teams, Settings, you), a contextual 232px sidebar for the Discover and project sections, and a breadcrumb top bar.
- **Screens redone:** Home, Discover cards, project page, the workspace pages (Overview, Board, Roadmap, Team, Discussion, Contributions, from `?view=`), Profile (portfolio layout), Apply (seat / what-happens-next column), Create (stepper and live preview), onboarding (stepper and live profile preview), Settings (section menu), Notifications and Inbox side panels, and the ⌘K command palette. Everything reads the real hooks and Supabase data.
- **Not in the design's form yet:** the 6-step onboarding (the app's real flow has 3 steps), per-day availability bars on Apply, team threads in the Inbox, an Apply button on Discover cards.

## Matching the Concept C design (source: the design HTML in ~/Downloads)

The design file ("Assembly web redesign - Concept C UI.html") holds 26 real pages with their own stylesheet; the numbers below come from it, not from guesses.

- **Primitives** (`components/web/ui.tsx`): `Tx` (Geist weights as real font files, Geist Mono labels, Newsreader), `Card`, `Chip`, `Btn`, `Bar`, `Toggle`, `Kbd`, `Up`, `Meta` with the design's exact heights and radii (chip 22/6, button 32/8, nav item 32/8, input 36/8, card 12).
- **Serif (Newsreader) is used only** for: onboarding, Apply and Create titles, the project name and pitch, the profile name and project names, the applicant name, the Ship page. Everything else is Geist.
- **Shell:** 68px rail, 232px sub-navigation, 48px top bar with per-page actions (`useTopBarActions`).
- **Per-screen web components:** `HomeWeb`, `SeatCard`, `DiscoverHeader`, `ProjectWeb`, `ProfileWeb`, `NotificationsWeb`, `WorkspaceViews`, `CreateSide`, `ApplyAside`. Each has a `.web.tsx` implementation and a native stub; phone screens are unchanged.
- **Shared form controls** (`Field`, `DropdownField`, `Button`) have a web-only branch for the design's input and button sizes.

## How it fits together

| Concern | Phones | Browser |
|---|---|---|
| Layout | Bottom tab bar, full-width screens (unchanged) | ≥1024px: sidebar (Home, Discover, Build, Inbox, Profile, Settings, New project, Search ⌘K). 768–1023px: icon rail. <768px: the phone layout with the tab bar. Pages centred at a readable width. |
| Session storage | Keychain / Keystore (`secureSession.ts`) | `localStorage` (`secureSession.web.ts`, Supabase's own web default). Signing in or out applies to every tab. Tokens refresh automatically; an expired session goes back to sign-in. |
| Alerts and confirms | The OS alert (`Alert` from `@/lib/alert` is React Native's own) | A real dialog (`alert.web.tsx`): Escape cancels, Enter confirms, focus starts on the main action. React Native Web's own `Alert.alert` does nothing, so without this every "Delete?" or "Leave?" would silently fail. |
| Sheets | Bottom sheet | Centred dialog (`DialogSheet`) on wide windows |
| Sharing | The system share sheet | Web Share where the browser has it, otherwise the text and the page link are copied |
| Opening a project card | The card grows into the page | A normal page navigation (back/forward work) |
| Inbox | List, then the chat on its own screen | Split view: list on the left, the conversation on the right (`/inbox?with=<id>`, so links and back/forward work). Enter sends, Shift+Enter adds a new line. |
| Home / Discover / Workspace | One column | Two columns (Home, Workspace), a 2–3 column card grid (Discover) |
| GitHub connect | In-app browser sheet | Goes to GitHub in the same tab and returns to `/github-linked` |
| Signed-out deep link | — | Opening `/project/123` signed out goes to sign-in, and after signing in you land back on `/project/123` |
| Push notifications | Expo push | Not on web (the in-app inbox still works) |

**Rule for platform files:** a `.web` file has to have the same extension as the file it replaces (`layout.ts` with `layout.web.ts`, `alert.tsx` with `alert.web.tsx`). Metro looks up `x.web.ts`, then `x.ts`, then `x.web.tsx`, so `alert.ts` would hide `alert.web.tsx`.

Shared screens call `usePage()`, `useShell()`, `usePageTitle()` and `useBarInset()` from `@/lib/layout`. On phones these are constants or no-ops (`layout.ts`), so native rendering doesn't change. The web versions add widths, columns and browser-tab titles. Platform checks in the code are compiled away in native builds; the iOS and Android bundles contain none of the web-only code.

## What was tested

- Typecheck, 198 unit tests and 232 component tests (native code paths) pass. Lint is unchanged: 32 errors, all from before this work.
- iOS and Android JavaScript bundles build. The web-only code is absent from them (checked in the compiled bundles).
- Web, with mock data at 1440, 1920, 900 and 390px:
  - every main screen renders;
  - ⌘K jumps to the search box;
  - the filter sheet opens as a dialog and Escape closes it;
  - a card opens its project page, and browser back/forward work;
  - the project menu confirm works;
  - a deep link's Back button with no history goes Home;
  - the inbox split view opens a conversation, and Enter sends;
  - keyboard focus rings show on Tab;
  - no nested-button warnings.
- Web against the real Supabase, signed out, in both the dev server and the production build: sign-in renders, protected links redirect to sign-in, no errors.

**Not tested yet:**
- Signing in on the web with a real account, and live realtime between a phone and a browser. This needs a test account; it wasn't done against production without permission.
- Running on a physical iPhone or Android device.
- GitHub connect on the web (needs the redirect URLs above and GitHub OAuth switched on).
