# Launch plan: where to find the first users, and how to judge it

**Status: PREPARED. No community has been contacted and nothing has been posted.** Prepared 23 December 2026.
**Read this first:** every "rules" cell below says how well I could verify it. Reddit and Discord rules are set by each community's moderators and change, so **read the rules on the day, and ask a moderator when in doubt.** Banned for spamming is worse than not posting.

## 1. What success means

**Registrations are not success.** The number that matters: **active teams**, meaning a team with a sprint in progress where someone finished a task or a check-in in the last 14 days. Everything else exists to produce that.

North-star: *active teams.* Supporting measures come from `supabase/launch_funnel.sql` (the funnel) and `supabase/ecosystem_report.sql` (supply). "Legitimate user" = confirmed email, completed onboarding, and a profile that is ready (funnel step 3), not just an account.

## 2. Phases and targets (targets, not forecasts; reached by real people only)

| Phase | Goal | How | Do not move on until |
|---|---|---|---|
| **0. Gate** | 8 launch-ready projects, live site, monitoring, feedback channel | `LAUNCH_ECOSYSTEM.md`, the gate list in `LAUNCH_MATERIALS.md` | The gate list is all ticked |
| **1. First 25** | 25 legitimate users, **at least 10 of whom applied or created a project** | Personal invitations to founders and the students they already work with; sit with each one | At least 3 teams have started a sprint, **or** you know exactly why not (from feedback) |
| **2. To 50** | 50 legitimate users | One warm channel (a society or one university Discord, with a moderator's yes) and one feedback-style community post | Funnel steps 2 to 5 are not collapsing (section 4) |
| **3. To 100** | 100 legitimate users | Hackathon follow-ups, a student newsletter, referrals from teams that shipped | First project shipped; a showcase page worth sharing exists |
| **Then** | Repeat what worked; stop what did not | Weekly review (section 5) | |

**Stop and fix, don't push harder, if:** fewer than half of new people finish onboarding; applications go unanswered past 48 hours; or fewer than 3 launch-ready projects have an active owner.

## 3. Channels

| Channel | Audience | Why it fits | Posting requirements and rules | Approach | Limits | Rules verified? |
|---|---|---|---|---|---|---|
| **Direct invitations** (people you know) | Founders and students in your network | The warmest audience; you can watch them use it | None | Section 5 of `LAUNCH_MATERIALS.md`. One at a time, then sit with them | Does not scale; it is the point of phase 1 | n/a |
| **University societies, clubs, entrepreneurship and CS clubs** | Students who already want to build | Existing groups with shared goals and a committee that can help | Committee agreement | Ask a committee member to forward a short message or give you 5 minutes at a meeting | Slow; depends on one champion | n/a |
| **University Discord servers** | Students in one course or society | Students already ask "who wants to build X" there | Each server's rules; many ban promotion or unsolicited links | Message a **moderator first** with the Discord text in the materials; use only the channel they give you | Many say no; one server is a small audience | **No.** Check each server |
| **Hackathon communities** (local events, Devpost, MLH-run events) | People who just formed a team and built something in 24 to 48 hours | Hackathon projects usually die the week after. A place to keep building is a real need | Each event's organisers and Discord rules; some have a "team formation" channel for finding teammates (described in a TechTogether guide) | Contact **organisers** and offer "keep your hackathon project going"; do not drop links into team-formation channels as a visitor | Timing depends on events; organisers may decline | Partly (the existence of team-formation channels is documented by a third-party guide; the rules are per event) |
| **Reddit: r/SideProject and similar "share your project" communities** | Builders sharing side projects | Built for feedback on projects | Third-party guides describe it as feedback-friendly, with a self-promotion flair; **I could not confirm the current rules from the subreddit itself** | One feedback-style post using the Reddit text in the materials, flaired as the rules require, disclose that you built it, answer every comment | Reddit communities punish anything that reads as an advert | **Not verified. Read the sidebar and the pinned posts** |
| **Reddit: r/webdev** | Web developers | Large and relevant | **A third-party source says project sharing is limited to "Showoff Saturday" and commercial promotion is barred.** Treat as likely; confirm | Only on that day, in that thread, if the rules still say so | Showoff threads get little attention; "commercial" is judged by mods | Third-party only; confirm |
| **Reddit: r/csMajors, r/learnprogramming, r/cscareerquestions, r/EngineeringStudents, r/startups** | Students and early-career people | Large and exactly your audience | **Unknown to me.** I found no authoritative rules, and some of these communities restrict self-promotion heavily | **Do not post promotion.** Take part genuinely; if a thread asks "how do I find teammates for a project", answer helpfully and mention Assembly only if the rules allow it and only once | Account history counts: a profile that is mostly self-promotion looks like spam | **No** |
| **Reddit: your own university's subreddit** | Your campus | Warm and local | Often needs moderator approval | Message the moderators first (modmail) | Small and varies | **No** |
| **Hacker News "Show HN"** | Developers | Honest technical feedback | Official rules: must be something people can **try**; **sign-up pages and landing pages don't count**; title starts "Show HN"; no asking for upvotes | **Not yet.** Assembly requires an account and a live site with projects. Revisit after phase 3, ideally with a showcase page that works without signing in | A flop in a big venue is hard to recover from | Yes, from Hacker News's own pages |
| **LinkedIn (personal post)** | Your network, recruiters, faculty | Good for founders and for credibility | LinkedIn's normal terms | The LinkedIn text in the materials, from your own account, with a personal reason | Reaches your network, not strangers | n/a |
| **Student newsletters** | Students at one university or in one field | Trusted, targeted | Each editor decides; some charge | Email the editor with the short explanation; offer a story ("student finishes a project through Assembly") only once one is real | **Do not pay** without your approval; may refuse; slow | n/a |
| **Final-year project and capstone coordinators** | Students who must build a project with a team | A real, scheduled need | Faculty agreement | Offer Assembly as a place to run a capstone team (only after the build tools have proved themselves) | Needs a trusted relationship and a stable product | n/a |
| **Product Hunt, Indie Hackers** | Makers | Visibility | Not researched | **Later.** Not for the first 100 | A big launch with an empty site does harm | **Not researched** |

**Paid ads: none.** You said not to spend money without approval; nothing here needs it.

## 4. The funnel and where it will probably leak

The funnel (`launch_funnel.sql`): Registered, Completed onboarding, Profile ready, Project interaction, Applied or created, Active collaborator, Shipped contribution.

**These are hypotheses to test, not findings. There is no user data.**

| Likely leak | Why I suspect it | How you would see it | What to try (one change at a time) |
|---|---|---|---|
| Registered to onboarded | Web onboarding has 8 steps; production confirmation email must be clicked before sign-in | A big drop at step 2 | Watch three people do it; remove or reorder a step |
| Onboarded to project interaction | If Discover is sparse or irrelevant, nobody opens a project | Step 4 low, and `discovery_events` show impressions but no opens | More and better projects first; check matching |
| Interaction to applied or created | Applying now requires a real note, skills, a contribution and a first-week plan | Many opens, few applications | Ask three people what stopped them; shorten only if the quality bar allows |
| Applied to accepted | Founders slow or absent; applications expire at 48 hours | `Applications accepted` much lower than `submitted`, many expired | Founder prompts; check owners are active (`ecosystem_report.sql`) |
| Joined to active collaborator | Teams form but nobody starts a sprint | `Projects with a teammate` up, `Projects that started a sprint` flat | Sit with the founder; the first sprint setup may be unclear |
| Active to shipped | Scope too big | Teams active for weeks, no ship | Ask owners for smaller scope; see ecosystem bar |

## 5. Weekly review (30 minutes, same day each week)

1. Run `launch_funnel.sql`; record the seven numbers and the activity counts in a spreadsheet. **Do not edit past rows.**
2. Run `ecosystem_report.sql`; note launch-ready projects and quiet owners.
3. Run `admin_feedback_summary(7)` (after migration 051 is on) and read every message.
4. Pick **one** bottleneck. Write the change and the number you expect to move. Do it. Look again next week.
5. Message the owner of every project quiet for 3+ days.

## 6. What I need from you to start

Nothing is posted or sent until you approve. To begin phase 0: the domain, the support email, a list of 15 to 25 people for direct invitations, and your decision on pricing wording (or "say nothing").
