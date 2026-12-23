-- Rosenberg Farm ordering site: database schema for Cloudflare D1 (SQLite).
-- Applied with `npm run db:migrate` (see SETUP.md). Example data is in seed/seed.sql.
-- Customers never touch tables directly: the site's server code (src/lib/db.ts) checks prices,
-- fees and stock. Admins sign in at /admin with email + password (src/lib/auth.ts).
-- Booleans are 0/1; money is REAL rounded to 2 decimals; dates are 'YYYY-MM-DD'; times are ISO-8601 UTC text.

PRAGMA foreign_keys = ON;

CREATE TABLE farm_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  name_he TEXT NOT NULL DEFAULT 'משק רוזנברג',
  name_en TEXT NOT NULL DEFAULT 'Rosenberg Farm',
  addr_he TEXT NOT NULL DEFAULT 'מושב שדה ניצן',
  addr_en TEXT NOT NULL DEFAULT 'Moshav Sde Nitzan',
  dealer_no TEXT NOT NULL DEFAULT '',
  contact_phone TEXT NOT NULL DEFAULT '',
  bank_benef_he TEXT NOT NULL DEFAULT '',
  bank_benef_en TEXT NOT NULL DEFAULT '',
  bank_name_he TEXT NOT NULL DEFAULT '',
  bank_name_en TEXT NOT NULL DEFAULT '',
  bank_branch TEXT NOT NULL DEFAULT '',
  bank_account TEXT NOT NULL DEFAULT '',
  transfer_hold_hours INTEGER NOT NULL DEFAULT 24 CHECK (transfer_hold_hours BETWEEN 1 AND 168),
  online_payments_enabled INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
INSERT INTO farm_settings (id) VALUES (1);

