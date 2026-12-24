-- Down migration for 0029_file_retention.sql (T-4205).
--   psql "$DATABASE_MIGRATION_URL" -f src/db/migrations/0029_file_retention.down.sql
--   psql "$DATABASE_MIGRATION_URL" -c "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1787483700026"
-- Drops the purge stamps and run history (the deleted files themselves cannot come back).
-- Never edit this file or 0029_file_retention.sql after either has been applied anywhere.

DROP TABLE IF EXISTS file_retention_runs;

CREATE OR REPLACE FUNCTION purchase_attachments_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  v_cols text[] := ARRAY['deleted_at','deleted_by'];
BEGIN
  IF OLD.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'a removed purchase attachment is final' USING ERRCODE = 'BKS01';
  END IF;
  IF (to_jsonb(NEW) - v_cols) IS DISTINCT FROM (to_jsonb(OLD) - v_cols) THEN
    RAISE EXCEPTION 'a purchase attachment can only be removed, not edited' USING ERRCODE = 'BKS01';
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION expense_receipts_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  v_status expense_status;
BEGIN
  IF OLD.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'a removed expense receipt is final' USING ERRCODE = 'BKS01';
  END IF;
  IF NEW.id <> OLD.id OR NEW.company_id <> OLD.company_id
     OR NEW.storage_key <> OLD.storage_key OR NEW.sha256 <> OLD.sha256
     OR NEW.content_type <> OLD.content_type OR NEW.size_bytes <> OLD.size_bytes
     OR NEW.uploaded_by <> OLD.uploaded_by THEN
    RAISE EXCEPTION 'the identity of an expense receipt never changes' USING ERRCODE = 'BKS01';
  END IF;
  IF NEW.expense_id IS DISTINCT FROM OLD.expense_id THEN
    IF OLD.expense_id IS NOT NULL THEN
      IF NEW.expense_id IS NOT NULL THEN
        RAISE EXCEPTION 'a linked expense receipt must be unlinked before it is linked elsewhere' USING ERRCODE = 'BKS01';
      END IF;
      SELECT status INTO v_status FROM expenses WHERE company_id = OLD.company_id AND id = OLD.expense_id;
      IF v_status IS DISTINCT FROM 'draft' THEN
        RAISE EXCEPTION 'a receipt of a non-draft expense cannot be unlinked' USING ERRCODE = 'BKS01';
      END IF;
    END IF;
  END IF;
  IF OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL AND OLD.expense_id IS NOT NULL THEN
    SELECT status INTO v_status FROM expenses WHERE company_id = OLD.company_id AND id = OLD.expense_id;
    IF v_status IS DISTINCT FROM 'draft' THEN
      RAISE EXCEPTION 'a receipt of a non-draft expense cannot be removed' USING ERRCODE = 'BKS01';
    END IF;
  END IF;
  RETURN NEW;
END $$;

DROP INDEX IF EXISTS purchase_attachments_purge_idx;
DROP INDEX IF EXISTS expense_receipts_purge_idx;
DROP INDEX IF EXISTS statement_uploads_purge_idx;
ALTER TABLE purchase_attachments DROP COLUMN IF EXISTS file_purged_at;
ALTER TABLE expense_receipts DROP COLUMN IF EXISTS file_purged_at;
ALTER TABLE statement_uploads DROP COLUMN IF EXISTS file_purged_at;
