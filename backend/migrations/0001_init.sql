-- Sayd's database (Cloudflare D1). It never holds audio or dictated text:
-- only accounts, sign-in codes, sessions, plans and word counts.

CREATE TABLE users (
  id TEXT PRIMARY KEY,                 -- random id
  email TEXT NOT NULL UNIQUE,          -- lowercased
  name TEXT NOT NULL DEFAULT '',
  method TEXT NOT NULL,                -- 'google' or 'email', how they first signed in
  plan TEXT NOT NULL DEFAULT 'free',   -- 'free', 'pro' or 'founder'
  billing TEXT,                        -- 'monthly' or 'yearly' for pro
  renews_at INTEGER,                   -- unix seconds, from Paddle
  paddle_customer_id TEXT,
  paddle_subscription_id TEXT,
  created_at INTEGER NOT NULL
);

-- Sign-in sessions. Only a hash of the token is stored, so a database leak can't sign anyone in.
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  last_used_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX sessions_user ON sessions(user_id);

-- One pending 6-digit email code per address. Only a hash of the code is stored.
CREATE TABLE email_codes (
  email TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  sent_at INTEGER NOT NULL
);

-- Cloud words per user per week (ISO week in UTC, like "2026-W45").
CREATE TABLE usage (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  week TEXT NOT NULL,
  words INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, week)
);

-- Which dictations were already counted this week, so Whisper plus polishing
-- for the same dictation only counts once. Old weeks are deleted.
CREATE TABLE counted (
  user_id TEXT NOT NULL,
  dictation_id TEXT NOT NULL,
  week TEXT NOT NULL,
  PRIMARY KEY (user_id, dictation_id)
);
CREATE INDEX counted_week ON counted(week);
