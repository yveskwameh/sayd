-- Costs for the admin dashboard's Finance tab (Yves, 6 Nov 2026): what the AI costs, in total and per person,
-- what Sayd pays for its services, and what is left as profit. Counts only, never audio or text.

-- Seconds Groq bills (at least 10 a request) and tokens, on the daily AI counts.
ALTER TABLE ai_daily ADD COLUMN billed_seconds INTEGER NOT NULL DEFAULT 0;
ALTER TABLE ai_daily ADD COLUMN input_tokens INTEGER NOT NULL DEFAULT 0;
ALTER TABLE ai_daily ADD COLUMN output_tokens INTEGER NOT NULL DEFAULT 0;

-- The same counts per person per day, for the cost of each user. Deleted with the account; kept 400 days.
CREATE TABLE ai_user_daily (
  day TEXT NOT NULL,             -- "2026-11-06" (UTC)
  user_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  kind TEXT NOT NULL,            -- "transcribe" or "chat"
  requests INTEGER NOT NULL DEFAULT 0,
  audio_seconds INTEGER NOT NULL DEFAULT 0,
  billed_seconds INTEGER NOT NULL DEFAULT 0,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, user_id, provider, model, kind)
);
CREATE INDEX ai_user_daily_user ON ai_user_daily (user_id, day);

-- Services Sayd pays for, entered in the Finance tab (amount in US cents, per month or per year).
CREATE TABLE service_costs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  cents INTEGER NOT NULL,
  per TEXT NOT NULL DEFAULT 'month',   -- "month" or "year"
  note TEXT,
  created_at INTEGER NOT NULL
);
INSERT INTO service_costs (name, cents, per, note, created_at) VALUES
  ('Apple Developer Program', 9900, 'year', 'Individual membership', 0),
  ('Cloudflare Workers (Free plan)', 0, 'month', 'Backend, website, database, admin', 0),
  ('Resend (Free plan)', 0, 'month', '3,000 emails a month', 0);

-- Small settings the dashboard can change, such as the website's rebuild link and which AI plans Sayd is on.
CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  updated_by TEXT
);
INSERT INTO settings (key, value, updated_at) VALUES ('groq_plan', 'free', 0);
