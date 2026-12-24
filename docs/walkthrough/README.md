# Walkthrough: one software project, start to finish

Browser renders of the real Assembly screens (same code, same styles) on demo data, phone-sized (390 × 844). They are not photos from a device, and the people and projects are made up. The story: Dana posts **StudyMate**; Marcus applies; Dana accepts; the team runs a 30-day sprint.

1. **01–02 · Create:** structured blueprint: title (60), one-line pitch (140), problem & solution (300 words), what is in V1, what is out of scope, and a sprint end date that can never be more than 30 days out.
2. **03–04 · Apply:** the Week 1 deliverable (100 words) and the staked-hours checkbox are both required; the form says exactly what is missing.
3. **05 · The founder's queue:** applicants grouped by role, with the one closest to expiring on top (48-hour window).
4. **06–07 · Reviewing an application:** proof of work (sprints completed, completion rate, GitHub and Figma), the Week 1 deliverable and the hours committed.
5. **08–09 · Before the sprint:** the Launchpad (GitHub, Figma, Discord), and the checks the founder needs to pass to start. A teammate sees that it is waiting on the founder.
6. **10–12 · The sprint workspace:** the weekly check-in, the 4-week checklist with owners and dates, and the Pulse Check table (green, yellow, red).
7. **13 · Checking in:** a proof link and one sentence.
8. **14 · The founder's view of a flagged teammate:** two missed Sundays in a row, with **Re-open role**.
9. **15–16 · Around it:** the project page with the plan and **Open Workspace**, and the notifications a teammate gets.

## Launch and the badge

10. **17 · Ready to launch:** once most of the checklist is done (or the sprint is over) the founder is offered the launch.
11. **18–19 · Ship sheet:** the live product link and public repository are required; the founder sees who gets the Verified 30-Day Builder badge and, for anyone who doesn't, why (no check-ins, two missed in a row, sprint under a week). (The sheet is drawn over the page in these static captures.)
12. **20–21 · After shipping:** a teammate who earned the badge is told so in the workspace, and can write what they built in their own words.
13. **22–23 · The showcase:** milestones reached, and the team roster as `@handle` with each person's own words, or what they finished from the checklist, or their role.
14. **24 · A profile:** the badge with its project, and the share of started projects they finished.

Regenerate: `GALLERY=1 npx expo export --platform web` swaps the Supabase client for `gallery/mockSupabase.ts` (inert in normal builds), then drive the exported site with headless Chromium.
