# Handoff: Rosenberg Farm ordering site

Saved 2026-12-23. Read this first, then `CLAUDE.md`, `README.md` and `SETUP.md`.

## Where things stand

- **Moved to Cloudflare (2026-12-23), on branch `claude/lucid-feynman-4hmhfo`, not yet merged or deployed.** The owner asked to move all infrastructure to Cloudflare. Hosting moved from Vercel to Cloudflare Workers (OpenNext), the database from Supabase Postgres to D1, photos from Supabase Storage to R2, and admin sign-in from Supabase email links to in-app email + password. Supabase only ever held example data, so nothing needed copying.
- **Tested locally** in Cloudflare's runtime (`wrangler dev`, local D1/R2) with headless Chromium: full customer order through the UI, the order page, every refusal path of `placeOrder`, 12 simultaneous orders for 6 tins (exactly 6 succeed), admin sign-in and lockout, owner first sign-in with `SETUP_CODE`, status/invoice/stock edits, archive-on-delete, photo upload and serving, owner protection, cross-site write refused, hold expiry. Not yet run on real Cloudflare: this cloud environment can't reach Cloudflare's API.
- **Old setup still live until switched:** https://rosenberg-farm.vercel.app on Vercel + Supabase project `gyinhkjgymlwbyyreksm`. Once the Cloudflare site works, the owner can delete the Vercel project and the Supabase project.

## Open issues, in order

1. **Merge the branch to `main`** (Vercel will then fail to build, since the Supabase code is gone; that's expected — disconnect or delete the Vercel project).
2. **Owner sets up Cloudflare** per `SETUP.md` steps 2–4: account, import the repository in Workers Builds (build `npx opennextjs-cloudflare build`, deploy `npm run cf:deploy`), add the `SETUP_CODE` secret, first sign-in. Check the first deploy log: the D1 database and R2 bucket should be created automatically and both migrations applied. If the build token can't run migrations, paste the two migration files into the D1 console (SETUP.md explains).
3. **Workers plan.** Free plan allows 10 ms CPU per request; a sign-in measured ~20 ms (PBKDF2, 100k iterations) and page renders may exceed 10 ms, giving occasional Error 1102. Recommend Workers Paid (US$5/month) before real orders; the owner hasn't decided. Password hashes store their iteration count, so it can be changed later without resetting passwords.
4. **Example data is live** in the new database too (products, prices, points, dates, stock, bank details, dealer number). The owner replaces it in admin → Settings.
5. **Test on the live Cloudflare site:** place an order, confirm it in admin, cancel it; upload a product photo.

## Next development steps (owner-approved direction; ask before signing up for paid services)

- **Bit and PayBox via Grow** (Grow supports both): payment request with the order number, webhook route (e.g. `/api/grow/webhook`) that marks the order paid; then set `online_payments_enabled` in settings. Ask the owner for official Bit/PayBox logo files.
- **Automatic invoices** through a certified service (Grow's own, Morning or iCount); B2B invoices above ₪5,000 before VAT need an allocation number (from June 2026).
- **Notifications:** order confirmation, transfer details, hold-expiry reminder, day-before reminder (SMS and/or email). Cloudflare Email Service or an SMS provider; a Cron Trigger would be needed for reminders.
- **Legal review** of `/terms` and `/privacy` (privacy text may mention the old providers; update to Cloudflare); accessibility statement unless the turnover exemption applies.
- Later: own domain on Cloudflare.

## Decisions already made (don't relitigate)

Hebrew RTL first plus English; payment only Bit, PayBox, bank transfer (no card form); stock counts never shown to customers; each customer step about one phone screen; one app with an admin area for a few admins; all customer writes go through `placeOrder` on the server; everything hosted on Cloudflare.

## Related

- Launch checklist doc: https://claude.ai/artifact/ExEwsV5hAR6X5S7u5vJ4Fc
- Clickable prototype (UX reference): https://claude.ai/artifact/117zCD9DpcYRaMpRvbmeMj
