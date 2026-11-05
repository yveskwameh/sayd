-- Payments moved from Paddle to Polar (5 Nov 2026). Polar finds the customer by Sayd's own user id
-- (external_customer_id), so no customer id is kept. The subscription id column keeps its values.
ALTER TABLE users RENAME COLUMN paddle_subscription_id TO subscription_id;
ALTER TABLE users DROP COLUMN paddle_customer_id;
