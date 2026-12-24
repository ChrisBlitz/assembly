# Tests

Run everything: `npm test` (typecheck, then all four suites). Nothing here touches your Supabase project or the network.

| Command | What it covers | Tooling |
|---|---|---|
| `npm run typecheck` | TypeScript across the app | `tsc` |
| `npm run test:unit` | Pure logic: search, filters, recommendations, team fit, roadmap, progress honesty, credit rules, GitHub client (mocked), time zones, session storage, performance | Node's built-in test runner (nothing installed) |
| `npm run test:components` | Screens and components rendered with awkward data: sign-in, onboarding, feed, create-from-template, profile, Demo Day, project page… | Jest + React Native Testing Library (`jest-expo`) |
| `npm run test:db` | The real migrations on an isolated in-memory Postgres (PGlite), with two to seven simulated signed-in users: Row Level Security, triggers, functions, storage rules, report/block, hardware proof and parts, the full two-user scenario | PGlite (dev dependency) |

`supabase/check_migrations.sql` tells you which migrations your real Supabase project still needs.

**Not covered (needs a phone or a separate dev Supabase project):** real Supabase Auth (email delivery, sessions), Storage uploads, Realtime, push permissions, on-device layout/keyboard/animation, and true parallel requests.
