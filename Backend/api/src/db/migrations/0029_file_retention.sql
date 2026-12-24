-- 0029_file_retention (T-4205): 30-day purge of discarded and removed uploaded files (Q-PROC-05 A, Q-FU-03 A).
--
--   * file_purged_at on statement_uploads, expense_receipts and purchase_attachments: the tombstone stamp.
--     Rows, extracted data and audit history are kept; only the stored file is deleted.
--   * the expense_receipts and purchase_attachments guards let a removed (final) row change ONLY
--     file_purged_at, from NULL to a value, once
--   * file_retention_runs: one row per purge run (platform data, forced RLS, platform scope only)
--
-- Additive and reversible: see 0029_file_retention.down.sql.
--> statement-breakpoint

ALTER TABLE statement_uploads ADD COLUMN file_purged_at timestamptz;
--> statement-breakpoint
ALTER TABLE expense_receipts ADD COLUMN file_purged_at timestamptz;
--> statement-breakpoint
ALTER TABLE purchase_attachments ADD COLUMN file_purged_at timestamptz;
--> statement-breakpoint

CREATE INDEX statement_uploads_purge_idx ON statement_uploads (discarded_at) WHERE file_purged_at IS NULL AND discarded_at IS NOT NULL;
--> statement-breakpoint
CREATE INDEX expense_receipts_purge_idx ON expense_receipts (deleted_at) WHERE file_purged_at IS NULL AND deleted_at IS NOT NULL;
--> statement-breakpoint
CREATE INDEX purchase_attachments_purge_idx ON purchase_attachments (deleted_at) WHERE file_purged_at IS NULL AND deleted_at IS NOT NULL;
--> statement-breakpoint

-- Receipts: as 0026, except a removed row may take its purge stamp (once, nothing else changing).
CREATE OR REPLACE FUNCTION expense_receipts_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  v_status expense_status;
BEGIN
  IF OLD.deleted_at IS NOT NULL THEN
    IF OLD.file_purged_at IS NULL AND NEW.file_purged_at IS NOT NULL
       AND (to_jsonb(NEW) - 'file_purged_at') IS NOT DISTINCT FROM (to_jsonb(OLD) - 'file_purged_at') THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'a removed expense receipt is final' USING ERRCODE = 'BKS01';
  END IF;
  IF NEW.file_purged_at IS DISTINCT FROM OLD.file_purged_at THEN
    RAISE EXCEPTION 'only a removed expense receipt can be purged' USING ERRCODE = 'BKS01';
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
--> statement-breakpoint

-- Attachments: as 0025, except a removed row may take its purge stamp (once, nothing else changing).
CREATE OR REPLACE FUNCTION purchase_attachments_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  v_cols text[] := ARRAY['deleted_at','deleted_by'];
BEGIN
  IF OLD.deleted_at IS NOT NULL THEN
    IF OLD.file_purged_at IS NULL AND NEW.file_purged_at IS NOT NULL
       AND (to_jsonb(NEW) - 'file_purged_at') IS NOT DISTINCT FROM (to_jsonb(OLD) - 'file_purged_at') THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'a removed purchase attachment is final' USING ERRCODE = 'BKS01';
  END IF;
  IF (to_jsonb(NEW) - v_cols) IS DISTINCT FROM (to_jsonb(OLD) - v_cols) THEN
    RAISE EXCEPTION 'a purchase attachment can only be removed, not edited' USING ERRCODE = 'BKS01';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint

CREATE TABLE file_retention_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  trigger text NOT NULL CHECK (trigger IN ('schedule','startup')),
  status text NOT NULL CHECK (status IN ('running','ok','failed')),
  statement_files integer NOT NULL DEFAULT 0,
  receipt_files integer NOT NULL DEFAULT 0,
  attachment_files integer NOT NULL DEFAULT 0,
  bytes_freed bigint NOT NULL DEFAULT 0,
  errors integer NOT NULL DEFAULT 0,
  error_sample text CHECK (length(error_sample) <= 500)
);
--> statement-breakpoint

CREATE INDEX file_retention_runs_started_idx ON file_retention_runs (started_at DESC);
--> statement-breakpoint

REVOKE DELETE ON file_retention_runs FROM books_app;
--> statement-breakpoint

ALTER TABLE file_retention_runs ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE file_retention_runs FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY file_retention_runs_platform_only ON file_retention_runs
  USING (app_is_platform_scope())
  WITH CHECK (app_is_platform_scope());
