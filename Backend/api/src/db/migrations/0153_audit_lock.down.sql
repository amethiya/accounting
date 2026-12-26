-- Down migration for 0153_audit_lock.sql.
--
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700153"
DROP TRIGGER IF EXISTS ledgers_zz_audit_guard ON ledgers;
DROP TRIGGER IF EXISTS voucher_lines_zz_audit_guard ON voucher_lines;
DROP TRIGGER IF EXISTS vouchers_zz_audit_guard ON vouchers;
DROP FUNCTION IF EXISTS accounting_audit_opening_guard();
DROP FUNCTION IF EXISTS accounting_audit_lines_guard();
DROP FUNCTION IF EXISTS accounting_audit_vouchers_guard();
DROP TABLE IF EXISTS audit_locks;
DROP TABLE IF EXISTS audit_passwords;
