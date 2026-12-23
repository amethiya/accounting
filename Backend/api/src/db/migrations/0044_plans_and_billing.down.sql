-- Reverses 0044. Drops every plan, subscription and bill: take a copy first if any customer was billed.
DROP FUNCTION IF EXISTS billing_consume(text, uuid, text, integer);
DROP FUNCTION IF EXISTS billing_usage(text, uuid, text);
DROP FUNCTION IF EXISTS billing_cover(uuid, uuid, uuid);
DROP FUNCTION IF EXISTS billing_state(text, timestamptz, date, date, integer);
DROP TABLE IF EXISTS usage_counters;
DROP TABLE IF EXISTS payment_attempts;
DROP TABLE IF EXISTS billing_invoices;
DROP TABLE IF EXISTS billing_settings;
DROP TABLE IF EXISTS subscriptions;
DROP TABLE IF EXISTS plan_entitlements;
DROP TABLE IF EXISTS plans;
