# Handoff: Rosenberg Farm ordering site

Saved 2026-12-01. Read this first, then `CLAUDE.md`, `README.md` and `SETUP.md`.

## Where things stand

- **Live site:** https://rosenberg-farm.vercel.app (admin at `/admin`). Vercel project `rosenberg-farm`, deploys automatically from `main` of `github.com/nadavr33-netizen/rosenberg-farm`.
- **Database:** Supabase project ref `gyinhkjgymlwbyyreksm` (`https://gyinhkjgymlwbyyreksm.supabase.co`), free plan. `supabase/setup-all.sql` (schema + example data) has been run. Vercel has `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` (a `sb_publishable_…` key) set for Production.
- **Built and deployed:** customer flow (welcome → produce → delivery + details → payment → order page), bank-transfer payment with a hold that auto-cancels, admin (email sign-in, orders & distributions, stock per distribution, statuses, invoice-number field, CSV export, settings incl. product photos, WhatsApp links, admins), Hebrew/English, `/terms` and `/privacy` drafts, daily keep-alive cron (`/api/keepalive`, `vercel.json`).

## Open issues, in order

1. **Supabase was paused** for inactivity (site showed "האתר לא זמין כרגע" on 2026-12-01). The owner was asked to click **Restore project** in Supabase. Confirm the site loads, then confirm the keep-alive cron runs (Vercel → project → Cron Jobs / logs).
2. **Admin sign-in is not yet confirmed working.** The free plan wouldn't let the owner edit email templates, so sign-in relies on the magic link (PKCE, handled by `@supabase/ssr` on `/admin`). The first link "didn't work"; likely cause was Supabase URL Configuration. Check it is: Site URL `https://rosenberg-farm.vercel.app`, Redirect URLs include `https://rosenberg-farm.vercel.app/admin`. The link must be opened in the same browser that requested it. If it still fails, consider adding a `/auth/callback` route that calls `exchangeCodeForSession`, or a password option for admins.
3. **Example data is still live.** Products, prices, distribution points, dates, stock, bank details and dealer number in the database are examples. The owner replaces them in admin → Settings once he can sign in.
4. **Never tested end to end in a browser.** Cloud sessions here could not reach the npm registry, so the code was only type-checked against stubs and server-rendered; Vercel's build is the real check. Place a test order, confirm it in admin, cancel it.

## Next development steps (owner-approved direction; ask before signing up for paid services)

- **Bit and PayBox via Grow** (Grow supports both): payment request with the order number, webhook that marks the order paid; then set `online_payments_enabled` in settings. Ask the owner for official Bit/PayBox logo files.
- **Automatic invoices** through a certified service (Grow's own, Morning or iCount); B2B invoices above ₪5,000 before VAT need an allocation number (from June 2026).
- **Notifications:** order confirmation, transfer details, hold-expiry reminder, day-before reminder (SMS and/or email).
- **Legal review** of `/terms` and `/privacy`; accessibility statement unless the turnover exemption applies.
- Later: own domain, Supabase paid plan when taking real orders.

## Decisions already made (don't relitigate)

Hebrew RTL first plus English; payment only Bit, PayBox, bank transfer (no card form); stock counts never shown to customers; each customer step about one phone screen; one app with an admin area for a few admins; all customer writes go through the `place_order` SQL function.

## Related

- Launch checklist doc: https://claude.ai/artifact/ExEwsV5hAR6X5S7u5vJ4Fc
- Clickable prototype (UX reference): https://claude.ai/artifact/117zCD9DpcYRaMpRvbmeMj
