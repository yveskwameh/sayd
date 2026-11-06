-- Anonymous app usage data from the Mac app (Yves, 6 Nov 2026: on by default, a switch in Settings, AI and privacy,
-- no account id). The app keeps counts on the Mac and sends them about once a day; the server only adds them to
-- these daily totals. No user, device or IP is stored, and no single event is kept. Totals are kept 400 days.
CREATE TABLE app_events_daily (
  day TEXT NOT NULL,                   -- "2026-11-06" (UTC, the day the counts happened)
  name TEXT NOT NULL,                  -- such as "dictation", "setup", "feature"
  detail TEXT NOT NULL DEFAULT '',     -- such as "cloud", "accessibility", "summary_week"
  app_version TEXT NOT NULL DEFAULT '',-- "1.0 (1)"
  count INTEGER NOT NULL DEFAULT 0,    -- how many times
  total INTEGER NOT NULL DEFAULT 0,    -- a sum that goes with it, such as words dictated
  PRIMARY KEY (day, name, detail, app_version)
);
CREATE INDEX app_events_name ON app_events_daily (name, day);
