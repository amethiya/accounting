-- 0086_import_documents (K3): sales and purchases from Excel become real invoices and bills.
--
--   * book_imports.purpose: old books, documents or online shops share the same steps, tables and job.
--   * book_import_rows.kind gains invoice, bill and shop.
--   * sales_documents.withdrawn: an imported invoice whose import was undone. It is voided like any other, but it was never
--     issued from this app: its number may come in again and GSTR-1 Table 13 does not count it as cancelled.
--     sales_documents_guard is 0023's, with `withdrawn` allowed to change in the step that voids.
--   Reversible: see 0086_import_documents.down.sql.
--> statement-breakpoint

ALTER TABLE book_imports ADD COLUMN purpose text NOT NULL DEFAULT 'books' CHECK (purpose IN ('books','documents','shops'));
--> statement-breakpoint
ALTER TABLE book_import_rows DROP CONSTRAINT book_import_rows_kind_check;
--> statement-breakpoint
ALTER TABLE book_import_rows ADD CONSTRAINT book_import_rows_kind_check CHECK (kind IN ('group','account','item','entry','invoice','bill','shop'));
--> statement-breakpoint

ALTER TABLE sales_documents ADD COLUMN withdrawn boolean NOT NULL DEFAULT false;
--> statement-breakpoint
ALTER TABLE sales_documents ADD CONSTRAINT sales_documents_withdrawn_final CHECK (NOT withdrawn OR status IN ('voided','discarded'));
--> statement-breakpoint
DROP INDEX sales_documents_number_key;
--> statement-breakpoint
CREATE UNIQUE INDEX sales_documents_number_key ON sales_documents (company_id, financial_year_id, series_key, number) WHERE number IS NOT NULL AND NOT withdrawn;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION sales_documents_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  v_status_cols text[] := ARRAY['status','version','updated_by','updated_at','voided_by','voided_at','void_reason','withdrawn'];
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
