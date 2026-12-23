-- Down migration for 0102_refer_and_earn.sql. Drops every referral and all credit: take a copy first if anybody earned some.
-- It stops if a bill was paid with credit, because the bill could then no longer say how it was paid.
--
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0102_refer_and_earn.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700102"
BEGIN;
ALTER TABLE billing_invoices DROP CONSTRAINT billing_invoices_paid_via_check;
ALTER TABLE billing_invoices ADD CONSTRAINT billing_invoices_paid_via_check CHECK (paid_via IN ('gateway', 'manual'));
ALTER TABLE billing_invoices DROP COLUMN credit_applied;
ALTER TABLE website_leads DROP COLUMN referral_code;
DROP TABLE referral_credits;
DROP TABLE referrals;
DROP TABLE referral_codes;
DROP TABLE referral_settings;
COMMIT;
