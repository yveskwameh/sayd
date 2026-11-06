-- Copy of the live D1 schema (backend/migrations 0001 to 0005), for local work only.
CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL DEFAULT '', method TEXT NOT NULL,
  plan TEXT NOT NULL DEFAULT 'free', billing TEXT, renews_at INTEGER, subscription_id TEXT, created_at INTEGER NOT NULL,
  welcomed_at INTEGER, renewal_reminded_for INTEGER, ends_at INTEGER, founder_seat INTEGER);
CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL, last_used_at INTEGER NOT NULL, expires_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
CREATE TABLE IF NOT EXISTS usage (user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, week TEXT NOT NULL,
  words INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user_id, week));
