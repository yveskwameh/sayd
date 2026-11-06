-- Test accounts (Yves, 6 Nov 2026). An owner marks an account as a test account in the admin dashboard
-- (user page). Test accounts bring in no income in the dashboard's money figures, aren't counted as paying,
-- and a test founder doesn't take one of the 500 public founding places. Their AI use still counts as cost
-- (and toward the AI budget), shown on its own "Testing" line.
ALTER TABLE users ADD COLUMN is_test INTEGER NOT NULL DEFAULT 0;

-- Founding purchases: the Polar order, so a founder with a real payment can be told apart from one set by hand.
ALTER TABLE users ADD COLUMN founder_order_id TEXT;

-- Yves's own account is a test account to start with; he can switch it off in the dashboard.
UPDATE users SET is_test = 1 WHERE lower(email) = 'kvonsaata@gmail.com';
