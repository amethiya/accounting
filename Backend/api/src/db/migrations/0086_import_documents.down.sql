-- Down migration for 0086_import_documents.sql (K3).
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0086_import_documents.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700086"
-- Run 0087's down migration first. The invoices and bills stay; the record of the imports that made them goes. It fails, changing
-- nothing, if a number was brought in again after an undo: the older index cannot hold both.

BEGIN;
CREATE OR REPLACE FUNCTION sales_documents_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  v_status_cols text[] := ARRAY['status','version','updated_by','updated_at','voided_by','voided_at','void_reason'];
  v_issued_cols text[] := ARRAY['quotation_outcome','closed_at','closed_by','close_reason','version','updated_by','updated_at'];
BEGIN
  IF TG_OP = 'INSERT' THEN
    RETURN NEW;
  END IF;
  IF NEW.id <> OLD.id OR NEW.company_id <> OLD.company_id OR NEW.doc_type <> OLD.doc_type THEN
    RAISE EXCEPTION 'id, company_id and doc_type of a sales document never change' USING ERRCODE = 'BKS01';
  END IF;
  IF NEW.version < OLD.version THEN
    RAISE EXCEPTION 'sales document version cannot decrease' USING ERRCODE = 'BKS01';
  END IF;
  IF OLD.number IS NOT NULL AND NEW.number IS DISTINCT FROM OLD.number THEN
    RAISE EXCEPTION 'a document number never changes once set' USING ERRCODE = 'BKS01';
  END IF;
  IF OLD.series_key IS NOT NULL AND NEW.series_key IS DISTINCT FROM OLD.series_key THEN
    RAISE EXCEPTION 'series_key never changes once set' USING ERRCODE = 'BKS01';
  END IF;
  IF OLD.series_seq IS NOT NULL AND NEW.series_seq IS DISTINCT FROM OLD.series_seq THEN
    RAISE EXCEPTION 'series_seq never changes once set' USING ERRCODE = 'BKS01';
  END IF;
  IF OLD.financial_year_id IS NOT NULL AND NEW.financial_year_id IS DISTINCT FROM OLD.financial_year_id THEN
    RAISE EXCEPTION 'financial_year_id never changes once set' USING ERRCODE = 'BKS01';
  END IF;
  IF OLD.status IN ('voided', 'discarded') THEN
    RAISE EXCEPTION 'a % sales document is final', OLD.status USING ERRCODE = 'BKS01';
  END IF;
  IF OLD.status IN ('issued', 'posted') THEN
    IF NEW.status = 'voided' THEN
      IF (to_jsonb(NEW) - v_status_cols) IS DISTINCT FROM (to_jsonb(OLD) - v_status_cols) THEN
        RAISE EXCEPTION 'a % document can only be voided, not edited', OLD.status USING ERRCODE = 'BKS01';
      END IF;
    ELSIF NEW.status = OLD.status AND OLD.status = 'issued' THEN
      IF (to_jsonb(NEW) - v_issued_cols) IS DISTINCT FROM (to_jsonb(OLD) - v_issued_cols) THEN
        RAISE EXCEPTION 'an issued document cannot be edited, only closed or given an outcome' USING ERRCODE = 'BKS01';
      END IF;
    ELSE
      RAISE EXCEPTION 'a % document can only be voided', OLD.status USING ERRCODE = 'BKS01';
    END IF;
  END IF;
  RETURN NEW;
END $$;
DROP INDEX sales_documents_number_key;
CREATE UNIQUE INDEX sales_documents_number_key ON sales_documents (company_id, financial_year_id, series_key, number) WHERE number IS NOT NULL;
ALTER TABLE sales_documents DROP CONSTRAINT sales_documents_withdrawn_final;
ALTER TABLE sales_documents DROP COLUMN withdrawn;
ALTER TABLE book_import_rows DISABLE TRIGGER book_import_rows_keep_imported;
DELETE FROM book_import_rows r USING book_imports i WHERE i.id = r.import_id AND i.purpose <> 'books';
ALTER TABLE book_import_rows ENABLE TRIGGER book_import_rows_keep_imported;
DELETE FROM book_imports WHERE purpose <> 'books';
ALTER TABLE book_import_rows DROP CONSTRAINT book_import_rows_kind_check;
ALTER TABLE book_import_rows ADD CONSTRAINT book_import_rows_kind_check CHECK (kind IN ('group','account','item','entry'));
ALTER TABLE book_imports DROP COLUMN purpose;
COMMIT;
