-- Pro bought in the Android app through Google Play (20 Nov 2026, src/play.ts).
-- One row per Play purchase token, tied to the Sayd account that sent it, so a token can't be used by two accounts
-- and the 15-minute check knows which subscriptions are due. users.subscription_id is "play:<token>" for these.
CREATE TABLE IF NOT EXISTS play_purchases (
  token       TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL,
  product_id  TEXT NOT NULL,
  kind        TEXT NOT NULL,              -- 'sub' (Pro, monthly or yearly base plan) or 'founder' (one-time)
  state       TEXT NOT NULL,              -- Play's subscriptionState, PURCHASED / PENDING / CANCELED for founder, REPLACED
  expires_at  INTEGER,                    -- end of the paid time (subscriptions), unix seconds
  is_test     INTEGER NOT NULL DEFAULT 0, -- a licence tester's purchase (no real money)
  checked_at  INTEGER NOT NULL,
  created_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS play_purchases_due ON play_purchases (kind, expires_at);
CREATE INDEX IF NOT EXISTS play_purchases_user ON play_purchases (user_id);
