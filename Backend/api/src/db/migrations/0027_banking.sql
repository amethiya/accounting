-- 0027_banking (T-1601): banking foundation (M8, build step 16).
--
--   * enums for banking documents, allocations and reconciliation
--   * banking_documents (one table for receipts, payments and contra, cheque details on the row),
--     banking_allocations (bill-wise, rows are released never deleted),
--     bank_recon_matches and bank_recon_match_entries (reconciliation, undone never deleted)
--   * REVOKE DELETE plus a BEFORE DELETE guard (SQLSTATE BKS01) on every table: financial records and
--     trails are never deleted (HANDOFF section 9.10); a release or an undo is an UPDATE
--   * forced RLS on all four new tables (company policy, as 0025_purchase.sql)
--
-- Numbering is the voucher's (series voucher.receipt / voucher.payment / voucher.contra), allocated when the
-- document posts; drafts carry no number. No updated_at trigger: 0025 and 0026 have none, the services stamp it.
-- Money is NUMERIC(18,2); nothing here is float (HANDOFF section 9.7).
-- Fully reversible: see 0027_banking.down.sql.
--> statement-breakpoint

CREATE TYPE banking_doc_type AS ENUM ('receipt','payment','contra');
--> statement-breakpoint

CREATE TYPE banking_doc_status AS ENUM ('draft','posted','bounced','discarded','voided');
--> statement-breakpoint

CREATE TYPE banking_origin AS ENUM ('banking','sales','statement');
--> statement-breakpoint

CREATE TYPE banking_counterparty_kind AS ENUM ('party','ledger');
--> statement-breakpoint

CREATE TYPE banking_instrument AS ENUM ('cash','cheque','bank_transfer','upi','card','other');
--> statement-breakpoint

CREATE TYPE banking_alloc_target AS ENUM ('sales_invoice','purchase_bill','expense');
--> statement-breakpoint

CREATE TYPE banking_alloc_effect AS ENUM ('settle','refund');
--> statement-breakpoint

CREATE TYPE banking_alloc_release AS ENUM ('reallocated','discarded','voided','bounced');
--> statement-breakpoint

CREATE TYPE bank_recon_method AS ENUM ('auto','manual','manual_date');
--> statement-breakpoint

CREATE TYPE bank_recon_status AS ENUM ('live','undone');
--> statement-breakpoint

CREATE TYPE bank_recon_entry_kind AS ENUM ('book','statement');
--> statement-breakpoint

CREATE TABLE banking_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  doc_type banking_doc_type NOT NULL,
  status banking_doc_status NOT NULL DEFAULT 'draft',
  origin banking_origin NOT NULL DEFAULT 'banking',
  version integer NOT NULL DEFAULT 1,
  number text, series_key text, series_seq bigint, financial_year_id uuid,
  date date NOT NULL,
  cash_bank_ledger_id uuid NOT NULL,        -- receipt: received into; payment: paid from; contra: from (credited)
  contra_to_ledger_id uuid,                 -- contra only (debited)
  counterparty_kind banking_counterparty_kind,
  party_id uuid, counterparty_ledger_id uuid,
  counterparty_name text,                   -- snapshot: party or ledger name, refreshed on draft save, frozen on posting
  amount numeric(18,2) NOT NULL CHECK (amount > 0),
  allocated_total numeric(18,2) NOT NULL DEFAULT 0 CHECK (allocated_total >= 0),
  on_account_amount numeric(18,2) NOT NULL DEFAULT 0 CHECK (on_account_amount >= 0),
  CHECK (allocated_total + on_account_amount = amount),
  instrument banking_instrument NOT NULL,
  instrument_reference text CHECK (instrument_reference IS NULL OR length(instrument_reference) <= 40),
  cheque_number text CHECK (cheque_number IS NULL OR cheque_number ~ '^[0-9]{1,10}$'),
  cheque_date date, cheque_bank text CHECK (cheque_bank IS NULL OR length(cheque_bank) <= 100),
  CHECK ((instrument = 'cheque') = (cheque_number IS NOT NULL AND cheque_date IS NOT NULL)),
  presented_on date,
  bounced_on date, bounce_reason text CHECK (bounce_reason IS NULL OR length(bounce_reason) <= 200),
  bounce_charges numeric(18,2) CHECK (bounce_charges IS NULL OR bounce_charges > 0),
  bounce_charges_ledger_id uuid, bounce_voucher_id uuid,
  CHECK (bounce_charges IS NULL OR bounce_charges_ledger_id IS NOT NULL),
  CHECK ((status = 'bounced') = (bounced_on IS NOT NULL AND bounce_voucher_id IS NOT NULL)),
  reference text CHECK (reference IS NULL OR length(reference) <= 60),
  narration text CHECK (narration IS NULL OR length(narration) <= 1000),
  statement_txn_id uuid,                    -- origin 'statement' (T-1607); service-checked, no FK across modules' write paths
  voucher_id uuid,
  posted_by uuid REFERENCES users(id), posted_at timestamptz, approved_by uuid REFERENCES users(id),
  voided_by uuid REFERENCES users(id), voided_at timestamptz,
  void_reason text CHECK (void_reason IS NULL OR length(void_reason) BETWEEN 1 AND 500),
  idempotency_key text, idempotency_hash char(64),
  created_by uuid NOT NULL REFERENCES users(id), updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (CASE doc_type
    WHEN 'contra' THEN counterparty_kind IS NULL AND party_id IS NULL AND counterparty_ledger_id IS NULL
                       AND contra_to_ledger_id IS NOT NULL AND contra_to_ledger_id <> cash_bank_ledger_id AND allocated_total = 0
    ELSE contra_to_ledger_id IS NULL AND (
         (counterparty_kind = 'party' AND party_id IS NOT NULL AND counterparty_ledger_id IS NULL)
      OR (counterparty_kind = 'ledger' AND counterparty_ledger_id IS NOT NULL AND party_id IS NULL AND allocated_total = 0))
  END),
  CHECK (status NOT IN ('posted','bounced','voided') OR (voucher_id IS NOT NULL AND number IS NOT NULL)),
  CHECK (origin <> 'sales' OR (doc_type = 'receipt' AND counterparty_kind = 'party')),
  UNIQUE (company_id, id),
  FOREIGN KEY (company_id, party_id) REFERENCES parties (company_id, id),
  FOREIGN KEY (company_id, cash_bank_ledger_id) REFERENCES ledgers (company_id, id),
  FOREIGN KEY (company_id, contra_to_ledger_id) REFERENCES ledgers (company_id, id),
  FOREIGN KEY (company_id, counterparty_ledger_id) REFERENCES ledgers (company_id, id),
  FOREIGN KEY (company_id, bounce_charges_ledger_id) REFERENCES ledgers (company_id, id),
  FOREIGN KEY (company_id, voucher_id) REFERENCES vouchers (company_id, id),
  FOREIGN KEY (company_id, bounce_voucher_id) REFERENCES vouchers (company_id, id)
);
--> statement-breakpoint

