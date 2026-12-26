-- Down migration for 0173_invoice_tcs.sql.
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0173_invoice_tcs.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700173"
-- Refuses while any invoice carries TCS: its total could not be explained without the column.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM sales_documents WHERE tcs_amount <> 0) THEN
    RAISE EXCEPTION 'some invoices carry TCS; cancel them before going back';
  END IF;
END $$;
ALTER TABLE sales_documents DROP CONSTRAINT sales_documents_total_check;
ALTER TABLE sales_documents ADD CHECK (grand_total = taxable_total + cgst_total + sgst_total + igst_total + cess_total + round_off);
ALTER TABLE sales_documents DROP CONSTRAINT sales_documents_tcs_check;
ALTER TABLE sales_documents DROP COLUMN tcs_section_code, DROP COLUMN tcs_rate, DROP COLUMN tcs_base, DROP COLUMN tcs_amount;
