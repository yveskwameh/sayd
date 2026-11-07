-- Deleted accounts (Yves, 7 Nov 2026): a deleted account is kept for 30 days so it can be restored, then erased.
-- The whole users row is kept as JSON (user_json), with the weekly word counts, so a restore brings back the sign-in,
-- name and word counts (on the free plan). Sign-in sessions, codes and AI cost rows are removed at deletion.
CREATE TABLE IF NOT EXISTS deleted_users (
  id          TEXT PRIMARY KEY,           -- the old users.id (kept, so the admin history still matches)
  email       TEXT NOT NULL,
  name        TEXT NOT NULL DEFAULT '',
  method      TEXT,
  plan        TEXT,                       -- plan at deletion
  billing     TEXT,
  is_test     INTEGER NOT NULL DEFAULT 0,
  created_at  INTEGER,                    -- when the account was made
  last_seen   INTEGER,
  words_total INTEGER NOT NULL DEFAULT 0, -- cloud words over all weeks kept
  deleted_at  INTEGER NOT NULL,
  erase_at    INTEGER NOT NULL,           -- deleted_at + 30 days
  by          TEXT NOT NULL,              -- 'self' (in the app) or the admin's email
  reason      TEXT,                       -- self: too_expensive, not_accurate, not_using, switching, privacy, other
  note        TEXT,                       -- self: their own words for "other"; admin: the reason typed in the dashboard
  user_json   TEXT NOT NULL,
  usage_json  TEXT
);
CREATE INDEX IF NOT EXISTS deleted_users_erase ON deleted_users (erase_at);
CREATE INDEX IF NOT EXISTS deleted_users_email ON deleted_users (email);

-- After 30 days only this stays: no email, no name, no note.
CREATE TABLE IF NOT EXISTS deleted_records (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  deleted_at  INTEGER NOT NULL,
  erased_at   INTEGER NOT NULL,
  plan        TEXT,
  method      TEXT,
  days_used   INTEGER,
  words_total INTEGER,
  reason      TEXT,
  by_self     INTEGER NOT NULL DEFAULT 1,
  is_test     INTEGER NOT NULL DEFAULT 0
);
