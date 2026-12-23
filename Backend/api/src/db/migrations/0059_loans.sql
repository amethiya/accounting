-- Loans: the loan, its repayments and interest-rate changes. Instalments to come are worked out, never stored.
-- Never edit this file once it has been applied anywhere.

CREATE TABLE loans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  code text NOT NULL,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  kind text NOT NULL CHECK (kind IN ('business', 'personal')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'closed')),
  lender_id uuid,
  account_number text,
  principal numeric(18,2) NOT NULL CHECK (principal > 0),
  annual_rate numeric(7,4) NOT NULL CHECK (annual_rate BETWEEN 0 AND 100),
  months integer NOT NULL CHECK (months BETWEEN 1 AND 600),
  emi numeric(18,2) NOT NULL CHECK (emi > 0),
  start_date date NOT NULL,
  first_due_date date NOT NULL,
  ledger_id uuid,
  receipt_voucher_id uuid,
  notes text,
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, code),
  CHECK (first_due_date >= start_date),
  CHECK ((kind = 'business') = (ledger_id IS NOT NULL)),
  FOREIGN KEY (company_id, lender_id) REFERENCES parties (company_id, id),
  FOREIGN KEY (company_id, ledger_id) REFERENCES ledgers (company_id, id),
  FOREIGN KEY (company_id, receipt_voucher_id) REFERENCES vouchers (company_id, id),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE loans ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE loans FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY loans_tenant ON loans USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON loans TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON loans FROM books_app;
--> statement-breakpoint
CREATE TABLE loan_repayments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  loan_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('emi', 'prepayment')),
  number integer,
  paid_on date NOT NULL,
  principal numeric(18,2) NOT NULL CHECK (principal >= 0),
  interest numeric(18,2) NOT NULL CHECK (interest >= 0),
  charges numeric(18,2) NOT NULL DEFAULT 0 CHECK (charges >= 0),
  emi_before numeric(18,2) NOT NULL,
  voucher_id uuid,
  voided_at timestamptz,
  void_reason text,
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((kind = 'emi') = (number IS NOT NULL)),
  FOREIGN KEY (company_id, loan_id) REFERENCES loans (company_id, id),
  FOREIGN KEY (company_id, voucher_id) REFERENCES vouchers (company_id, id),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE loan_repayments ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE loan_repayments FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY loan_repayments_tenant ON loan_repayments USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON loan_repayments TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON loan_repayments FROM books_app;
--> statement-breakpoint
CREATE UNIQUE INDEX loan_repayments_number_uq ON loan_repayments (company_id, loan_id, number) WHERE voided_at IS NULL;
--> statement-breakpoint
CREATE INDEX loan_repayments_date_idx ON loan_repayments (company_id, paid_on);
--> statement-breakpoint
CREATE TABLE loan_rate_changes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  loan_id uuid NOT NULL,
  effective_on date NOT NULL,
  old_rate numeric(7,4) NOT NULL,
  new_rate numeric(7,4) NOT NULL CHECK (new_rate BETWEEN 0 AND 100),
  old_emi numeric(18,2) NOT NULL,
  new_emi numeric(18,2) NOT NULL CHECK (new_emi > 0),
  created_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (company_id, loan_id) REFERENCES loans (company_id, id),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE loan_rate_changes ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE loan_rate_changes FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY loan_rate_changes_tenant ON loan_rate_changes USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON loan_rate_changes TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON loan_rate_changes FROM books_app;
