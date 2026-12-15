-- Gorilla Squad · 0023 · the free library: books (and later courses) given away free, read on the site, downloaded with
-- sponsor and "pay what you want" pages stamped in. An author opts a product in, accepts the licence, and an admin
-- approves it before it is public. Products outside the library are unchanged.
ALTER TABLE products ADD COLUMN library_status TEXT CHECK (library_status IS NULL OR library_status IN ('pending', 'approved', 'rejected'));
ALTER TABLE products ADD COLUMN library_note TEXT;              -- why it was rejected, for the author
ALTER TABLE products ADD COLUMN licence_version TEXT;           -- the licence the author accepted
ALTER TABLE products ADD COLUMN licence_at INTEGER;             -- when
ALTER TABLE products ADD COLUMN pwyw INTEGER NOT NULL DEFAULT 0 CHECK (pwyw IN (0, 1));   -- readers can pay what they want
ALTER TABLE products ADD COLUMN suggest_cents INTEGER CHECK (suggest_cents IS NULL OR suggest_cents >= 0);
CREATE INDEX products_library ON products(library_status, updated_at);

-- a payment can be a purchase (it opens the product) or a donation (it does not)
ALTER TABLE orders ADD COLUMN kind TEXT NOT NULL DEFAULT 'purchase' CHECK (kind IN ('purchase', 'donation'));

-- the reader: one row per reader (signed in, or an anonymous id kept in their browser) and book, with how far they got
CREATE TABLE book_reads (
  product_id  TEXT NOT NULL REFERENCES products(id),
  reader      TEXT NOT NULL,
  progress    REAL NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 1),
  chapter     INTEGER NOT NULL DEFAULT 0,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL,
  PRIMARY KEY (product_id, reader)
) STRICT;

-- clicks on the pages stamped into downloads and shown in the reader (sponsor, donate, review, list your book)
CREATE TABLE book_clicks (
  id          TEXT PRIMARY KEY,
  product_id  TEXT NOT NULL REFERENCES products(id),
  grant_id    TEXT REFERENCES access_grants(id),
  slot        TEXT NOT NULL,
  place       TEXT NOT NULL CHECK (place IN ('file', 'reader', 'page')),
  created_at  INTEGER NOT NULL
) STRICT;
CREATE INDEX book_clicks_product ON book_clicks(product_id, slot);
