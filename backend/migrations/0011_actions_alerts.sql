-- Admin dashboard phase 2 (Yves, 6 Nov 2026): acting on accounts, and alerts by email and phone push.
-- Counts and settings only, never audio or text.

-- Owners can pause an account's cloud features (suspended people keep private dictation on their Mac).
ALTER TABLE users ADD COLUMN suspended_at INTEGER;
-- Pro given for free from the dashboard: comped = 1, until comp_until (NULL = for good). Never counted as income.
ALTER TABLE users ADD COLUMN comped INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN comp_until INTEGER;

-- Phones and computers that get alert notifications (web push to the installed dashboard).
CREATE TABLE push_subscriptions (
  endpoint TEXT PRIMARY KEY,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  member_email TEXT NOT NULL,          -- the admin who turned it on
  label TEXT,                          -- such as "iPhone" or "Mac, Chrome"
  created_at INTEGER NOT NULL,
  last_ok_at INTEGER,
  failures INTEGER NOT NULL DEFAULT 0
);

-- Every alert sent, for the Alerts screen and so the same alert isn't sent twice.
CREATE TABLE alerts_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,                  -- "capacity", "errors", "health", "webhook", "bounces", "refunds", "budget", "digest", "test"
  dedupe TEXT,                         -- same kind + dedupe = the same alert
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  emailed INTEGER NOT NULL DEFAULT 0,
  pushed INTEGER NOT NULL DEFAULT 0,   -- how many devices got it
  created_at INTEGER NOT NULL
);
CREATE INDEX alerts_log_kind ON alerts_log (kind, dedupe, created_at);
CREATE INDEX alerts_log_time ON alerts_log (created_at);

-- Cloud requests and failures per 15 minutes, for the "backend errors" alert. Kept 2 days.
CREATE TABLE request_buckets (
  bucket INTEGER PRIMARY KEY,          -- unix seconds / 900
  requests INTEGER NOT NULL DEFAULT 0,
  errors INTEGER NOT NULL DEFAULT 0
);

-- Plan changes from Polar, for the daily digest. No user id: counts only.
CREATE TABLE plan_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,                  -- "pro_started", "founder", "cancelled", "ended", "refund"
  cents INTEGER,                       -- refunds: the amount
  created_at INTEGER NOT NULL
);
CREATE INDEX plan_events_time ON plan_events (created_at);
