-- Gorilla Squad · 0019 · paying for listings, card top-ups through Bachs, and payout batches.
-- Listings are the money: a seller's first listing is free, then each listing costs a flat fee (NGN or USD), paid from the wallet
-- when it goes live. Admins can give free listings. No cut is taken from creators' jobs on new listings.

-- free listings a person can use: a ledger, the balance is the sum. +1 the first listing, +n from an admin, -1 when one is used
CREATE TABLE listing_credits (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id),
  delta       INTEGER NOT NULL CHECK (delta <> 0),
  reason      TEXT NOT NULL,
  offer_id    TEXT REFERENCES offers(id),
  created_by  TEXT REFERENCES users(id),
  created_at  INTEGER NOT NULL
) STRICT;
CREATE INDEX listing_credits_user ON listing_credits(user_id, created_at);
-- one free first listing per person, ever
CREATE UNIQUE INDEX listing_credits_first ON listing_credits(user_id) WHERE reason = 'First listing free';

-- what a listing paid to go live, once. Listings already live keep running as they are.
ALTER TABLE offers ADD COLUMN listing_paid_at INTEGER;
ALTER TABLE offers ADD COLUMN listing_paid_with TEXT CHECK (listing_paid_with IS NULL OR listing_paid_with IN ('credit', 'wallet', 'grandfathered'));
ALTER TABLE offers ADD COLUMN listing_charge_cents INTEGER;
UPDATE offers SET listing_paid_at = created_at, listing_paid_with = 'grandfathered' WHERE status <> 'draft';

-- sellers who have not listed anything yet get their free first listing now; new sellers get it when they sign up as a seller
INSERT INTO listing_credits (id, user_id, delta, reason, created_at)
  SELECT 'lc_' || lower(hex(randomblob(8))), s.user_id, 1, 'First listing free', CAST(unixepoch('subsec') * 1000 AS INTEGER)
  FROM sellers s WHERE NOT EXISTS (SELECT 1 FROM offers o JOIN products p ON p.id = o.product_id WHERE p.seller_id = s.id AND o.status <> 'draft')
  GROUP BY s.user_id;

-- top-ups paid by card, bank transfer or mobile money through Bachs. Bank transfers an admin confirms keep provider NULL.
ALTER TABLE topups ADD COLUMN provider TEXT;
ALTER TABLE topups ADD COLUMN provider_ref TEXT;
ALTER TABLE topups ADD COLUMN checkout_url TEXT;
CREATE INDEX topups_provider_ref ON topups(provider_ref);

-- payouts go out in batches: an admin gathers the waiting withdrawals of one currency, sends them, then marks the batch paid
CREATE TABLE payout_batches (
  id           TEXT PRIMARY KEY,
  currency     TEXT NOT NULL,
  status       TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'paid')),
  note         TEXT,
  created_by   TEXT NOT NULL REFERENCES users(id),
  created_at   INTEGER NOT NULL,
  paid_by      TEXT REFERENCES users(id),
  paid_at      INTEGER
) STRICT;
CREATE INDEX payout_batches_status ON payout_batches(status, created_at);
ALTER TABLE payouts ADD COLUMN batch_id TEXT REFERENCES payout_batches(id);
CREATE INDEX payouts_batch ON payouts(batch_id);
