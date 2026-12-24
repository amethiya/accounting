-- Down migration for 0097_sales_agents.sql: puts back the 0086 guard and drops the agents.
--
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0097_sales_agents.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700097"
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

ALTER TABLE sales_documents DROP COLUMN IF EXISTS agent_id, DROP COLUMN IF EXISTS agent_commission_percent;
DROP TABLE IF EXISTS sales_agents;
