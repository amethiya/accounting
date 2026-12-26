-- T-6607: stock counting sheets. What was counted is kept here; the difference is posted by an ordinary stock adjustment.
-- Never edit this file once it has been applied anywhere.
CREATE TABLE stock_counts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  godown_id uuid NOT NULL,
  counted_on date NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done', 'discarded')),
  note text CHECK (note IS NULL OR length(note) <= 500),
  -- The adjustment draft made from the differences; none when nothing differed.
  adjustment_id uuid,
  version integer NOT NULL DEFAULT 1,
  created_by uuid NOT NULL REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  UNIQUE (company_id, id),
  FOREIGN KEY (company_id, godown_id) REFERENCES godowns (company_id, id),
  FOREIGN KEY (company_id, adjustment_id) REFERENCES stock_adjustments (company_id, id)
);
--> statement-breakpoint
CREATE INDEX stock_counts_date_idx ON stock_counts (company_id, counted_on DESC, id);
--> statement-breakpoint
ALTER TABLE stock_counts ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE stock_counts FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY stock_counts_tenant ON stock_counts USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON stock_counts TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON stock_counts FROM books_app;
--> statement-breakpoint
CREATE TABLE stock_count_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  count_id uuid NOT NULL,
  line_no integer NOT NULL CHECK (line_no >= 1),
  item_id uuid NOT NULL,
  -- Empty until somebody counts it: not counted is not the same as none left.
  counted_quantity numeric(18,4) CHECK (counted_quantity IS NULL OR counted_quantity >= 0),
  -- What the books said when the count was finished.
  book_quantity numeric(18,4),
  note text CHECK (note IS NULL OR length(note) <= 200),
  UNIQUE (count_id, item_id),
  FOREIGN KEY (company_id, count_id) REFERENCES stock_counts (company_id, id),
  FOREIGN KEY (company_id, item_id) REFERENCES items (company_id, id)
);
--> statement-breakpoint
ALTER TABLE stock_count_lines ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE stock_count_lines FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY stock_count_lines_tenant ON stock_count_lines USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON stock_count_lines TO books_app;
