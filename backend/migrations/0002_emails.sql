-- Emails Sayd sends on its own (5 Nov 2026).
-- welcomed_at: when the welcome email went out, so it's only ever sent once.
-- renewal_reminded_for: the renews_at a yearly reminder was sent for, so each renewal gets one reminder.
ALTER TABLE users ADD COLUMN welcomed_at INTEGER;
ALTER TABLE users ADD COLUMN renewal_reminded_for INTEGER;
-- Everyone who signed up before this counts as welcomed already.
UPDATE users SET welcomed_at = created_at;