CREATE INDEX banking_documents_list_idx ON banking_documents (company_id, doc_type, status, date DESC);
--> statement-breakpoint

CREATE INDEX banking_documents_party_idx ON banking_documents (company_id, party_id) WHERE party_id IS NOT NULL;
--> statement-breakpoint

CREATE UNIQUE INDEX banking_documents_idempotency_key ON banking_documents (company_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
--> statement-breakpoint

-- An issued cheque leaf is used once per bank ledger (the race guard for T-1603 D7).
CREATE UNIQUE INDEX banking_documents_issued_cheque_key ON banking_documents (company_id, cash_bank_ledger_id, cheque_number)
  WHERE instrument = 'cheque' AND doc_type IN ('payment','contra') AND status IN ('posted','bounced');
--> statement-breakpoint

CREATE UNIQUE INDEX banking_documents_statement_txn_key ON banking_documents (company_id, statement_txn_id)
  WHERE statement_txn_id IS NOT NULL AND status NOT IN ('discarded','voided');
--> statement-breakpoint

CREATE TABLE banking_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  banking_document_id uuid NOT NULL,
  line_no smallint NOT NULL CHECK (line_no BETWEEN 1 AND 200),
  target_type banking_alloc_target NOT NULL,
  target_id uuid NOT NULL,
  target_number text NOT NULL, target_date date NOT NULL,     -- snapshots for lists
  effect banking_alloc_effect NOT NULL,
  amount numeric(18,2) NOT NULL CHECK (amount > 0),
  released_at timestamptz, released_by uuid REFERENCES users(id), release_reason banking_alloc_release,
  CHECK ((released_at IS NULL) = (release_reason IS NULL)),
  created_by uuid NOT NULL REFERENCES users(id), created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (company_id, banking_document_id) REFERENCES banking_documents (company_id, id)
);
--> statement-breakpoint

CREATE UNIQUE INDEX banking_allocations_live_key ON banking_allocations (banking_document_id, target_type, target_id) WHERE released_at IS NULL;
--> statement-breakpoint

CREATE INDEX banking_allocations_target_idx ON banking_allocations (company_id, target_type, target_id) WHERE released_at IS NULL;
--> statement-breakpoint

