-- 0091_ca_balance_sheet (T-5801; M17): the balance sheet in the layout ICAI advises for firms and proprietors.
--
--   * ca_format_heads: a ledger a person moved to another line of the layout. No row = the line its group belongs to.
--   * ca_format_notes: the written notes (policies, borrowing terms, MSME dues, contingent liabilities, anything else), one text
--     for each year. A year without its own text shows the latest earlier one.
--   * Neither changes a figure in the books. Forced RLS: the company's own session or the platform.
--

CREATE TABLE ca_format_heads (
  company_id uuid NOT NULL,
  ledger_id uuid NOT NULL,
  head text NOT NULL CHECK (char_length(head) BETWEEN 1 AND 60),
  updated_by uuid NOT NULL REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, ledger_id),
  FOREIGN KEY (company_id, ledger_id) REFERENCES ledgers (company_id, id) ON DELETE CASCADE
);
--> statement-breakpoint

CREATE TABLE ca_format_notes (
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  -- First day of the financial year.
  year_start date NOT NULL,
  key text NOT NULL CHECK (key IN ('policies','borrowings','msme','contingent','other')),
  -- Empty = this year says nothing, even if an earlier year did.
  body text NOT NULL CHECK (char_length(body) <= 4000),
  version integer NOT NULL DEFAULT 1,
  updated_by uuid NOT NULL REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, key, year_start)
);
--> statement-breakpoint
REVOKE DELETE ON ca_format_notes FROM books_app;
--> statement-breakpoint

ALTER TABLE ca_format_heads ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE ca_format_heads FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY ca_format_heads_tenant_isolation ON ca_format_heads
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
ALTER TABLE ca_format_notes ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE ca_format_notes FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY ca_format_notes_tenant_isolation ON ca_format_notes
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
