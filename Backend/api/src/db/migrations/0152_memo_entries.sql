-- Memo entries (T-6504): voucher lines kept as a note, outside the books. `voucher_id` is the draft made from one.
-- Never edit this file once it has been applied anywhere.

CREATE TABLE memo_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  code text NOT NULL,
  type voucher_type NOT NULL CHECK (type IN ('journal', 'payment', 'receipt', 'contra')),
  date date NOT NULL,
  remind_on date,
  narration text,
  reference text,
  reference_date date,
  amount numeric(18,2) NOT NULL CHECK (amount > 0),
  lines jsonb NOT NULL,
  voucher_id uuid REFERENCES vouchers(id),
  cancelled_at timestamptz,
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, code),
  CHECK (cancelled_at IS NULL OR voucher_id IS NULL)
);
--> statement-breakpoint
ALTER TABLE memo_entries ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE memo_entries FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY memo_entries_tenant ON memo_entries USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON memo_entries TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON memo_entries FROM books_app;
--> statement-breakpoint
CREATE INDEX memo_entries_open_idx ON memo_entries (company_id, date DESC) WHERE cancelled_at IS NULL;
