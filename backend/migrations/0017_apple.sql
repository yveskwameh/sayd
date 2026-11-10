-- Sign in with Apple (10 Nov 2026). Mac and Windows use Apple's web sign-in: the app starts it here,
-- the person signs in on appleid.apple.com in their browser, Apple posts the result to this Worker,
-- and the app collects its session with a one-time code it can prove it asked for.

-- Apple's stable id for the person ("sub"). Email can change (or be a private relay address), so this is the key.
ALTER TABLE users ADD COLUMN apple_sub TEXT;
CREATE UNIQUE INDEX users_apple_sub ON users(apple_sub) WHERE apple_sub IS NOT NULL;
-- Apple's refresh token, encrypted with a key made from AUTH_SECRET. Only used to tell Apple when the
-- account is deleted (Apple's revoke endpoint), so the person sees Sayd removed from their Apple Account.
ALTER TABLE users ADD COLUMN apple_refresh TEXT;

-- One row per sign-in attempt, for 10 minutes. Only hashes of the challenge and the hand-back code.
CREATE TABLE apple_logins (
  state TEXT PRIMARY KEY,            -- random, sent to Apple and back
  challenge TEXT NOT NULL,           -- SHA-256 of the app's secret verifier (base64url)
  nonce TEXT NOT NULL,               -- must come back inside Apple's signed token
  handoff_hash TEXT,                 -- HMAC of the one-time code given to the app once Apple says yes
  user_id TEXT,                      -- who signed in, once Apple says yes
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX apple_logins_expires ON apple_logins(expires_at);
