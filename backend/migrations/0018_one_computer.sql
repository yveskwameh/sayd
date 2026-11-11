-- One computer per account (Yves, 11 Nov 2026). Signing in on a computer ends the account's other sign-ins.
-- The older sign-in is kept, marked with the time it was replaced, until that computer next asks the server,
-- so the app can say why it was signed out. Then it is deleted. Admin accounts are never replaced.
ALTER TABLE sessions ADD COLUMN replaced_at INTEGER;
