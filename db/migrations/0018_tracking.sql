-- Gorilla Squad · 0018 · tracking: what the system records itself, so payouts rest on records, not on claims.
--
-- Two ways a deal is paid:
--   fixed       a story, a post, a review. No outside record exists, so the proof is logged the moment it is sent,
--               and 24 hours later it is paid its fixed fee unless the seller or an admin flagged it.
--               The fee can step up with the creator's audience (offer terms.tiers).
--   performance clicks and sales. The system records them: clicks on the creator's link, sales reported by the
--               seller's store (a Gumroad ping) or by the seller (an Amazon report). They are paid per unit, on a
--               timer, out of the money held for the job.

-- one link per deal. /s/<code> counts the click and sends the visitor on to destination (the product's link by default,
-- or one the seller sets for this creator, such as an Amazon Attribution link)
CREATE TABLE track_links (
  id              TEXT PRIMARY KEY,
  code            TEXT NOT NULL UNIQUE,
  relationship_id TEXT NOT NULL UNIQUE REFERENCES relationships(id),
  offer_id        TEXT NOT NULL REFERENCES offers(id),
  marketer_id     TEXT NOT NULL REFERENCES marketers(id),
  destination     TEXT,
  is_blocked      INTEGER NOT NULL DEFAULT 0 CHECK (is_blocked IN (0, 1)),
  is_deleted      INTEGER NOT NULL DEFAULT 0 CHECK (is_deleted IN (0, 1)),
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL
) STRICT;

-- every visit to a link. A visit counts once per person per link per day (is_unique); link previews and robots never count (is_bot).
-- Nothing personal is kept: ip_hash is a one-way hash of the address and browser, salted with the day.
CREATE TABLE track_clicks (
  id                  TEXT PRIMARY KEY,
  link_id             TEXT NOT NULL REFERENCES track_links(id),
  ip_hash             TEXT NOT NULL,
  country             TEXT,
  referer_host        TEXT,
  is_unique           INTEGER NOT NULL DEFAULT 0 CHECK (is_unique IN (0, 1)),
  is_bot              INTEGER NOT NULL DEFAULT 0 CHECK (is_bot IN (0, 1)),
  settled_delivery_id TEXT REFERENCES deliveries(id),
  created_at          INTEGER NOT NULL
) STRICT;
CREATE INDEX track_clicks_link ON track_clicks(link_id, created_at);
CREATE INDEX track_clicks_seen ON track_clicks(link_id, ip_hash);

-- a store connected by a seller. A Gumroad seller pastes /api/track/gumroad/<secret> into their Ping setting.
CREATE TABLE track_sources (
  id             TEXT PRIMARY KEY,
  seller_user_id TEXT NOT NULL REFERENCES users(id),
  kind           TEXT NOT NULL CHECK (kind IN ('gumroad', 'amazon')),
  secret         TEXT NOT NULL UNIQUE,
  last_event_at  INTEGER,
  is_deleted     INTEGER NOT NULL DEFAULT 0 CHECK (is_deleted IN (0, 1)),
  created_at     INTEGER NOT NULL,
  updated_at     INTEGER NOT NULL
) STRICT;
CREATE UNIQUE INDEX track_sources_one ON track_sources(seller_user_id, kind) WHERE is_deleted = 0;

-- a sale. 'gumroad': seen by the system (the store told us, with the creator's code). 'amazon': reported by the seller
-- from their Amazon Attribution report (orders per creator link). link_id is null for a sale no creator brought.
CREATE TABLE track_sales (
  id                  TEXT PRIMARY KEY,
  source              TEXT NOT NULL CHECK (source IN ('gumroad', 'amazon')),
  source_id           TEXT REFERENCES track_sources(id),
  external_id         TEXT NOT NULL,
  link_id             TEXT REFERENCES track_links(id),
  product_name        TEXT,
  orders              INTEGER NOT NULL DEFAULT 1 CHECK (orders > 0),
  amount_cents        INTEGER NOT NULL DEFAULT 0 CHECK (amount_cents >= 0),
  currency            TEXT NOT NULL DEFAULT 'USD',
  buyer_hash          TEXT,
  is_refunded         INTEGER NOT NULL DEFAULT 0 CHECK (is_refunded IN (0, 1)),
  is_flagged          INTEGER NOT NULL DEFAULT 0 CHECK (is_flagged IN (0, 1)),
  flag_reason         TEXT,
  reported_by         TEXT REFERENCES users(id),
  settled_delivery_id TEXT REFERENCES deliveries(id),
  created_at          INTEGER NOT NULL,
  updated_at          INTEGER NOT NULL,
  UNIQUE (source, external_id)
) STRICT;
CREATE INDEX track_sales_link ON track_sales(link_id, created_at);

-- fixed-price proof: logged when sent, paid automatically when check_due_at passes, unless flagged first
ALTER TABLE deliveries ADD COLUMN check_due_at INTEGER;
ALTER TABLE deliveries ADD COLUMN auto_amount_cents INTEGER;
-- 1: written by the system when it pays tracked clicks or sales
ALTER TABLE deliveries ADD COLUMN is_tracked INTEGER NOT NULL DEFAULT 0 CHECK (is_tracked IN (0, 1));
CREATE INDEX deliveries_due ON deliveries(check_due_at) WHERE status = 'submitted' AND check_due_at IS NOT NULL;

-- the system's own delivery type, for paying what it tracked. Creators cannot report it.
INSERT INTO delivery_types (id, slug, name, description, criteria, meta, is_approved, created_at, updated_at) VALUES
 ('dt-tracked', 'tracked', 'Tracked by Gorilla Squad', 'Clicks or sales the system recorded itself.', '{"needs_social":false,"proof":"any","system":true}', '{}', 1, 0, 0);

-- a post: a fixed fee for a post that stays up (a book recommendation, a feature). Stories and reviews can step their fee up with
-- the creator's audience: tiers is a list of [followers, fee_cents], e.g. [[10000, 300000], [50000, 800000]]
INSERT INTO offer_types (id, slug, name, description, criteria, meta, is_approved, created_at, updated_at) VALUES
 ('ot-post', 'post', 'Recommend it', 'Recommend the product in a post that stays up. Paid a fixed fee per post.',
  '{"terms":{"fee_cents":{"type":"number","min":100,"max":100000000,"label":"Per post"},"tiers":{"type":"tiers","optional":true,"label":"Fee by audience"}}}',
  '{"unit":"post","delivery":"social_post","pay":"fixed"}', 1, 0, 0);
UPDATE offer_types SET criteria = '{"terms":{"fee_cents":{"type":"number","min":100,"max":100000000,"label":"Per story"},"tiers":{"type":"tiers","optional":true,"label":"Fee by audience"}}}', meta = '{"unit":"story","delivery":"social_post","pay":"fixed"}' WHERE slug = 'story';
UPDATE offer_types SET criteria = '{"terms":{"fee_cents":{"type":"number","min":100,"max":100000000,"label":"Per video"},"tiers":{"type":"tiers","optional":true,"label":"Fee by audience"}}}', meta = '{"unit":"video","delivery":"video","pay":"fixed"}' WHERE slug = 'review';
UPDATE offer_types SET meta = '{"unit":"click","delivery":null,"pay":"performance"}' WHERE slug = 'traffic';
UPDATE offer_types SET meta = '{"unit":"sale","delivery":null,"pay":"performance"}' WHERE slug = 'sales';
