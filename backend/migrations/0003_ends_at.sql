-- Pro that has been cancelled but runs until the end of the paid period (5 Nov 2026).
-- ends_at: when Pro stops (Paddle's scheduled_change.effective_at). NULL when nothing is scheduled.
ALTER TABLE users ADD COLUMN ends_at INTEGER;
