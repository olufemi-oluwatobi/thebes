-- Gorilla Squad · 0017 · Bachs checkout on top-ups. This ran on the live database on 2026-11-22 but was missing from the repo;
-- restored here from the live schema so every database (live, local, new) ends up the same.
ALTER TABLE topups ADD COLUMN provider TEXT;
ALTER TABLE topups ADD COLUMN provider_ref TEXT;
ALTER TABLE topups ADD COLUMN checkout_url TEXT;
ALTER TABLE topups ADD COLUMN paid_cents INTEGER;
ALTER TABLE topups ADD COLUMN note TEXT;
CREATE INDEX topups_provider_ref ON topups(provider_ref);
-- a top-up is credited to a wallet once, ever
CREATE UNIQUE INDEX wallet_topup_once ON wallet_entries(ref_id) WHERE kind = 'topup';
-- every webhook as received, for audit and replays
CREATE TABLE provider_events (id TEXT PRIMARY KEY, provider TEXT NOT NULL, type TEXT NOT NULL, payload TEXT NOT NULL, result TEXT, received_at INTEGER NOT NULL) STRICT;
