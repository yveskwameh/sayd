-- Feedback from the apps, where each person uses Sayd, and the latest Play order (20 Nov 2026, build 22 and the
-- admin user page, option A). Still no audio or dictated text: a feedback message is only what the person typed
-- into the feedback sheet.

-- How someone signed up: the platform and device of the first sign-in after the account was made.
-- Accounts made before this change stay NULL ("Not recorded" in the dashboard).
ALTER TABLE users ADD COLUMN signup_platform TEXT;   -- 'mac', 'windows', 'android' or 'ios'
ALTER TABLE users ADD COLUMN signup_device TEXT;     -- such as "Android samsung SM-G970F"
ALTER TABLE users ADD COLUMN signup_version TEXT;    -- such as "0.2.2 (22)"

-- One row per person per platform: first and last use, the Sayd version and device last seen there.
-- Written at most once an hour per sign-in (with the session's own hourly write), so it stays cheap.
CREATE TABLE IF NOT EXISTS user_platforms (
  user_id     TEXT NOT NULL,
  platform    TEXT NOT NULL,
  app_version TEXT,
  device      TEXT,
  first_seen  INTEGER NOT NULL,
  last_seen   INTEGER NOT NULL,
  PRIMARY KEY (user_id, platform)
);
CREATE INDEX IF NOT EXISTS user_platforms_seen ON user_platforms (platform, last_seen);

-- Feedback: the week question, thumbs on dictations and the feedback sheet, from every app.
CREATE TABLE IF NOT EXISTS feedback (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL,
  created_at  INTEGER NOT NULL,
  source      TEXT NOT NULL,              -- 'week', 'thumbs', 'sheet', 'failed', 'pro', 'settings'
  answer      TEXT,                       -- 'great', 'okay', 'bad' (week), 'up', 'down' (thumbs), NULL
  reasons     TEXT NOT NULL DEFAULT '',   -- ticked chips, comma-separated keys such as 'words,tab'
  message     TEXT NOT NULL DEFAULT '',   -- what they typed, 2,000 characters at most
  platform    TEXT,
  app_version TEXT,
  device      TEXT,                       -- only when the person left "Include app details" on
  style       TEXT,                       -- the dictation's style, for thumbs (never its text)
  app_name    TEXT,                       -- the app the dictation went into, for thumbs
  last_error  TEXT,                       -- the app's last error code, when details are included
  reviewed    INTEGER NOT NULL DEFAULT 0, -- 1 when Great opened Google's review card
  status      TEXT NOT NULL DEFAULT 'open', -- 'open' or 'done'
  done_at     INTEGER,
  done_by     TEXT
);
CREATE INDEX IF NOT EXISTS feedback_time ON feedback (created_at);
CREATE INDEX IF NOT EXISTS feedback_user ON feedback (user_id, created_at);
CREATE INDEX IF NOT EXISTS feedback_open ON feedback (status, created_at);

-- The latest Google Play order of each purchase, so the dashboard can list a person's orders.
ALTER TABLE play_purchases ADD COLUMN order_id TEXT;
