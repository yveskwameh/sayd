-- Pro passes (Yves, 7 Nov 2026): Pro for 3 or 12 months, paid once, nothing renews.
-- A pass sets users.plan = 'pro', billing = 'pass' and ends_at = when the pass runs out.
-- Each paid pass order is kept, so a repeated webhook can't add the months twice and a refund can take them back.
CREATE TABLE IF NOT EXISTS pass_orders (
  order_id    TEXT PRIMARY KEY,           -- Polar order id
  user_id     TEXT NOT NULL,
  months      INTEGER NOT NULL,
  starts_at   INTEGER NOT NULL,           -- when these months start (now, or the end of a pass already running)
  ends_at     INTEGER NOT NULL,
  cents       INTEGER,                    -- paid after discounts, before tax
  created_at  INTEGER NOT NULL,
  applied     INTEGER NOT NULL DEFAULT 1, -- 0: bought while on a plan (founder or Pro), so nothing was added; refund it in Polar
  refunded_at INTEGER
);
CREATE INDEX IF NOT EXISTS pass_orders_user ON pass_orders (user_id);
-- The "your pass ends in 7 days" email goes once per end date.
ALTER TABLE users ADD COLUMN pass_reminded_for INTEGER;
CREATE INDEX IF NOT EXISTS users_pass_ends ON users (billing, ends_at);
