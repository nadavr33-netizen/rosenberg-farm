# Rosenberg Farm ordering site

Pre-order site for משק רוזנברג (Moshav Sde Nitzan): customers order mango, avocado, cherry tomatoes and olive oil for a distribution point or home delivery and pay by bank transfer (Bit and PayBox coming). A few admins manage distributions, stock, orders and settings at `/admin`.

- **Put it online:** [SETUP.md](SETUP.md)
- **Stack:** Next.js 15 (App Router) on Cloudflare Workers via OpenNext · D1 (SQLite) database · R2 for product photos · email + password admin sign-in
- **Database:** `migrations/0001_schema.sql` (tables and guard triggers) and `migrations/0002_starting_data.sql` (example data), applied on every deploy

## Where things are

| Path | What |
| --- | --- |
| `src/components/Shop.tsx` | Customer flow: welcome → produce → delivery + details → payment |
| `src/components/OrderPage.tsx` | Order confirmation and transfer details (`/order/RF-1234?t=…`) |
| `src/components/admin/` | Admin sign-in, orders & distributions, CSV export, settings, admins |
| `src/lib/db.ts` | Catalog, order lookup and `placeOrder`: prices, fees and stock are checked here, on the server |
| `src/lib/auth.ts` | Admin passwords (PBKDF2), sessions, owner first sign-in with `SETUP_CODE` |
| `src/lib/admin.ts` | Every admin read and write (only listed columns can be changed) |
| `src/app/api/` | `order` (customers), `admin/*` (signed-in admins only) |
| `src/app/img/` | Serves product photos from R2 |
| `src/lib/i18n.ts` | All Hebrew and English text |
| `wrangler.jsonc` | Worker, D1 and R2 bindings |

The database itself refuses overselling (trigger on `order_items`), stock below what's sold, and removing the owner, even if the app code has a bug.

## Run locally

See "For developers" at the end of [SETUP.md](SETUP.md).
