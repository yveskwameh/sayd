-- The admin dashboard's second sign-in step (security plan item 25, 11 Nov 2026): passkeys and backup codes.
-- Used only by the sayd-admin Worker, which shares this database.

-- Passkeys, by the person's email (owners and team members). id and public_key are base64url.
CREATE TABLE admin_passkeys (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  public_key TEXT NOT NULL,
  counter INTEGER NOT NULL DEFAULT 0,
  transports TEXT,
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  last_used_at INTEGER
);
CREATE INDEX admin_passkeys_email ON admin_passkeys(email);

-- Backup codes: only their hashes, each usable once.
CREATE TABLE admin_backup_codes (
  email TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  used_at INTEGER,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (email, code_hash)
);

-- Dashboard sign-ins confirmed with a passkey or backup code, by a hash of the dashboard cookie.
CREATE TABLE admin_verified (
  session_hash TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  via TEXT NOT NULL,
  at INTEGER NOT NULL
);

-- The one-time challenge a browser was given for adding or using a passkey.
CREATE TABLE admin_challenges (
  session_hash TEXT NOT NULL,
  kind TEXT NOT NULL,
  challenge TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  PRIMARY KEY (session_hash, kind)
);
