-- Gift passes (Yves, 9 Nov 2026): someone buys a Pro pass for another person, on the website without an account.
-- The buyer picks how it reaches them: Sayd emails them right after paying or on a date, or the buyer gets the card
-- and code to hand over. The receiver opens it in Sayd (the email's button, or the code in Plan and account), and the
-- pass starts then. Gifts use the same two pass products on Polar; the gift id rides in the checkout's metadata.
CREATE TABLE IF NOT EXISTS gifts (
  id          TEXT PRIMARY KEY,           -- random, in the checkout metadata and the thank-you page address
  code        TEXT NOT NULL UNIQUE,       -- what the receiver enters or opens, like GIFT-7KQ4-M2XP
  months      INTEGER NOT NULL,           -- 3 or 12
  delivery    TEXT NOT NULL,              -- 'email' (Sayd emails them) or 'me' (the buyer hands it over)
  to_name     TEXT NOT NULL DEFAULT '',
  to_email    TEXT,                       -- cleared 30 days after the gift is opened or refunded
  from_name   TEXT NOT NULL DEFAULT '',
  message     TEXT,                       -- cleared 30 days after the gift is opened or refunded
  send_at     INTEGER,                    -- when Sayd emails them (delivery 'email'); the time they paid if "right after"
  status      TEXT NOT NULL DEFAULT 'pending', -- pending (checkout made) → paid → sent → opened; or refunded
  order_id    TEXT UNIQUE,                -- Polar order id, once paid
  cents       INTEGER,                    -- paid after discounts, before tax
  buyer_email TEXT,                       -- from Polar's order, for the buyer's copy and "they opened it"
  created_at  INTEGER NOT NULL,
  paid_at     INTEGER,
  sent_at     INTEGER,
  send_tries  INTEGER NOT NULL DEFAULT 0, -- failed sends to them; after 6 it counts as sent (the buyer has the code too)
  opened_at   INTEGER,
  opened_by   TEXT,                       -- the Sayd account that opened it
  refunded_at INTEGER
);
CREATE INDEX IF NOT EXISTS gifts_due ON gifts (status, send_at);
CREATE INDEX IF NOT EXISTS gifts_created ON gifts (created_at);
