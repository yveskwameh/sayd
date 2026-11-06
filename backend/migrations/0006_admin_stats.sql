-- What the admin dashboard needs (6 Nov 2026). Counts and technical facts only, never audio or text.

-- Which Sayd version and which Mac each sign-in uses, from the app's X-Sayd-Version and X-Sayd-Device headers.
ALTER TABLE sessions ADD COLUMN app_version TEXT;   -- such as "1.0 (1)"
ALTER TABLE sessions ADD COLUMN device TEXT;        -- such as "Mac14,2, macOS 26.1"

-- The latest rate limits each AI provider reported in its reply headers (Groq today).
CREATE TABLE provider_limits (
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  limit_requests INTEGER,        -- requests per day
  remaining_requests INTEGER,
  requests_reset_at INTEGER,     -- unix seconds
  limit_tokens INTEGER,          -- tokens per minute
  remaining_tokens INTEGER,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (provider, model)
);

-- AI calls per UTC day: how many, how many failed, and seconds of audio sent to speech to text.
CREATE TABLE ai_daily (
  day TEXT NOT NULL,             -- "2026-11-06" (UTC)
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  kind TEXT NOT NULL,            -- "transcribe" or "chat"
  requests INTEGER NOT NULL DEFAULT 0,
  errors INTEGER NOT NULL DEFAULT 0,
  audio_seconds INTEGER NOT NULL DEFAULT 0,
  ms_total INTEGER NOT NULL DEFAULT 0,  -- for average speed
  PRIMARY KEY (day, provider, model, kind)
);

-- One snapshot a day from the daily cron, so the dashboard can show MRR and users over time.
CREATE TABLE daily_stats (
  day TEXT PRIMARY KEY,          -- "2026-11-06" (UTC)
  users INTEGER NOT NULL,
  free INTEGER NOT NULL,
  pro_monthly INTEGER NOT NULL,
  pro_yearly INTEGER NOT NULL,
  founders INTEGER NOT NULL,
  mrr_cents INTEGER NOT NULL,
  active_7d INTEGER NOT NULL,    -- people with a sign-in used in the last 7 days
  created_at INTEGER NOT NULL
);
