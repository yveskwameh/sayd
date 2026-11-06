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
