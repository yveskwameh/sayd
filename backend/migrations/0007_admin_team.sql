-- Admin dashboard team (6 Nov 2026). The owners (ADMIN_EMAILS) sign in with an email code; people they invite
-- sign in with a password: a temporary one from the invitation email, then their own. Each member sees only
-- the sections the owner gave them. Passwords are stored as PBKDF2-SHA256 hashes, never in plain text.
CREATE TABLE admin_members (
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

CREATE TABLE admin_sessions (
  token_hash TEXT PRIMARY KEY,           -- SHA-256 of the cookie's token
  member_id TEXT NOT NULL REFERENCES admin_members(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  last_used_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX admin_sessions_member ON admin_sessions(member_id);

-- Every change made in the dashboard: who, what, to whom, when.
CREATE TABLE admin_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor TEXT NOT NULL,                   -- email of the admin who did it
  action TEXT NOT NULL,                  -- such as "member.invited"
  target TEXT,                           -- such as the invited email
  detail TEXT,                           -- short JSON, never a password
  created_at INTEGER NOT NULL
);
CREATE INDEX admin_audit_time ON admin_audit(created_at);
