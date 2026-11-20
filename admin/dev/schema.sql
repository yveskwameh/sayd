-- Copy of the live D1 schema (backend/migrations 0001 to 0010), for local work only.
CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL DEFAULT '', method TEXT NOT NULL,
  plan TEXT NOT NULL DEFAULT 'free', billing TEXT, renews_at INTEGER, subscription_id TEXT, created_at INTEGER NOT NULL,
  welcomed_at INTEGER, renewal_reminded_for INTEGER, ends_at INTEGER, founder_seat INTEGER, price_cents INTEGER, is_test INTEGER NOT NULL DEFAULT 0, founder_order_id TEXT);
CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL, last_used_at INTEGER NOT NULL, expires_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
CREATE TABLE IF NOT EXISTS usage (user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, week TEXT NOT NULL,
  words INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user_id, week));
-- backend/migrations/0006_admin_stats.sql
ALTER TABLE sessions ADD COLUMN app_version TEXT;
ALTER TABLE sessions ADD COLUMN device TEXT;
CREATE TABLE IF NOT EXISTS provider_limits (provider TEXT NOT NULL, model TEXT NOT NULL, limit_requests INTEGER, remaining_requests INTEGER,
  requests_reset_at INTEGER, limit_tokens INTEGER, remaining_tokens INTEGER, updated_at INTEGER NOT NULL, PRIMARY KEY (provider, model));
CREATE TABLE IF NOT EXISTS ai_daily (day TEXT NOT NULL, provider TEXT NOT NULL, model TEXT NOT NULL, kind TEXT NOT NULL, requests INTEGER NOT NULL DEFAULT 0,
  errors INTEGER NOT NULL DEFAULT 0, audio_seconds INTEGER NOT NULL DEFAULT 0, ms_total INTEGER NOT NULL DEFAULT 0,
  billed_seconds INTEGER NOT NULL DEFAULT 0, input_tokens INTEGER NOT NULL DEFAULT 0, output_tokens INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (day, provider, model, kind));
CREATE TABLE IF NOT EXISTS daily_stats (day TEXT PRIMARY KEY, users INTEGER NOT NULL, free INTEGER NOT NULL, pro_monthly INTEGER NOT NULL, pro_yearly INTEGER NOT NULL,
  founders INTEGER NOT NULL, mrr_cents INTEGER NOT NULL, active_7d INTEGER NOT NULL, created_at INTEGER NOT NULL);
