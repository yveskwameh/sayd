-- Pro bought in the iPhone app through the App Store (20 Nov 2026, src/appstore.ts).
-- One row per original transaction, tied to the Sayd account that sent it, so a purchase can't be used by two
-- accounts and the 15-minute check knows which subscriptions are due. users.subscription_id is "appstore:<id>".
CREATE TABLE IF NOT EXISTS appstore_purchases (
  original_id TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL,
  product_id  TEXT NOT NULL,
  kind        TEXT NOT NULL,              -- 'sub' (Pro monthly or yearly) or 'founder' (non-consumable)
  state       TEXT NOT NULL,              -- ACTIVE, GRACE, BILLING_RETRY, EXPIRED, REVOKED, or PURCHASED for founder
  expires_at  INTEGER,                    -- end of the paid time (subscriptions), unix seconds
  is_test     INTEGER NOT NULL DEFAULT 0, -- a sandbox purchase (TestFlight, App Review): no real money
  checked_at  INTEGER NOT NULL,
  created_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS appstore_purchases_due ON appstore_purchases (kind, expires_at);
CREATE INDEX IF NOT EXISTS appstore_purchases_user ON appstore_purchases (user_id);
