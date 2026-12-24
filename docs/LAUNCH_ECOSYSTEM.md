# Building the first project ecosystem (honestly)

**Status: PREPARED. Nothing has been created in production.** Prepared 23 December 2026.

## The problem

Assembly is only useful to a student if, on the first visit, they find a project they would genuinely want to join. An empty Discover page is the biggest launch risk. The fix is **real projects from real people**, recruited one at a time. It is not seed data.

## Rules (non-negotiable)

- No fake users, no fake projects, no invented contributions, no inflated activity. Not even labelled "examples" on production: a visitor cannot tell.
- A project goes live only if its owner is a real person who agreed to run it and will answer applicants.
- Do not "boost" a project's numbers. If one is quiet, say so to its owner.
- The product itself must not imply there are more projects or users than there are.

## What the existing data shows

On 19 December production held 15 profiles and 13 projects from your earlier testing. **I cannot see whether those are real or test data** (production data is only readable by signed-in users and by you). Run `supabase/ecosystem_report.sql` in the production SQL editor (read-only; returns names and yes/no flags only). It tells you which projects already meet the bar. Delete or hide any that are test data before launch; do not present them as opportunities.

## "Launch-ready" bar (each is a yes/no; the SQL file scores them)

| Criterion | Why | How the product helps |
|---|---|---|
| **Clear objective:** a pitch of 30+ and a description of 60+ characters | A student must understand it in 20 seconds | Project Studio enforces these minimums |
| **Defined MVP:** what is in V1 and what is out | Projects that can finish are the ones that cut scope | Studio's vision step requires both |
| **Specific roles:** open roles each with skills and a description (20+ characters) | "Developer wanted" does not convert | Studio's team step requires skills and a description per role |
| **Realistic hours:** 2 to 20 hours a week per role | 40 hours a week means a job, and students have classes | Check by hand (Studio does not cap it) |
| **Milestones:** at least 3 | A roadmap makes "will this ever end?" answerable | Studio suggests a first-sprint roadmap |
| **Active owner:** did something in the last 14 days and finished onboarding | The number-one reason applications die is silence | Applications expire at 48 hours, which makes silence visible |
| **Recruiting:** switched on | | |
| **Can realistically reach completion** | Judgement, not a field. Prefer a scope one team can ship in 4 to 8 weeks | Ask the owner: "what would shipped look like in 6 weeks?" |

A project is **launch-ready** when all of the first seven are yes and the eighth is your honest judgement.

## How to recruit the first 8 to 12 projects (target, not a forecast)

1. **List people you already know** who are building something or want to: classmates, a society or club committee, a hackathon team, a final-year project group, a student startup, an open-source maintainer who wants contributors. Write 15 to 25 names. Aim for **diversity of roles** (design, backend, frontend, data, content), because a project that needs a designer attracts designers.
2. **Ask each in person or by a direct message** (section 5 of `LAUNCH_MATERIALS.md`). Offer one thing: "I'll help you set it up in 30 minutes."
3. **Sit with them while they use Create project.** This is the most valuable research you will do: every place they hesitate is a product bug. Write it down (`docs/LAUNCH_OPERATIONS.md`, feedback log).
4. **Apply the bar.** Run the ecosystem report. For each "to_fix" item, ask the owner for the specific fix. Do not fix their project yourself.
5. **Stagger go-live** so the Discover page is never empty and never stale: 8 projects before you tell anyone; the rest as founders are ready.
6. **Know every owner by name.** For the first month, message each owner after 3 days of no activity. (A weekly team check-in prompt already exists in the product.)

## Which projects are a poor fit

- "Uber for X" with no scope, no milestones and no one who can build it.
- Projects that need paid work, equity, or contracts (non-goals in the PRD).
- Hardware projects (non-goal for now).
- Projects whose owner wants a free developer and will not commit time.
- Anything whose owner will not tell you who they are.

## Success measures for the ecosystem (real numbers only, from `launch_funnel.sql` and `ecosystem_report.sql`)

| Measure | First target (not a forecast) |
|---|---|
| Launch-ready projects live before any public post | 8 |
| Projects with an open role and an active owner after 2 weeks | at least 6 of those 8 |
| Applications per launch-ready project in the first 2 weeks | at least 1 on most of them (if fewer, the matching or the project pages need work, not more marketing) |
| Applications answered within 48 hours | most of them |
| Teams that start a sprint | at least 3 within 4 weeks |
| First project shipped | within 8 weeks (a real ship, not a rushed one) |

If the first three are missed, **stop acquiring users** and fix the supply side.
