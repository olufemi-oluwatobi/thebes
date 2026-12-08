-- Gorilla Squad · 0022 · product reviews: only a buyer can review, once per purchase (they can change it later)
CREATE TABLE product_reviews (
  id          TEXT PRIMARY KEY,
  product_id  TEXT NOT NULL REFERENCES products(id),
  grant_id    TEXT NOT NULL UNIQUE REFERENCES access_grants(id),
  user_id     TEXT REFERENCES users(id),
  name        TEXT NOT NULL,
  stars       INTEGER NOT NULL CHECK (stars BETWEEN 1 AND 5),
  body        TEXT,
  is_hidden   INTEGER NOT NULL DEFAULT 0 CHECK (is_hidden IN (0, 1)),
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
) STRICT;
CREATE INDEX product_reviews_product ON product_reviews(product_id, is_hidden, created_at);