CREATE TABLE areas (
  id TEXT PRIMARY KEY,
  name_he TEXT NOT NULL,
  name_en TEXT NOT NULL DEFAULT '',
  fee REAL NOT NULL DEFAULT 0 CHECK (fee >= 0),
  sort INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE products (
  id TEXT PRIMARY KEY,
  cat TEXT NOT NULL CHECK (cat IN ('mango','avocado','tomato','oil')),
  name_he TEXT NOT NULL,
  name_en TEXT NOT NULL DEFAULT '',
  unit_he TEXT NOT NULL DEFAULT '',
  unit_en TEXT NOT NULL DEFAULT '',
  note_he TEXT NOT NULL DEFAULT '',
  note_en TEXT NOT NULL DEFAULT '',
  price REAL NOT NULL CHECK (price >= 0),
  vat INTEGER NOT NULL DEFAULT 0,
  image_path TEXT,
  sort INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE distributions (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL CHECK (type IN ('pickup','delivery')),
  date TEXT NOT NULL CHECK (date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  time_label TEXT NOT NULL DEFAULT '',
  name_he TEXT NOT NULL DEFAULT '',
  name_en TEXT NOT NULL DEFAULT '',
  place_he TEXT NOT NULL DEFAULT '',
  place_en TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  whatsapp TEXT NOT NULL DEFAULT ''
    CHECK (whatsapp = '' OR whatsapp LIKE 'https://chat.whatsapp.com/_%' OR whatsapp LIKE 'https://wa.me/_%'),
  area_ids TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(area_ids)),  -- JSON array of area ids
  active INTEGER NOT NULL DEFAULT 1,
  CHECK (type = 'delivery' OR name_he <> '')
);

CREATE TABLE stock (
  distribution_id TEXT NOT NULL REFERENCES distributions(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  allocated INTEGER NOT NULL DEFAULT 0 CHECK (allocated >= 0),
  PRIMARY KEY (distribution_id, product_id)
);

CREATE TABLE orders (
  id TEXT PRIMARY KEY,
  seq INTEGER NOT NULL UNIQUE,                 -- order number without the prefix, from 1001
  order_no TEXT NOT NULL UNIQUE,               -- 'RF-' || seq
  public_token TEXT NOT NULL,                  -- secret in the customer's order link
  distribution_id TEXT NOT NULL REFERENCES distributions(id),
  area_id TEXT REFERENCES areas(id),
  status TEXT NOT NULL DEFAULT 'await' CHECK (status IN ('await','paid','closed','cancelled')),
  pay_method TEXT NOT NULL CHECK (pay_method IN ('bit','paybox','transfer')),
  cust_name TEXT NOT NULL,
  cust_phone TEXT NOT NULL,
  cust_email TEXT NOT NULL,
  address TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  biz_name TEXT NOT NULL DEFAULT '',
  biz_id TEXT NOT NULL DEFAULT '',
  sms_opt_in INTEGER NOT NULL DEFAULT 0,
  lang TEXT NOT NULL DEFAULT 'he' CHECK (lang IN ('he','en')),
  subtotal REAL NOT NULL,
  delivery_fee REAL NOT NULL DEFAULT 0,
  total REAL NOT NULL,
  vat_amount REAL NOT NULL,
  invoice_no TEXT NOT NULL DEFAULT '',
  hold_until TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  paid_at TEXT,
  closed_at TEXT
);
CREATE INDEX orders_distribution_idx ON orders(distribution_id);
CREATE INDEX orders_status_idx ON orders(status);

CREATE TABLE order_items (
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES products(id),
  qty INTEGER NOT NULL CHECK (qty > 0),
  unit_price REAL NOT NULL,
  vat INTEGER NOT NULL,
  name_he TEXT NOT NULL,
  name_en TEXT NOT NULL,
  unit_he TEXT NOT NULL,
  unit_en TEXT NOT NULL,
  PRIMARY KEY (order_id, product_id)
);

CREATE TABLE admins (
  email TEXT PRIMARY KEY CHECK (email = lower(email)),
  name TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  is_owner INTEGER NOT NULL DEFAULT 0,
  password_hash TEXT,                          -- 'pbkdf2$<iterations>$<salt b64>$<hash b64>'; NULL = can't sign in yet
  added_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,                 -- SHA-256 of the cookie value
  email TEXT NOT NULL REFERENCES admins(email) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);

-- Failed sign-ins, to slow down password guessing (see src/lib/auth.ts).
CREATE TABLE login_failures (
  email TEXT NOT NULL,
  at TEXT NOT NULL
);
CREATE INDEX login_failures_idx ON login_failures(email, at);

-- Units already taken from a distribution's stock (cancelled orders don't count).
CREATE VIEW sold AS
  SELECT o.distribution_id, oi.product_id, SUM(oi.qty) AS qty
  FROM order_items oi JOIN orders o ON o.id = oi.order_id
  WHERE o.status <> 'cancelled'
  GROUP BY o.distribution_id, oi.product_id;

-- ---------- Guards (the database refuses these even if the code has a bug) ----------

-- Never sell more than a distribution's stock. Runs inside the order's transaction, and D1 runs
-- one write at a time, so two customers can't both take the last box.
CREATE TRIGGER order_items_stock_guard AFTER INSERT ON order_items
BEGIN
  SELECT RAISE(ABORT, 'out_of_stock')
  WHERE (SELECT COALESCE(SUM(oi.qty), 0) FROM order_items oi JOIN orders o ON o.id = oi.order_id
         WHERE o.status <> 'cancelled' AND oi.product_id = NEW.product_id
           AND o.distribution_id = (SELECT distribution_id FROM orders WHERE id = NEW.order_id))
      > COALESCE((SELECT allocated FROM stock WHERE product_id = NEW.product_id
                  AND distribution_id = (SELECT distribution_id FROM orders WHERE id = NEW.order_id)), 0);
END;

-- Reopening a cancelled order must not oversell either.
CREATE TRIGGER orders_reopen_guard AFTER UPDATE OF status ON orders
WHEN OLD.status = 'cancelled' AND NEW.status <> 'cancelled'
BEGIN
  SELECT RAISE(ABORT, 'out_of_stock')
  WHERE EXISTS (
    SELECT 1 FROM order_items mine
    WHERE mine.order_id = NEW.id
      AND (SELECT qty FROM sold WHERE distribution_id = NEW.distribution_id AND product_id = mine.product_id)
        > COALESCE((SELECT allocated FROM stock WHERE distribution_id = NEW.distribution_id AND product_id = mine.product_id), 0));
END;

-- Stock can't be set below what's already sold.
CREATE TRIGGER stock_below_sold_guard BEFORE UPDATE OF allocated ON stock
BEGIN
  SELECT RAISE(ABORT, 'allocated_below_sold')
  WHERE NEW.allocated < COALESCE((SELECT qty FROM sold WHERE distribution_id = NEW.distribution_id AND product_id = NEW.product_id), 0);
END;

-- The owner can't be removed or demoted.
CREATE TRIGGER protect_owner_delete BEFORE DELETE ON admins WHEN OLD.is_owner = 1
BEGIN SELECT RAISE(ABORT, 'The owner cannot be removed'); END;
CREATE TRIGGER protect_owner_demote BEFORE UPDATE OF is_owner ON admins WHEN OLD.is_owner = 1 AND NEW.is_owner = 0
BEGIN SELECT RAISE(ABORT, 'The owner cannot be demoted'); END;
