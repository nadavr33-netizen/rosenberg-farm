# Rosenberg Farm ordering site

Start a new session by reading HANDOFF.md (current state and next steps). See README.md for the layout and SETUP.md for deployment. Product spec and decisions: Hebrew RTL first with English; payment only Bit, PayBox, bank transfer; stock counts never shown to customers; each customer step about one phone screen.

- Everything runs on Cloudflare: Next.js on Workers (OpenNext), D1 database, R2 photos. Deploys from `main` via Workers Builds (`npm run cf:deploy` applies D1 migrations).
- All customer writes go through `placeOrder` in `src/lib/db.ts` (POST `/api/order`); keep price, fee and stock checks there. The D1 triggers in `migrations/0001_schema.sql` are the last line of defence against overselling; keep them.
- Admin access = row in `admins` with a password hash; every `/api/admin/*` route goes through `asAdmin` (`src/app/api/admin/guard.ts`). Admin writes are limited to the columns listed in `src/lib/admin.ts`.
- Schema changes: add a new `migrations/000N_*.sql`; never edit an applied migration.
- Next steps planned: Grow payment connection (Bit/PayBox + webhook marking orders paid), automatic invoices (Morning/iCount API), SMS/email notifications.
- Ask the owner before signing up for any paid service (including Workers Paid).