-- backend/migrations/0007_admin_team.sql
CREATE TABLE IF NOT EXISTS admin_members (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,            -- lowercased
  name TEXT NOT NULL DEFAULT '',
  access TEXT NOT NULL DEFAULT '[]',     -- JSON list of sections, such as ["overview","users"]
  password_hash TEXT NOT NULL,           -- base64 PBKDF2-SHA256
  password_salt TEXT NOT NULL,
  must_change_password INTEGER NOT NULL DEFAULT 1,
  temp_expires_at INTEGER,               -- the temporary password stops working after this (unix seconds)
  status TEXT NOT NULL DEFAULT 'invited',-- 'invited', 'active' or 'removed'
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until INTEGER,
  invited_by TEXT NOT NULL,
  invited_at INTEGER NOT NULL,
  last_sign_in_at INTEGER,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS admin_sessions (
  token_hash TEXT PRIMARY KEY,           -- SHA-256 of the cookie's token
  member_id TEXT NOT NULL REFERENCES admin_members(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  last_used_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS admin_sessions_member ON admin_sessions(member_id);

-- Every change made in the dashboard: who, what, to whom, when.
CREATE TABLE IF NOT EXISTS admin_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor TEXT NOT NULL,                   -- email of the admin who did it
  action TEXT NOT NULL,                  -- such as "member.invited"
  target TEXT,                           -- such as the invited email
  detail TEXT,                           -- short JSON, never a password
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS admin_audit_time ON admin_audit(created_at);

-- Prices in one place (Yves, 6 Nov 2026). The admin dashboard changes a price here and on Polar together;
-- the website, the Mac app and the emails read it from /v1/prices or this table.

CREATE TABLE IF NOT EXISTS prices (
  key TEXT PRIMARY KEY,          -- pro_monthly, pro_yearly, founder
  cents INTEGER NOT NULL,        -- US cents, what Polar charges before tax
  updated_at INTEGER NOT NULL,
  updated_by TEXT                -- the admin's email
);
INSERT OR IGNORE INTO prices (key, cents, updated_at) VALUES ('pro_monthly', 600, 0), ('pro_yearly', 5400, 0), ('founder', 7900, 0);

-- Every price change, for the dashboard's history.
CREATE TABLE IF NOT EXISTS price_changes (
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
CREATE TABLE IF NOT EXISTS price_moves (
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
CREATE INDEX IF NOT EXISTS price_moves_due ON price_moves (done_at, due_at);

-- What each Pro member actually pays, from Polar's subscription events (old prices stay until they're moved).

-- The same counts per person per day, for the cost of each user. Deleted with the account; kept 400 days.
CREATE TABLE IF NOT EXISTS ai_user_daily (
  day TEXT NOT NULL,             -- "2026-11-06" (UTC)
  user_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  kind TEXT NOT NULL,            -- "transcribe" or "chat"
  requests INTEGER NOT NULL DEFAULT 0,
  audio_seconds INTEGER NOT NULL DEFAULT 0,
  billed_seconds INTEGER NOT NULL DEFAULT 0,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, user_id, provider, model, kind)
);
CREATE INDEX IF NOT EXISTS ai_user_daily_user ON ai_user_daily (user_id, day);

-- Services Sayd pays for, entered in the Finance tab (amount in US cents, per month or per year).
CREATE TABLE IF NOT EXISTS service_costs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  cents INTEGER NOT NULL,
  per TEXT NOT NULL DEFAULT 'month',   -- "month" or "year"
  note TEXT,
  created_at INTEGER NOT NULL
);
INSERT OR IGNORE INTO service_costs (name, cents, per, note, created_at) VALUES
  ('Apple Developer Program', 9900, 'year', 'Individual membership', 0),
  ('Cloudflare Workers (Free plan)', 0, 'month', 'Backend, website, database, admin', 0),
  ('Resend (Free plan)', 0, 'month', '3,000 emails a month', 0);

-- Small settings the dashboard can change, such as the website's rebuild link and which AI plans Sayd is on.
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  updated_by TEXT
);
INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES ('groq_plan', 'free', 0);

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

-- Anonymous app usage data from the Mac app (Yves, 6 Nov 2026: on by default, a switch in Settings, AI and privacy,
-- no account id). The app keeps counts on the Mac and sends them about once a day; the server only adds them to
-- these daily totals. No user, device or IP is stored, and no single event is kept. Totals are kept 400 days.
CREATE TABLE app_events_daily (
  day TEXT NOT NULL,                   -- "2026-11-06" (UTC, the day the counts happened)
  name TEXT NOT NULL,                  -- such as "dictation", "setup", "feature"
  detail TEXT NOT NULL DEFAULT '',     -- such as "cloud", "accessibility", "summary_week"
  app_version TEXT NOT NULL DEFAULT '',-- "1.0 (1)"
  count INTEGER NOT NULL DEFAULT 0,    -- how many times
  total INTEGER NOT NULL DEFAULT 0,    -- a sum that goes with it, such as words dictated
  PRIMARY KEY (day, name, detail, app_version)
);
CREATE INDEX app_events_name ON app_events_daily (name, day);
CREATE TABLE IF NOT EXISTS deleted_users (
  id          TEXT PRIMARY KEY,         
  email       TEXT NOT NULL,
  name        TEXT NOT NULL DEFAULT '',
  method      TEXT,
  plan        TEXT,                     
  billing     TEXT,
  is_test     INTEGER NOT NULL DEFAULT 0,
  created_at  INTEGER,                  
  last_seen   INTEGER,
  words_total INTEGER NOT NULL DEFAULT 0, -- cloud words over all weeks kept
  deleted_at  INTEGER NOT NULL,
  erase_at    INTEGER NOT NULL,         
  by          TEXT NOT NULL,            
  reason      TEXT,                     
  note        TEXT,                     
  user_json   TEXT NOT NULL,
  usage_json  TEXT
);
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
-- Gift passes (Yves, 9 Nov 2026): someone buys a Pro pass for another person, on the website without an account.
-- The buyer picks how it reaches them: Sayd emails them right after paying or on a date, or the buyer gets the card
-- and code to hand over. The receiver opens it in Sayd (the email's button, or the code in Plan and account), and the
-- pass starts then. Gifts use the same two pass products on Polar; the gift id rides in the checkout's metadata.
CREATE TABLE IF NOT EXISTS gifts (
  id          TEXT PRIMARY KEY,           -- random, in the checkout metadata and the thank-you page address
  code        TEXT NOT NULL UNIQUE,       -- what the receiver enters or opens, like GIFT-7KQ4-M2XP
  months      INTEGER NOT NULL,           -- 3 or 12
  delivery    TEXT NOT NULL,              -- 'email' (Sayd emails them) or 'me' (the buyer hands it over)
  to_name     TEXT NOT NULL DEFAULT '',
  to_email    TEXT,                       -- cleared 30 days after the gift is opened or refunded
  from_name   TEXT NOT NULL DEFAULT '',
  message     TEXT,                       -- cleared 30 days after the gift is opened or refunded
  send_at     INTEGER,                    -- when Sayd emails them (delivery 'email'); the time they paid if "right after"
  status      TEXT NOT NULL DEFAULT 'pending', -- pending (checkout made) → paid → sent → opened; or refunded
  order_id    TEXT UNIQUE,                -- Polar order id, once paid
  cents       INTEGER,                    -- paid after discounts, before tax
  buyer_email TEXT,                       -- from Polar's order, for the buyer's copy and "they opened it"
  created_at  INTEGER NOT NULL,
  paid_at     INTEGER,
  sent_at     INTEGER,
  send_tries  INTEGER NOT NULL DEFAULT 0, -- failed sends to them; after 6 it counts as sent (the buyer has the code too)
  opened_at   INTEGER,
  opened_by   TEXT,                       -- the Sayd account that opened it
  refunded_at INTEGER
);
CREATE INDEX IF NOT EXISTS gifts_due ON gifts (status, send_at);
CREATE INDEX IF NOT EXISTS gifts_created ON gifts (created_at);
-- Backend migrations 0023 and 0024 (20 Nov 2026): sign-up platform, where people use Sayd, feedback, team notes.
ALTER TABLE users ADD COLUMN signup_platform TEXT;
ALTER TABLE users ADD COLUMN signup_device TEXT;
ALTER TABLE users ADD COLUMN signup_version TEXT;
CREATE TABLE IF NOT EXISTS user_platforms (user_id TEXT NOT NULL, platform TEXT NOT NULL, app_version TEXT, device TEXT, first_seen INTEGER NOT NULL, last_seen INTEGER NOT NULL, PRIMARY KEY (user_id, platform));
CREATE TABLE IF NOT EXISTS feedback (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, created_at INTEGER NOT NULL, source TEXT NOT NULL, answer TEXT, reasons TEXT NOT NULL DEFAULT '', message TEXT NOT NULL DEFAULT '', platform TEXT, app_version TEXT, device TEXT, style TEXT, app_name TEXT, last_error TEXT, reviewed INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'open', done_at INTEGER, done_by TEXT);
CREATE TABLE IF NOT EXISTS user_notes (user_id TEXT PRIMARY KEY, body TEXT NOT NULL DEFAULT '', updated_at INTEGER NOT NULL, updated_by TEXT NOT NULL);
