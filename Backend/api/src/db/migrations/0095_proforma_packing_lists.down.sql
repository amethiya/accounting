-- Down migration for 0095_proforma_packing_lists.sql. The enum value 'proforma_invoice' stays (PostgreSQL cannot
-- drop one). Fails, on purpose, while an issued proforma or one with a validity date exists.
--
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0095_proforma_packing_lists.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700095"
DROP TABLE IF EXISTS sales_packing_box_items;
DROP TABLE IF EXISTS sales_packing_boxes;
DROP TABLE IF EXISTS sales_packing_lists;
ALTER TABLE sales_documents DROP CONSTRAINT IF EXISTS sales_documents_issued_type_check;
ALTER TABLE sales_documents ADD CHECK (status <> 'issued' OR doc_type IN ('quotation','sales_order','delivery_challan'));
ALTER TABLE sales_documents DROP CONSTRAINT IF EXISTS sales_documents_valid_until_type_check;
ALTER TABLE sales_documents ADD CHECK (valid_until IS NULL OR doc_type = 'quotation');
