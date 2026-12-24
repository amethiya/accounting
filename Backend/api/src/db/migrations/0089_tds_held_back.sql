-- T-5502: tax customers held back before paying us. Whether an entry stands is read off its voucher, as in 0049.

CREATE TABLE tds_held_back (
  id                 uuid PRIMARY KEY,
  company_id         uuid NOT NULL REFERENCES companies(id),
  party_id           uuid NOT NULL,
  party_name         text NOT NULL,
  invoice_id         uuid,
  invoice_number     text,
  held_on            date NOT NULL CHECK (held_on >= DATE '2026-04-01'),
  tax_amount         numeric(18,2) NOT NULL CHECK (tax_amount > 0),
  note               text,
  voucher_id         uuid NOT NULL,
  client_ref         uuid NOT NULL,
  customer_tan       text CHECK (customer_tan ~ '^[A-Z]{4}[0-9]{5}[A-Z]$'),
  certificate_number text,
  certificate_date   date,
  in_tax_statement   boolean NOT NULL DEFAULT false,
  created_by         uuid NOT NULL REFERENCES users(id),
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_by         uuid REFERENCES users(id),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  UNIQUE (company_id, client_ref),
  UNIQUE (voucher_id),
  FOREIGN KEY (company_id, party_id) REFERENCES parties (company_id, id),
  FOREIGN KEY (company_id, voucher_id) REFERENCES vouchers (company_id, id),
  CHECK (certificate_date IS NULL OR certificate_number IS NOT NULL)
);
--> statement-breakpoint
CREATE INDEX tds_held_back_year_idx ON tds_held_back (company_id, held_on);
--> statement-breakpoint
CREATE INDEX tds_held_back_invoice_idx ON tds_held_back (company_id, invoice_id) WHERE invoice_id IS NOT NULL;
--> statement-breakpoint

-- The amount is never rewritten: a mistake is cancelled through its voucher. Only the proof, which arrives later, changes.
REVOKE UPDATE, DELETE ON tds_held_back FROM books_app;
--> statement-breakpoint
GRANT UPDATE (customer_tan, certificate_number, certificate_date, in_tax_statement, updated_by, updated_at) ON tds_held_back TO books_app;
--> statement-breakpoint
ALTER TABLE tds_held_back ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE tds_held_back FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tds_held_back_tenant_isolation ON tds_held_back
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
