# Legal text draft: what changed, the evidence, and what still needs a decision (23 Dec 2026)

This is a draft for you and a qualified reviewer. It is **not legal advice and claims no legal compliance.** Source: `src/lib/legal.ts` (Privacy Policy and Terms of Service, shown at `/legal/privacy` and `/legal/terms`). Nothing is deployed or published.

## 1. What changed, and why (every statement was checked against the code or Production)

| # | Change | Evidence |
|---|---|---|
| 1 | New "Who runs Assembly" section in both documents. Until `OPERATOR_NAME` is filled in it says "a small independent project, run by the people who publish this website". No name or support address was invented. The contact lines appear only when `SUPPORT_EMAIL` is set | `OPERATOR_NAME` and `SUPPORT_EMAIL` are empty in `legal.ts`; the domain has no mail receiving set up |
| 2 | Feedback: what is collected (topic, seriousness, message, page without ids, "may contact me"), who reads it, email shown only with consent, deleted with the account, warning not to enter passwords or private details | Migration 051 (applied), `src/lib/feedback.ts` |
| 3 | Reports: you see your own; the people who run Assembly read all of them. Removed "Reports are kept so we can look after the community, even if the person who sent them leaves" (see section 4, it was false) | `reports read own` policy; `reports_reporter_id_fkey ... ON DELETE CASCADE` on Production |
| 4 | Error reports: error text, part of the technical trace, page address without the query, browser user agent, account id, deleted after 30 days | `src/lib/errorReport.web.ts`; migration 048; cron job `assembly-prune-client-errors` exists on Production |
| 5 | Providers named: Supabase (database, sign-in, file storage, hosted in the United States), Vercel (serves the site), Resend (sends confirmation and password-reset emails). Expo kept, now "if a phone app is used" | Resend SMTP is configured for Production Auth; Vercel hosts the site; the Production project region is us-east-1 |
| 6 | GitHub: removed "from your phone"; says your browser asks GitHub's public service, GitHub can see the request, a linked username is not proof of ownership, and connecting or checking by GitHub is not available yet. Terms: a GitHub link is one the person gave us | `src/lib/github.ts`, `githubRepo.ts` call `api.github.com` from the browser; GitHub provider and functions are off on Production |
| 7 | Usage events described plainly: finished onboarding, first project viewed, and which projects were shown and opened in Discover (position and ranking used), tied to your account | `activation_events` (onboarding_completed, first_project_viewed) and `discovery_events` (project, kind, surface, rank, score, variant) |
| 8 | Deletion: now lists feedback and the reports you sent; says a report about someone else is not deleted when that person leaves; says backup copies exist, that no fixed time for deleting old copies has been set, and that an account can remain in a backup until that backup is deleted. **No retention period was invented** | `delete_my_account()` deletes the auth user and cascades; `reports.target_id` has no foreign key; you keep encrypted backups |
| 9 | Age: left exactly as it was ("aged 13 and over"), flagged for legal review below | |
| 10 | Also added: browser local storage keeps your sign-in session; profile photos and project cover images have public web addresses, so "nothing is visible when signed out" now carries that exception; "early project, may change or stop" in the Terms; reports are read by operators in the Terms | `secureSession.web.ts` (localStorage); the `avatars` and `project-covers` buckets are public |
| 11 | `LEGAL_UPDATED` is now "December 2026" | |

Nothing accurate was deleted. The one sentence removed (reports kept) was wrong; "your phone" push wording was narrowed to "if you use a phone app".

## 2. Tests added or kept passing

`tests/unit/legal.test.ts` (7 tests): no placeholder text ever shows to visitors; contact and operator lines appear only when set, and `legalLaunchBlockers()` lists what is still empty; every service and data type is named; "30 days" matches migration 048; "reports you sent are deleted" matches migration 021's cascade; no promise of GitHub checking or ads; the age sentence is unchanged. The existing legal screen tests (16, in `safety.test.tsx`) still pass.

## 3. Decisions for you

1. **Who runs Assembly:** a person or an organisation? Give the exact name to publish (set `OPERATOR_NAME`).
2. **Support address:** create the mailbox or forwarding for it, test that it receives, then set `SUPPORT_EMAIL`.
3. **Backup retention:** how long will you keep backups? The text says only that they exist. Do not state a period you are not going to follow.
4. **Reports on account deletion:** today a report you sent disappears when you delete your account, so a person who reports someone and then leaves erases the evidence. The text now says so. If you would rather keep reports, that is a database change I have not made.
5. **Public images:** are you comfortable that profile photos and cover images are reachable by anyone with the address? (Listing is blocked since migration 050.) The text now says it. Making them private would be a product change.
6. **Region wording:** keep "hosted in the United States", or remove it?

## 4. Inconsistencies found between the old text and the app

1. "Reports are kept ... even if the person who sent them leaves": **false**, reports cascade-delete with the reporter. Fixed in the text.
2. "Nothing is visible to people who are not signed in": true for data, but profile photos and cover images have public addresses. Added.
3. Reports listed as "private": private from other members, not from the people who run Assembly. Added.
4. GitHub "from your phone": the launch is a website. Fixed.
5. The old policy listed only Supabase and Expo; Vercel and Resend also handle data. Added.
6. The code comment on error reporting says it sends the "browser name", but it sends the full user agent string (up to 200 characters). The text says user agent.
7. "A small number of usage events" understated the Discover tracking. Described.

## 5. Not verified, so not written into the text

- Whether the website ever registers a push token (`push.ts` is built for phones); the text says "if you use a phone app".
- How long Supabase, Resend and Vercel keep their own logs, and whether deleting your account removes you from those. Not stated. Worth asking your reviewer whether it must be.
- "Private" for direct messages means private inside the app; the people who run the database can technically read it. The text keeps the in-app wording, and you may want the reviewer to look at it.

## 6. For a qualified reviewer (I cannot decide these)

- Whether the **age of 13** is acceptable for your users' countries (some places set a higher age of digital consent, and children's privacy laws can require parental consent or specific wording).
- Which data-protection laws apply to your users (for example EU/UK rules or US state laws) and what they require that this text lacks: a named controller, the lawful basis for each use of data, a list of user rights and how to exercise them, stated retention periods, transfers to the United States, and data-processing terms with Supabase, Vercel and Resend.
- The Terms: limitation of liability and "as is" enforceability, governing law and where disputes are heard, how to report infringing or illegal content and how you respond, whether you need a licence wording for what users post, and whether you may suspend accounts as written.
- Whether feedback and error logs need separate notice or consent where you operate.

## 7. Before launch

`legalLaunchBlockers()` in `src/lib/legal.ts` returns the empty values (today: the operator name and the support address). The website must be rebuilt after they are set. The staged production build does **not** yet contain these legal changes.