CREATE TABLE bank_recon_matches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  bank_account_id uuid NOT NULL REFERENCES bank_accounts(id),
  method bank_recon_method NOT NULL,
  cleared_on date NOT NULL,
  book_total numeric(18,2) NOT NULL, statement_total numeric(18,2),
  CHECK ((method = 'manual_date') = (statement_total IS NULL)),
  CHECK (method = 'manual_date' OR book_total = statement_total),
  status bank_recon_status NOT NULL DEFAULT 'live',
  created_by uuid NOT NULL REFERENCES users(id), created_at timestamptz NOT NULL DEFAULT now(),
  undone_by uuid REFERENCES users(id), undone_at timestamptz,
  undo_reason text CHECK (undo_reason IS NULL OR length(undo_reason) <= 200),
  CHECK ((status = 'undone') = (undone_at IS NOT NULL)),
  UNIQUE (company_id, id)
);
--> statement-breakpoint

CREATE INDEX bank_recon_matches_account_idx ON bank_recon_matches (company_id, bank_account_id, status, cleared_on);
--> statement-breakpoint

CREATE TABLE bank_recon_match_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  match_id uuid NOT NULL,
  bank_account_id uuid NOT NULL REFERENCES bank_accounts(id),
  kind bank_recon_entry_kind NOT NULL,
  voucher_id uuid, statement_txn_id uuid,
  CHECK ((kind = 'book') = (voucher_id IS NOT NULL AND statement_txn_id IS NULL)),
  CHECK ((kind = 'statement') = (statement_txn_id IS NOT NULL AND voucher_id IS NULL)),
  amount numeric(18,2) NOT NULL CHECK (amount <> 0),          -- signed: money in > 0
  live boolean NOT NULL DEFAULT true,
  FOREIGN KEY (company_id, match_id) REFERENCES bank_recon_matches (company_id, id),
  FOREIGN KEY (company_id, voucher_id) REFERENCES vouchers (company_id, id)
);
--> statement-breakpoint

CREATE UNIQUE INDEX bank_recon_entries_live_statement_key ON bank_recon_match_entries (company_id, statement_txn_id) WHERE live AND kind = 'statement';
--> statement-breakpoint

CREATE UNIQUE INDEX bank_recon_entries_live_book_key ON bank_recon_match_entries (company_id, bank_account_id, voucher_id) WHERE live AND kind = 'book';
--> statement-breakpoint

CREATE INDEX bank_recon_entries_match_idx ON bank_recon_match_entries (match_id);

--> statement-breakpoint

-- ------------------------------------------------------------------ no-DELETE guard (BKS01)

CREATE FUNCTION banking_no_delete() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  RAISE EXCEPTION '% rows are never deleted (HANDOFF section 9.10): release, void or undo instead', TG_TABLE_NAME USING ERRCODE = 'BKS01';
END $$;
--> statement-breakpoint

CREATE TRIGGER banking_documents_no_delete BEFORE DELETE ON banking_documents FOR EACH ROW EXECUTE FUNCTION banking_no_delete();
--> statement-breakpoint

CREATE TRIGGER banking_allocations_no_delete BEFORE DELETE ON banking_allocations FOR EACH ROW EXECUTE FUNCTION banking_no_delete();
--> statement-breakpoint

CREATE TRIGGER bank_recon_matches_no_delete BEFORE DELETE ON bank_recon_matches FOR EACH ROW EXECUTE FUNCTION banking_no_delete();
--> statement-breakpoint

CREATE TRIGGER bank_recon_match_entries_no_delete BEFORE DELETE ON bank_recon_match_entries FOR EACH ROW EXECUTE FUNCTION banking_no_delete();
--> statement-breakpoint

-- ------------------------------------------------------- privileges and RLS
-- 0001's default privileges grant DELETE on every new table: take it back (the trigger above holds for any role).
REVOKE DELETE ON banking_documents, banking_allocations, bank_recon_matches, bank_recon_match_entries FROM books_app;
--> statement-breakpoint

ALTER TABLE banking_documents ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint

ALTER TABLE banking_documents FORCE ROW LEVEL SECURITY;
--> statement-breakpoint

CREATE POLICY banking_documents_tenant_isolation ON banking_documents
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint

ALTER TABLE banking_allocations ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint

ALTER TABLE banking_allocations FORCE ROW LEVEL SECURITY;
--> statement-breakpoint

CREATE POLICY banking_allocations_tenant_isolation ON banking_allocations
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint

ALTER TABLE bank_recon_matches ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint

ALTER TABLE bank_recon_matches FORCE ROW LEVEL SECURITY;
--> statement-breakpoint

CREATE POLICY bank_recon_matches_tenant_isolation ON bank_recon_matches
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint

ALTER TABLE bank_recon_match_entries ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint

ALTER TABLE bank_recon_match_entries FORCE ROW LEVEL SECURITY;
--> statement-breakpoint

CREATE POLICY bank_recon_match_entries_tenant_isolation ON bank_recon_match_entries
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
