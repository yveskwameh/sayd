-- Prices in one place (Yves, 6 Nov 2026). The admin dashboard changes a price here and on Polar together;
-- the website, the Mac app and the emails read it from /v1/prices or this table.

CREATE TABLE prices (
  key TEXT PRIMARY KEY,          -- pro_monthly, pro_yearly, founder
  cents INTEGER NOT NULL,        -- US cents, what Polar charges before tax
  updated_at INTEGER NOT NULL,
  updated_by TEXT                -- the admin's email
);
INSERT INTO prices (key, cents, updated_at) VALUES ('pro_monthly', 600, 0), ('pro_yearly', 5400, 0), ('founder', 7900, 0);

-- Every price change, for the dashboard's history.
CREATE TABLE price_changes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  key TEXT NOT NULL,
  from_cents INTEGER NOT NULL,
  to_cents INTEGER NOT NULL,
  by TEXT,
  created_at INTEGER NOT NULL,
  subscribers INTEGER NOT NULL DEFAULT 0,   -- people already paying who were told and will be moved
  moves_at INTEGER                          -- when they move (30 days later for a rise, straight away for a drop)
);

-- People already paying who move to a new Pro price. Terms promise 30 days' notice before a rise applies,
-- so they get an email now and the daily job moves them once due_at passes (from their next renewal).
CREATE TABLE price_moves (
  subscription_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  key TEXT NOT NULL,
  from_cents INTEGER,
  to_cents INTEGER NOT NULL,
  change_id INTEGER NOT NULL,
  notified_at INTEGER,
  due_at INTEGER NOT NULL,
  done_at INTEGER,
  tries INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX price_moves_due ON price_moves (done_at, due_at);

-- What each Pro member actually pays, from Polar's subscription events (old prices stay until they're moved).
ALTER TABLE users ADD COLUMN price_cents INTEGER;
