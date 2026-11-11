-- Limits kept by the server (Yves, 11 Nov 2026), so a reinstalled or changed app can't get around them.

-- The weekly taste of Pro on Free: words written with a Pro style (Polish, Structure, Pidgin laid out like
-- Structure) through the cloud. Counted beside the week's cloud words. Before this it was counted only in the app.
ALTER TABLE usage ADD COLUMN taste_words INTEGER NOT NULL DEFAULT 0;

-- Requests per account, per minute and per day, for /v1/transcribe and /v1/chat. One account can't use up the
-- AI allowance that every Sayd user shares. bucket is like "chat:m:29905432" (a minute) or "chat:d:2026-11-11".
CREATE TABLE rate_counts (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  bucket TEXT NOT NULL,
  n INTEGER NOT NULL DEFAULT 0,
  at INTEGER NOT NULL,
  PRIMARY KEY (user_id, bucket)
);
