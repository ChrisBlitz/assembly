# Setup guide: operator name, support address, and rebuilding the Production site

Nothing here has been done. Steps marked **YOU** need your accounts or decisions. Steps marked **ME** I can do when you say so. Do not skip the order: set the values only after forwarding is tested.

## 0. Facts checked first

- **US hosting statement is accurate:** the Production Supabase project is in region **us-east-1** (checked with the Supabase CLI today; Preview is us-east-2). Vercel serves the static site worldwide from its network, and the policy only claims the Supabase hosting location.
- **Backup retention is not implemented anywhere.** `scripts/backup/` only has `backup.mjs`, `verify.mjs`, `restore.mjs` and `lib.mjs`; none of them deletes anything, and there is no scheduled job, no cron entry and no document that sets a period. The Supabase Free plan has no managed backups. The only backups are the folders you create by hand in `backups/` (today `production-2026-12-19T23-14-40` and `production-2026-12-22T23-37-54`, which hold the old test accounts) and the copies you stored. **So no retention period may be stated (not 90 days, not any number).** If you want one, you must first choose it, write a procedure (for example "delete backups older than N days, on this date each month"), run it, and only then state it. I can write a small prune script and a checklist on request.
- **One wording to decide:** the policy says "encrypted backup copies". The copies you stored off this computer are encrypted, but the folders in `backups/` on this computer are plain files (they include the password-hash table). Either encrypt or delete those, or change the sentence to "backup copies of the database (the copies stored off this computer are encrypted)". I have not changed the text.

## 1. Set OPERATOR_NAME (YOU decide, ME edit)

1. Decide the exact name to publish: your full name, a trading name, or an organisation. Do not publish a name you do not want public.
2. In `src/lib/legal.ts` line 10 change `export const OPERATOR_NAME = '';` to `export const OPERATOR_NAME = 'Your Name or Organisation';`. The pages then say "Assembly is run by Your Name or Organisation."
3. Tell me the name and I will make the edit and run the tests.

## 2. Set SUPPORT_EMAIL (after step 3 and 4 work)

In `src/lib/legal.ts` line 11 change `export const SUPPORT_EMAIL = '';` to `export const SUPPORT_EMAIL = 'support@assemblyapp.dev';` (only if forwarding is proven). The pages then show "Questions or requests ..." in both documents. The test in `tests/component/safety.test.tsx` now accepts either state.

## 3. Set up support@assemblyapp.dev forwarding (YOU, at Porkbun)

Your DNS is already at Porkbun, so Porkbun can add the mail records for you. Per Porkbun's help pages, forwarding is free (up to 20 addresses per domain, no catch-all) and adding a forward sets up its mail servers (`fwd1.porkbun.com` priority 10 and `fwd2.porkbun.com` priority 20) ([forwarding guide](https://kb.porkbun.com/article/10-how-to-set-up-email-forwarding), [Porkbun forwarding product page](https://porkbun.com/products/email_forwarding)). The exact button names may differ slightly; follow what the page shows.

1. Sign in to porkbun.com, open **Domain Management**, find `assemblyapp.dev`, and open its **Email Forwarding** (or **Email**) section.
2. Add a forward: address `support`, forward to **an inbox you read daily** (use your own address, and not an address that is secret to you, because it appears in message headers).
3. Save. Do **not** change, delete or "reset" any other DNS record: the A record to Vercel, the `www` CNAME, the `send` records (they belong to Resend and keep password-reset and sign-up emails working), and the wildcard record all stay as they are.
4. Know the limit: replies go out from your own address, not from support@. To answer as support@ you would need Gmail "Send mail as" or a paid mailbox (not researched here; do not pay for anything without deciding).
5. A domain can have only one mail provider. Today it has no mail records, so nothing conflicts.

## 4. Test inbound support email (YOU, then ME for the read-only check)

1. Wait a few minutes. Send a test from a **different** address than the one you forward to (for example a second personal account) to `support@assemblyapp.dev`, subject "Assembly support test 1".
2. Within about 10 minutes it should arrive in your forwarding inbox. Also look in Spam; if it is there, mark it "not spam".
3. Send a second test from a third provider if you have one. Note the time each took.
4. Reply to one. Confirm it reaches the sender (from your personal address).
5. Tell me it works. I will run the read-only check `node scripts/deploy/domain-check.mjs --domain assemblyapp.dev`, which should show mail records present (`ok [inbox]`) and that the `send` and DKIM records for Resend are still intact. Then check that a **password-reset email still arrives** (Resend path) so you know forwarding did not disturb sign-up emails.
6. Only after steps 1 to 5 pass, set `SUPPORT_EMAIL` (step 2). Keep a reminder to check this inbox daily after launch.

## 5. Rebuild the Production site after the values are set (ME, on your word)

Run from `/Users/krishparapoil/newApp1/assembly`. This builds and stages only; it does **not** deploy.

```
export PATH=$HOME/.local/node/bin:$PATH
# 1. The launch gate: must print [] (nothing missing)
node --import ./tests/register.mjs --experimental-strip-types --no-warnings -e "import('./src/lib/legal.ts').then(m=>console.log(m.legalLaunchBlockers()))"
# 2. Tests and types
node --import ./tests/register.mjs --experimental-strip-types --no-warnings --test tests/unit/legal.test.ts
npx jest -c jest.config.js tests/component/safety.test.tsx
npm run typecheck
# 3. Build and stage for Production (typecheck-gated)
node scripts/deploy/build-web.mjs --env production && node scripts/deploy/stage-vercel.mjs --env production
```

Then I verify the staged folder: linked to the `assembly` project, only the Production Supabase ref, no secrets, no source maps, the operator name and support address present in the legal chunk, canonical `https://www.assemblyapp.dev`, indexable, and the toast fix and GitHub changes included. Deploying (`vercel deploy --prod`) is a separate step that needs your explicit approval. The current staged folder does **not** contain the new legal text.

## 6. Before you publish the legal pages

A qualified person should review the text (see `docs/LEGAL_DRAFT_REVIEW_2026-12-23.md` section 6). The two reviews that matter most before launch: the age rule (13 and over) and whether privacy laws in your users' countries need anything this text lacks.
