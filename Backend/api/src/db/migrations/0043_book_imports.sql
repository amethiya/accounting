-- 0043_book_imports (T-2101, M15): bringing old books in from Tally or a spreadsheet.
--
--   * book_imports: one row per import (1 to 5 uploaded files). Never deleted; `discarded` and `undone` are states.
--   * book_import_rows: the plan of an import, one row per group, account, item or entry. It is working data until the
--     import is confirmed: reading the files again replaces it, so the runtime role may delete rows here, and a trigger
--     refuses that once the import has reached the books.
--   * Forced RLS on both tables. Reversible: see 0043_book_imports.down.sql.
--> statement-breakpoint

CREATE TABLE book_imports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  source text NOT NULL CHECK (source IN ('tally_xml','spreadsheet')),
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued','reading','ready','import_queued','importing','completed','undo_queued','undoing','undone','failed','discarded')),
  version integer NOT NULL DEFAULT 1,
  round integer NOT NULL DEFAULT 0,
  files jsonb NOT NULL CHECK (jsonb_typeof(files) = 'array'),
  mapping jsonb NOT NULL,
  analysis jsonb,
  leave_out_problems boolean NOT NULL DEFAULT false,
  error_code text,
  error_params jsonb,
  progress_done integer NOT NULL DEFAULT 0,
  progress_total integer NOT NULL DEFAULT 0,
  result jsonb,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  confirmed_by uuid REFERENCES users(id),
  completed_at timestamptz,
  undone_by uuid REFERENCES users(id),
  undone_at timestamptz,
  undo_reason text,
  UNIQUE (company_id, id)
);
--> statement-breakpoint
CREATE INDEX book_imports_list_idx ON book_imports (company_id, created_at DESC);
--> statement-breakpoint
CREATE INDEX book_imports_busy_idx ON book_imports (status) WHERE status IN ('queued','reading','import_queued','importing','undo_queued','undoing');
--> statement-breakpoint

CREATE TABLE book_import_rows (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  import_id uuid NOT NULL,
  FOREIGN KEY (company_id, import_id) REFERENCES book_imports (company_id, id) ON DELETE RESTRICT,
  seq integer NOT NULL,
  kind text NOT NULL CHECK (kind IN ('group','account','item','entry')),
  title text NOT NULL,
  detail text NOT NULL,
  row_date date,
  amount numeric(18,2),
  side text CHECK (side IN ('dr','cr')),
  action text NOT NULL CHECK (action IN ('create','match','skip')),
  has_error boolean NOT NULL DEFAULT false,
  has_warning boolean NOT NULL DEFAULT false,
  issues jsonb NOT NULL DEFAULT '[]'::jsonb,
  payload jsonb NOT NULL,
  source_key text,
  target_id uuid,
  /* What the import changed on a record that already existed, for undo. */
  before jsonb,
  UNIQUE (import_id, seq)
);
--> statement-breakpoint
CREATE INDEX book_import_rows_list_idx ON book_import_rows (company_id, import_id, kind, seq);
--> statement-breakpoint
CREATE INDEX book_import_rows_source_idx ON book_import_rows (company_id, md5(source_key)) WHERE kind = 'entry' AND target_id IS NOT NULL;
--> statement-breakpoint

CREATE FUNCTION book_import_rows_keep_imported() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM book_imports WHERE id = OLD.import_id AND status IN ('completed','undo_queued','undoing','undone')) THEN
    RAISE EXCEPTION 'the rows of a completed import are kept' USING ERRCODE = 'BKR04';
  END IF;
  RETURN OLD;
END $$;
--> statement-breakpoint
CREATE TRIGGER book_import_rows_keep_imported BEFORE DELETE ON book_import_rows FOR EACH ROW EXECUTE FUNCTION book_import_rows_keep_imported();
--> statement-breakpoint

-- 0001's default privileges grant DELETE on every new table: take it back for the imports themselves.
REVOKE DELETE ON book_imports FROM books_app;
--> statement-breakpoint

ALTER TABLE book_imports ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE book_imports FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY book_imports_tenant_isolation ON book_imports
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint

ALTER TABLE book_import_rows ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE book_import_rows FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY book_import_rows_tenant_isolation ON book_import_rows
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
