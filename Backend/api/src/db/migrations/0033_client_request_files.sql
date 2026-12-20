-- 0033_client_request_files (T-1802): files on a client request (M42, build step 18).
--
--   * client_request_messages.has_files: set IN the INSERT (the thread is append-only, so it is never updated);
--     relaxes the "a message needs a body" CHECK so a message may carry only files.
--   * client_request_files: one row per stored file, belongs to a message. Soft delete only (deleted_at); the bytes
--     are kept on disk (Q-CP-02 A) and `file_purged_at` is there for option B. Forced RLS, company policy.
--   * Reversible: see 0033_client_request_files.down.sql.
--> statement-breakpoint

ALTER TABLE client_request_messages ADD COLUMN has_files boolean NOT NULL DEFAULT false;
--> statement-breakpoint

-- The 0032 CHECK is unnamed, so find it by its definition. The new one is NOT VALID (still enforced for every new row)
-- so the migration can be re-applied after a down on a database that holds file-only messages.
DO $$
DECLARE c record;
BEGIN
  FOR c IN
    SELECT conname FROM pg_constraint
     WHERE conrelid = 'client_request_messages'::regclass AND contype = 'c'
       AND pg_get_constraintdef(oid) LIKE '%body IS NOT NULL%'
  LOOP
    EXECUTE format('ALTER TABLE client_request_messages DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;
--> statement-breakpoint
ALTER TABLE client_request_messages ADD CONSTRAINT client_request_messages_body_chk
  CHECK (kind = 'event' OR body IS NOT NULL OR has_files) NOT VALID;
--> statement-breakpoint

CREATE TABLE client_request_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  request_id uuid NOT NULL,
  message_id uuid NOT NULL,
  FOREIGN KEY (company_id, request_id) REFERENCES client_requests (company_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (company_id, message_id) REFERENCES client_request_messages (company_id, id) ON DELETE RESTRICT,
  storage_key text NOT NULL UNIQUE,
  file_name text NOT NULL CHECK (char_length(file_name) BETWEEN 1 AND 200),
  content_type text NOT NULL,
  size_bytes integer NOT NULL CHECK (size_bytes > 0),
  sha256 char(64) NOT NULL,
  uploaded_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  deleted_by uuid REFERENCES users(id),
  file_purged_at timestamptz
);
--> statement-breakpoint

CREATE INDEX client_request_files_request_idx ON client_request_files (company_id, request_id) WHERE deleted_at IS NULL;
--> statement-breakpoint
CREATE INDEX client_request_files_message_idx ON client_request_files (company_id, message_id);
--> statement-breakpoint
CREATE UNIQUE INDEX client_request_files_dup_idx ON client_request_files (company_id, request_id, sha256) WHERE deleted_at IS NULL;
--> statement-breakpoint

REVOKE DELETE ON client_request_files FROM books_app;
--> statement-breakpoint

ALTER TABLE client_request_files ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE client_request_files FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY client_request_files_select ON client_request_files FOR SELECT
  USING (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
CREATE POLICY client_request_files_insert ON client_request_files FOR INSERT
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
CREATE POLICY client_request_files_update ON client_request_files FOR UPDATE
  USING (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
