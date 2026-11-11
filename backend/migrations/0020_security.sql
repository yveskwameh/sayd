-- Security fixes (security plan, 11 Nov 2026).

-- One dictation id counts once across Whisper and polishing, but the same route again counts in full.
-- routes: which of "transcribe" and "chat" were counted for this id; words: the most counted for it so far.
ALTER TABLE counted ADD COLUMN routes TEXT NOT NULL DEFAULT '';
ALTER TABLE counted ADD COLUMN words INTEGER NOT NULL DEFAULT 0;

-- Payment messages already handled, by Polar's webhook-id, so a captured message can't be sent again.
CREATE TABLE webhook_seen (
  id TEXT PRIMARY KEY,
  at INTEGER NOT NULL
);

-- Counts for limits that aren't per account: sign-in codes per email address, failed code tries, and the like.
-- key is like "code:<hash of the email>"; bucket like "d:2026-11-11".
CREATE TABLE limit_counts (
  key TEXT NOT NULL,
  bucket TEXT NOT NULL,
  n INTEGER NOT NULL DEFAULT 0,
  at INTEGER NOT NULL,
  PRIMARY KEY (key, bucket)
);
