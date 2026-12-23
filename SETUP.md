# Putting the Rosenberg Farm site online (Cloudflare)

About 20 minutes, no terminal needed. Everything runs on **Cloudflare**: the site (Workers), the database (D1) and product photos (R2). The code stays on **GitHub**, and every change merged to `main` goes live by itself.

## 1. GitHub

The code is in the private repository `nadavr33-netizen/rosenberg-farm`. Nothing to do here.

## 2. Cloudflare account

1. Create an account at https://dash.cloudflare.com/sign-up (free, no card needed to start).
2. Plan: the **free Workers plan** is fine for setting up and testing. Before taking real orders, switch to **Workers Paid** (US$5 a month): the free plan allows 10 ms of computing per request, and sign-in and some pages need more, so on the free plan they can sometimes fail with "Error 1102". Paid allows far more and also covers the database and photo storage this site needs.

## 3. Connect the repository (first deploy)

1. In Cloudflare open **Workers & Pages → Create → Import a repository**. Connect GitHub when asked, then choose `rosenberg-farm`.
2. Fill in:
   - **Project name:** `rosenberg-farm` (must match; it is the Worker's name in `wrangler.jsonc`)
   - **Build command:** `npx opennextjs-cloudflare build`
   - **Deploy command:** `npm run cf:deploy`
   - **Production branch:** `main`
3. Click **Create and deploy**. The first build takes a few minutes. It creates, by itself:
   - the database `rosenberg-farm` (D1), with all tables and the example data;
   - the photo store `rosenberg-farm-images` (R2);
   - the site at an address like `https://rosenberg-farm.<your-name>.workers.dev`.

If the deploy log says a database step was not allowed: open **Storage & Databases → D1 → rosenberg-farm → Console**, paste all of `migrations/0001_schema.sql`, run it, then do the same with `migrations/0002_starting_data.sql`.

## 4. Owner's first sign-in

1. In Cloudflare open **Workers & Pages → rosenberg-farm → Settings → Variables and Secrets → Add**. Type: **Secret**. Name: `SETUP_CODE`. Value: any long code you make up (at least 8 characters, for example three random words). Save, and let it redeploy.
2. Open `https://YOUR-ADDRESS/admin`, tap **כניסה ראשונה של בעל המשק** (Farm owner, first sign-in), and enter the owner email (**nadavr33@gmail.com**, set in `migrations/0002_starting_data.sql`), the setup code and a new password.
   - The setup code works only while the owner has no password, so it is harmless afterwards. You can delete the secret once you're in.
3. From now on, sign in with the email and password.

## 5. Replace the example data

1. In **Settings**: farm details and bank account, products and prices (add photos), distribution points with dates, contact phone and WhatsApp links, delivery areas and fees. Add other admins at the bottom, each with a first password you pass on to them.
2. In **Orders & distributions**, choose each distribution and set how many of each product it gets.
3. Place a test order on the site, confirm it in admin, then cancel it.

## Good to know

- **Payments**: customers pay by bank transfer, and you confirm each transfer in admin. Bit and PayBox show as "coming soon" until a payment company (for example Grow) is connected; that's the next development step.
- **Invoices**: issue them for now in your invoicing service (for example Morning) and type the invoice number into the order in admin.
- **Unpaid transfers**: an order not marked paid within the hold time (24 hours by default, changeable in Settings) is cancelled automatically and its stock goes back on sale.
- **Passwords**: an admin changes their own at the bottom of Settings. The owner can give any other admin a new password from the admin list. If the owner forgets theirs, a developer runs `npm run set-password -- <email>` (needs Wrangler signed in to the Cloudflare account).
- **No pausing**: unlike the old Supabase free plan, the Cloudflare database never pauses, so no keep-alive job is needed.
- **Backups**: D1 keeps a history of the database ("Time Travel": 7 days on the free plan, 30 on Paid); restore from **D1 → rosenberg-farm → Time Travel** if something goes badly wrong.
- **Own domain**: buy one (for example `rosenberg-farm.co.il`), add it to Cloudflare, then **Workers & Pages → rosenberg-farm → Settings → Domains & Routes → Add custom domain**.
- **Legal pages**: `/terms` and `/privacy` are a starting draft. Have a lawyer review them before a wide launch.

## For developers

```bash
npm install
npm run db:migrate:local
```

```bash
ADMIN_PASSWORD=testpass123 npm run set-password -- nadavr33@gmail.com --local
```

```bash
npm run preview
```

`npm run preview` builds for Workers and serves it on http://localhost:8787 with a local D1 database and R2 bucket (kept in `.wrangler/`). For the first-sign-in flow locally, put `SETUP_CODE=…` in `.dev.vars`. Schema changes go in a new file `migrations/000N_….sql`; deploys apply it automatically.
