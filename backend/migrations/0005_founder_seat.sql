-- Founding members' place number (1 to 500), given in order of purchase. Shown in the app's welcome and the founder email.
ALTER TABLE users ADD COLUMN founder_seat INTEGER;
