-- Free Pro codes (Yves, 9 Nov 2026): made in the admin dashboard, entered in Sayd's "Have a code?" box.
-- A code gives a Pro pass of 1, 3, 6 or 12 months, with no card. The owner picks the code, how long, how many
-- people can use it (NULL: no limit) and an optional last day. Each signed-in person can use a code once.
CREATE TABLE IF NOT EXISTS pro_codes (
  id            TEXT PRIMARY KEY,
  code          TEXT NOT NULL UNIQUE,     -- capitals and numbers, like SAYDTRIAL; never starts with GIFT
  months        INTEGER NOT NULL,         -- 1, 3, 6 or 12
  max_uses      INTEGER,                  -- how many people can use it; NULL: no limit
  used          INTEGER NOT NULL DEFAULT 0,
  ends_at       INTEGER,                  -- after this it can't be used; NULL: no last day
  note          TEXT,                     -- who it's for, for the owner
  made_by       TEXT,                     -- the dashboard account that made it
  created_at    INTEGER NOT NULL,
  turned_off_at INTEGER                   -- turned off by hand; people who used it keep their months
);
CREATE TABLE IF NOT EXISTS pro_code_uses (
  code_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  months  INTEGER NOT NULL,
  used_at INTEGER NOT NULL,
  PRIMARY KEY (code_id, user_id)
);
CREATE INDEX IF NOT EXISTS pro_code_uses_user ON pro_code_uses (user_id);
