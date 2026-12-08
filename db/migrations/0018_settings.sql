-- Gorilla Squad · 0018 · app settings. Ran on the live database on 2026-11-23 but was missing from the repo; restored from the live schema.
CREATE TABLE app_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_by TEXT, updated_at INTEGER NOT NULL) STRICT;
