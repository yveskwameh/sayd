-- Notes the team keeps about one person (the admin user page's Notes tab, 20 Nov 2026). Written only from the
-- admin dashboard; never shown to the person or sent anywhere.
CREATE TABLE IF NOT EXISTS user_notes (
  user_id    TEXT PRIMARY KEY,
  body       TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL,
  updated_by TEXT NOT NULL
);
