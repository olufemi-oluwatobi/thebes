-- Gorilla Squad · 0021 · the shop: we sell products ourselves. A product can be hosted (we take the payment and deliver it),
-- a marketer's link brings the buyer to its page, and the sale is credited to that marketer's deal automatically.
ALTER TABLE products ADD COLUMN hosted INTEGER NOT NULL DEFAULT 0 CHECK (hosted IN (0, 1));
ALTER TABLE products ADD COLUMN price_cents INTEGER CHECK (price_cents IS NULL OR price_cents >= 0);
ALTER TABLE products ADD COLUMN currency TEXT NOT NULL DEFAULT 'USD';
ALTER TABLE products ADD COLUMN youtube_id TEXT;
ALTER TABLE products ADD COLUMN access_url TEXT;   -- revealed after purchase: a community invite, a booking page, an app

-- what the buyer gets (deliverable, track, video, lesson) and what anyone can preview (sample, trailer)
CREATE TABLE product_files (
  id          TEXT PRIMARY KEY,
  product_id  TEXT NOT NULL REFERENCES products(id),
  r2_key      TEXT NOT NULL,
  name        TEXT NOT NULL,
  mime        TEXT NOT NULL,
  size        INTEGER NOT NULL DEFAULT 0,
  role        TEXT NOT NULL CHECK (role IN ('deliverable', 'sample', 'track', 'video', 'trailer', 'lesson')),
  position    INTEGER NOT NULL DEFAULT 0,
  created_at  INTEGER NOT NULL
) STRICT;
CREATE INDEX product_files_product ON product_files(product_id, role, position);

-- one purchase. The split is fixed when it is paid; the money reaches wallets once the refund window has passed.
CREATE TABLE orders (
  id               TEXT PRIMARY KEY,
  product_id       TEXT NOT NULL REFERENCES products(id),
  seller_user_id   TEXT NOT NULL REFERENCES users(id),
  buyer_user_id    TEXT REFERENCES users(id),
  buyer_email      TEXT NOT NULL,
  amount_cents     INTEGER NOT NULL CHECK (amount_cents >= 0),
  currency         TEXT NOT NULL,
  status           TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'failed', 'refunded')),
  provider         TEXT,
  provider_ref     TEXT,
  checkout_url     TEXT,
  link_code        TEXT,
  relationship_id  TEXT REFERENCES relationships(id),
  marketer_user_id TEXT REFERENCES users(id),
  commission_cents INTEGER NOT NULL DEFAULT 0,
  fee_cents        INTEGER NOT NULL DEFAULT 0,
  seller_cents     INTEGER NOT NULL DEFAULT 0,
  paid_at          INTEGER,
  refund_until     INTEGER,
  released_at      INTEGER,
  created_at       INTEGER NOT NULL,
  updated_at       INTEGER NOT NULL
) STRICT;
CREATE UNIQUE INDEX orders_provider_ref ON orders(provider_ref) WHERE provider_ref IS NOT NULL;
CREATE INDEX orders_product ON orders(product_id, status);
CREATE INDEX orders_relationship ON orders(relationship_id, status);
CREATE INDEX orders_release ON orders(status, released_at, refund_until);

-- access to what was bought: by a secret token (for a buyer who is not signed in) and by email or account
CREATE TABLE access_grants (
  id          TEXT PRIMARY KEY,
  order_id    TEXT NOT NULL UNIQUE REFERENCES orders(id),
  product_id  TEXT NOT NULL REFERENCES products(id),
  email       TEXT NOT NULL,
  user_id     TEXT REFERENCES users(id),
  token       TEXT NOT NULL UNIQUE,
  created_at  INTEGER NOT NULL
) STRICT;
CREATE INDEX access_grants_email ON access_grants(email);
CREATE INDEX access_grants_user ON access_grants(user_id);
