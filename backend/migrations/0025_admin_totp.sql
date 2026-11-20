-- The admin dashboard's second sign-in step can also be an authenticator app (Yves, 21 Nov 2026), next to passkeys.
-- Any app that reads a TOTP QR code works (Google Authenticator, Microsoft Authenticator, 1Password, Authy and others).
-- Used only by the sayd-admin Worker, which shares this database.

-- One authenticator app per person, by email. secret is base32. last_step stops the same code being used twice.
CREATE TABLE admin_totp (
  email TEXT PRIMARY KEY,
  secret TEXT NOT NULL,
  last_step INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  last_used_at INTEGER
);
