-- Copy of the live D1 schema (backend/migrations 0001 to 0005), for local work only.
CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL DEFAULT '', method TEXT NOT NULL,
  plan TEXT NOT NULL DEFAULT 'free', billing TEXT, renews_at INTEGER, subscription_id TEXT, created_at INTEGER NOT NULL,
  welcomed_at INTEGER, renewal_reminded_for INTEGER, ends_at INTEGER, founder_seat INTEGER);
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
  errors INTEGER NOT NULL DEFAULT 0, audio_seconds INTEGER NOT NULL DEFAULT 0, ms_total INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (day, provider, model, kind));
CREATE TABLE IF NOT EXISTS daily_stats (day TEXT PRIMARY KEY, users INTEGER NOT NULL, free INTEGER NOT NULL, pro_monthly INTEGER NOT NULL, pro_yearly INTEGER NOT NULL,
  founders INTEGER NOT NULL, mrr_cents INTEGER NOT NULL, active_7d INTEGER NOT NULL, created_at INTEGER NOT NULL);
