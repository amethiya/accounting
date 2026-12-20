-- 0026_expenses (T-1501): expenses foundation (M7, build step 15).
--
--   * enums for expenses and receipts (sales_tax_regime, purchase_itc_eligibility and the recurring_* enums are reused)
--   * expense_categories gains UNIQUE (company_id, id) so lines can reference a category of the same company
--   * expense_recurring_profiles (column-for-column like sales_recurring_profiles, party_id nullable),
--     expenses, expense_lines, expense_receipts
--   * guards (SQLSTATE BKS01): header immutability by status, frozen lines of a non-draft header, receipt identity
--   * REVOKE DELETE on the header, receipt and recurring tables; forced RLS on all four new tables
--
-- Money is NUMERIC(18,2), rates NUMERIC(18,4); nothing here is float (HANDOFF section 9.7).
-- Fully reversible: see 0026_expenses.down.sql.
--> statement-breakpoint

CREATE TYPE expense_status AS ENUM ('draft','posted','discarded','voided');
--> statement-breakpoint

CREATE TYPE expense_payment_mode AS ENUM ('paid','payable');
--> statement-breakpoint

CREATE TYPE expense_receipt_status AS ENUM ('queued','processing','extracted','failed');
--> statement-breakpoint

-- Composite key so expense lines can reference a category of the same company (additive; T-0301 left it out).
ALTER TABLE expense_categories ADD CONSTRAINT expense_categories_company_id_id_key UNIQUE (company_id, id);
--> statement-breakpoint

CREATE TABLE expense_recurring_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
  status recurring_status NOT NULL DEFAULT 'active',
  paused_reason recurring_pause_reason,
  party_id uuid,
  template jsonb NOT NULL CHECK (pg_column_size(template) <= 65536),   -- expenseTemplate (shared Zod), validated on write
  interval_unit recurring_unit NOT NULL,
  interval_count smallint NOT NULL CHECK (interval_count BETWEEN 1 AND 12),
  day_of_month smallint CHECK (day_of_month BETWEEN 1 AND 31),
  start_date date NOT NULL, end_date date, max_occurrences integer CHECK (max_occurrences BETWEEN 1 AND 1000),
  next_run_date date, generated_count integer NOT NULL DEFAULT 0,
  owner_user_id uuid NOT NULL REFERENCES users(id),
  last_run_at timestamptz, last_error_code text, last_error_at timestamptz,
  version integer NOT NULL DEFAULT 1,
  created_by uuid NOT NULL REFERENCES users(id), updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  FOREIGN KEY (company_id, party_id) REFERENCES parties (company_id, id),
  CHECK (end_date IS NULL OR end_date >= start_date),
  CHECK ((status = 'ended') = (next_run_date IS NULL)),
  CHECK ((status = 'paused') = (paused_reason IS NOT NULL)),
  CHECK (interval_unit = 'week' OR day_of_month IS NOT NULL)
);
--> statement-breakpoint

CREATE INDEX expense_recurring_due_idx ON expense_recurring_profiles (next_run_date) WHERE status = 'active';
--> statement-breakpoint

CREATE INDEX expense_recurring_company_idx ON expense_recurring_profiles (company_id, status, lower(name));
--> statement-breakpoint

CREATE TABLE expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  status expense_status NOT NULL DEFAULT 'draft',
  version integer NOT NULL DEFAULT 1,
  number text CHECK (number IS NULL OR length(number) <= 40),
  series_key text, series_seq bigint, financial_year_id uuid,
  date date NOT NULL,
  payment_mode expense_payment_mode NOT NULL,
  paid_from_ledger_id uuid,
  party_id uuid,
  due_date date,
  vendor_name text CHECK (vendor_name IS NULL OR length(btrim(vendor_name)) BETWEEN 1 AND 200),
  vendor_gstin text CHECK (vendor_gstin IS NULL OR vendor_gstin ~ '^[0-9]{2}[A-Z0-9]{13}$'),
  vendor_snapshot_name text,                 -- party name or typed vendor_name (D3); refreshed on draft save, frozen on posting
  vendor_snapshot_gstin text,                -- party GSTIN or typed vendor_gstin
  vendor_state_code char(2) NOT NULL,
  vendor_registered boolean NOT NULL,        -- = vendor_snapshot_gstin IS NOT NULL
  vendor_bill_number text CHECK (vendor_bill_number IS NULL OR length(btrim(vendor_bill_number)) BETWEEN 1 AND 40),
  vendor_bill_key text, vendor_bill_date date, vendor_bill_fy_id uuid,
  recipient_gstin text, recipient_state_code char(2),
  place_of_supply char(2) NOT NULL,
  tax_regime sales_tax_regime NOT NULL,
  prices_include_tax boolean NOT NULL DEFAULT true,
  round_off_enabled boolean NOT NULL DEFAULT false,
  reference text CHECK (reference IS NULL OR length(reference) <= 60),      -- payment reference: UPI / cheque / card slip
  notes text CHECK (notes IS NULL OR length(notes) <= 2000),
  gross_total numeric(18,2) NOT NULL DEFAULT 0, taxable_total numeric(18,2) NOT NULL DEFAULT 0,
  cgst_total numeric(18,2) NOT NULL DEFAULT 0, sgst_total numeric(18,2) NOT NULL DEFAULT 0,
  igst_total numeric(18,2) NOT NULL DEFAULT 0, cess_total numeric(18,2) NOT NULL DEFAULT 0,
  rcm_tax_total numeric(18,2) NOT NULL DEFAULT 0,
  itc_total numeric(18,2) NOT NULL DEFAULT 0, cost_tax_total numeric(18,2) NOT NULL DEFAULT 0,
  round_off numeric(18,2) NOT NULL DEFAULT 0, grand_total numeric(18,2) NOT NULL DEFAULT 0,
  recurring_profile_id uuid, recurring_occurrence date,
  voucher_id uuid,
  idempotency_key text, idempotency_hash char(64),
  created_by uuid NOT NULL REFERENCES users(id), updated_by uuid REFERENCES users(id),
  posted_by uuid REFERENCES users(id), posted_at timestamptz, approved_by uuid REFERENCES users(id),
  voided_by uuid REFERENCES users(id), voided_at timestamptz,
  void_reason text CHECK (void_reason IS NULL OR length(void_reason) <= 500),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  FOREIGN KEY (company_id, party_id) REFERENCES parties (company_id, id),
  FOREIGN KEY (company_id, paid_from_ledger_id) REFERENCES ledgers (company_id, id),
  FOREIGN KEY (company_id, financial_year_id) REFERENCES financial_years (company_id, id),
  FOREIGN KEY (company_id, vendor_bill_fy_id) REFERENCES financial_years (company_id, id),
  FOREIGN KEY (company_id, voucher_id) REFERENCES vouchers (company_id, id),
  FOREIGN KEY (company_id, recurring_profile_id) REFERENCES expense_recurring_profiles (company_id, id),
  CHECK (vendor_registered = (vendor_snapshot_gstin IS NOT NULL)),
  CHECK ((payment_mode = 'paid') = (paid_from_ledger_id IS NOT NULL)),
  CHECK (payment_mode <> 'payable' OR party_id IS NOT NULL),
  CHECK (due_date IS NULL OR (payment_mode = 'payable' AND due_date >= COALESCE(vendor_bill_date, date))),
  CHECK (party_id IS NULL OR (vendor_name IS NULL AND vendor_gstin IS NULL)),   -- free-text vendor only without a party; snapshot columns hold the party values
  CHECK (status <> 'posted' OR voucher_id IS NOT NULL),
  CHECK (status NOT IN ('posted','voided') OR number IS NOT NULL),
  CHECK (status <> 'discarded' OR number IS NULL),
  CHECK ((status = 'voided') = (voided_at IS NOT NULL)),
  CHECK ((vendor_bill_number IS NULL) = (vendor_bill_key IS NULL)),
  CHECK (vendor_bill_date IS NULL OR vendor_bill_date <= date),
  CHECK ((recurring_profile_id IS NULL) = (recurring_occurrence IS NULL)),
  CHECK (place_of_supply <> '99'),
  CHECK (tax_regime <> 'intra' OR igst_total = 0),
  CHECK (tax_regime <> 'inter' OR (cgst_total = 0 AND sgst_total = 0)),
  CHECK (round_off > -1 AND round_off < 1),
  CHECK (LEAST(gross_total, taxable_total, cgst_total, sgst_total, igst_total, cess_total,
               rcm_tax_total, itc_total, cost_tax_total, grand_total) >= 0),
  CHECK (itc_total + cost_tax_total = cgst_total + sgst_total + igst_total + cess_total),
  CHECK (rcm_tax_total <= cgst_total + sgst_total + igst_total + cess_total),
  CHECK (grand_total = taxable_total + cgst_total + sgst_total + igst_total + cess_total - rcm_tax_total + round_off)
);
--> statement-breakpoint

CREATE UNIQUE INDEX expenses_number_key ON expenses (company_id, financial_year_id, series_key, number) WHERE number IS NOT NULL;
--> statement-breakpoint

CREATE UNIQUE INDEX expenses_idem_key ON expenses (company_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
--> statement-breakpoint

CREATE UNIQUE INDEX expenses_vendor_bill_key ON expenses
  (company_id, COALESCE(party_id::text, 'gstin:' || vendor_snapshot_gstin), vendor_bill_fy_id, vendor_bill_key)
  WHERE status = 'posted' AND vendor_bill_key IS NOT NULL AND vendor_bill_fy_id IS NOT NULL
    AND (party_id IS NOT NULL OR vendor_snapshot_gstin IS NOT NULL);
--> statement-breakpoint

CREATE UNIQUE INDEX expenses_recurring_occurrence_key ON expenses (company_id, recurring_profile_id, recurring_occurrence) WHERE recurring_profile_id IS NOT NULL;
--> statement-breakpoint

CREATE INDEX expenses_list_idx ON expenses (company_id, date DESC, id);
--> statement-breakpoint

CREATE INDEX expenses_party_idx ON expenses (company_id, party_id, date DESC) WHERE party_id IS NOT NULL;
--> statement-breakpoint

CREATE INDEX expenses_status_idx ON expenses (company_id, status);
--> statement-breakpoint

CREATE INDEX expenses_vendor_bill_lookup ON expenses (company_id, vendor_bill_key) WHERE vendor_bill_key IS NOT NULL;
--> statement-breakpoint

CREATE TABLE expense_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL, expense_id uuid NOT NULL,
  line_no integer NOT NULL CHECK (line_no BETWEEN 1 AND 100),
  category_id uuid NOT NULL, category_name text NOT NULL, ledger_id uuid NOT NULL,
  description text CHECK (description IS NULL OR length(description) <= 500),
  sac_code text CHECK (sac_code IS NULL OR sac_code ~ '^[0-9]{4,8}$'),
  amount numeric(18,2) NOT NULL CHECK (amount > 0),
  tax_rate_id uuid, tax_rate numeric(18,4) NOT NULL DEFAULT 0, cess_rate numeric(18,4) NOT NULL DEFAULT 0,   -- applied rates
  cgst_rate numeric(18,4) NOT NULL DEFAULT 0, sgst_rate numeric(18,4) NOT NULL DEFAULT 0, igst_rate numeric(18,4) NOT NULL DEFAULT 0,
  taxable_amount numeric(18,2) NOT NULL,
  cgst_amount numeric(18,2) NOT NULL DEFAULT 0, sgst_amount numeric(18,2) NOT NULL DEFAULT 0,
  igst_amount numeric(18,2) NOT NULL DEFAULT 0, cess_amount numeric(18,2) NOT NULL DEFAULT 0,
  reverse_charge boolean NOT NULL DEFAULT false,
  itc_eligibility purchase_itc_eligibility NOT NULL DEFAULT 'eligible',
  itc_amount numeric(18,2) NOT NULL DEFAULT 0, cost_tax_amount numeric(18,2) NOT NULL DEFAULT 0,
  line_total numeric(18,2) NOT NULL,
  UNIQUE (expense_id, line_no), UNIQUE (company_id, id),
  FOREIGN KEY (company_id, expense_id) REFERENCES expenses (company_id, id),
  FOREIGN KEY (company_id, category_id) REFERENCES expense_categories (company_id, id),
  FOREIGN KEY (company_id, ledger_id) REFERENCES ledgers (company_id, id),
  FOREIGN KEY (company_id, tax_rate_id) REFERENCES tax_rates (company_id, id),
  CHECK (tax_rate_id IS NOT NULL OR (tax_rate = 0 AND cess_rate = 0 AND reverse_charge = false)),
  CHECK (LEAST(taxable_amount, cgst_amount, sgst_amount, igst_amount, cess_amount, itc_amount, cost_tax_amount, line_total) >= 0),
  CHECK (itc_amount + cost_tax_amount = cgst_amount + sgst_amount + igst_amount + cess_amount),
  CHECK (line_total = taxable_amount + cgst_amount + sgst_amount + igst_amount + cess_amount)
);
--> statement-breakpoint

CREATE INDEX expense_lines_category_idx ON expense_lines (company_id, category_id);
--> statement-breakpoint

CREATE TABLE expense_receipts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  expense_id uuid,
  storage_key text NOT NULL UNIQUE,
  file_name text NOT NULL CHECK (length(file_name) BETWEEN 1 AND 200),
  content_type text NOT NULL CHECK (content_type IN ('application/pdf','image/jpeg','image/png','image/webp')),
  size_bytes integer NOT NULL CHECK (size_bytes > 0),
  sha256 char(64) NOT NULL,
  status expense_receipt_status NOT NULL DEFAULT 'queued',
  extraction jsonb, error_code text, attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  processed_at timestamptz,
  uploaded_by uuid NOT NULL REFERENCES users(id), created_at timestamptz NOT NULL DEFAULT now(),
  linked_by uuid REFERENCES users(id), linked_at timestamptz,
  deleted_by uuid REFERENCES users(id), deleted_at timestamptz,
  UNIQUE (company_id, id),
  FOREIGN KEY (company_id, expense_id) REFERENCES expenses (company_id, id),
  CHECK ((deleted_at IS NULL) = (deleted_by IS NULL)),
  CHECK ((expense_id IS NULL) = (linked_at IS NULL)),
  CHECK (status <> 'extracted' OR extraction IS NOT NULL),
  CHECK (status <> 'failed' OR error_code IS NOT NULL)
);
--> statement-breakpoint

CREATE UNIQUE INDEX expense_receipts_live_sha ON expense_receipts (company_id, sha256) WHERE deleted_at IS NULL;
--> statement-breakpoint

CREATE INDEX expense_receipts_expense_idx ON expense_receipts (company_id, expense_id) WHERE deleted_at IS NULL AND expense_id IS NOT NULL;
--> statement-breakpoint

CREATE INDEX expense_receipts_inbox_idx ON expense_receipts (company_id, created_at DESC) WHERE deleted_at IS NULL AND expense_id IS NULL;
--> statement-breakpoint

CREATE INDEX expense_receipts_pending_idx ON expense_receipts (status, created_at) WHERE status IN ('queued','processing') AND deleted_at IS NULL;
--> statement-breakpoint

-- ------------------------------------------------------------------ guards (BKS01)

-- expenses: identity and numbering are write-once; a posted expense can only be voided; voided and discarded are final.
--> statement-breakpoint

CREATE FUNCTION expenses_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  v_status_cols text[] := ARRAY['status','version','updated_by','updated_at','voided_by','voided_at','void_reason'];
BEGIN
  IF TG_OP = 'INSERT' THEN
    RETURN NEW;
  END IF;
  IF NEW.id <> OLD.id OR NEW.company_id <> OLD.company_id THEN
    RAISE EXCEPTION 'id and company_id of an expense never change' USING ERRCODE = 'BKS01';
  END IF;
  IF NEW.version < OLD.version THEN
    RAISE EXCEPTION 'expense version cannot decrease' USING ERRCODE = 'BKS01';
  END IF;
  IF OLD.number IS NOT NULL AND NEW.number IS DISTINCT FROM OLD.number THEN
    RAISE EXCEPTION 'an expense number never changes once set' USING ERRCODE = 'BKS01';
  END IF;
  IF OLD.series_key IS NOT NULL AND NEW.series_key IS DISTINCT FROM OLD.series_key THEN
    RAISE EXCEPTION 'series_key never changes once set' USING ERRCODE = 'BKS01';
  END IF;
  IF OLD.series_seq IS NOT NULL AND NEW.series_seq IS DISTINCT FROM OLD.series_seq THEN
    RAISE EXCEPTION 'series_seq never changes once set' USING ERRCODE = 'BKS01';
  END IF;
  IF OLD.financial_year_id IS NOT NULL AND NEW.financial_year_id IS DISTINCT FROM OLD.financial_year_id THEN
    RAISE EXCEPTION 'financial_year_id never changes once set' USING ERRCODE = 'BKS01';
  END IF;
  IF OLD.status IN ('voided', 'discarded') THEN
    RAISE EXCEPTION 'a % expense is final', OLD.status USING ERRCODE = 'BKS01';
  END IF;
  IF OLD.status = 'posted' THEN
    IF NEW.status = 'voided' THEN
      IF (to_jsonb(NEW) - v_status_cols) IS DISTINCT FROM (to_jsonb(OLD) - v_status_cols) THEN
        RAISE EXCEPTION 'a posted expense can only be voided, not edited' USING ERRCODE = 'BKS01';
      END IF;
    ELSE
      RAISE EXCEPTION 'a posted expense can only be voided' USING ERRCODE = 'BKS01';
    END IF;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint

CREATE TRIGGER expenses_guard BEFORE INSERT OR UPDATE ON expenses
  FOR EACH ROW EXECUTE FUNCTION expenses_guard();
--> statement-breakpoint

-- Lines are writable only while their header is a draft.
CREATE FUNCTION expense_lines_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  v_company uuid;
  v_header uuid;
  v_status expense_status;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_company := OLD.company_id; v_header := OLD.expense_id;
  ELSE
    v_company := NEW.company_id; v_header := NEW.expense_id;
  END IF;
  SELECT status INTO v_status FROM expenses WHERE company_id = v_company AND id = v_header;
  IF v_status IS DISTINCT FROM 'draft' THEN
    RAISE EXCEPTION 'lines of a non-draft expense are frozen' USING ERRCODE = 'BKS01';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint

CREATE TRIGGER expense_lines_guard BEFORE INSERT OR UPDATE OR DELETE ON expense_lines
  FOR EACH ROW EXECUTE FUNCTION expense_lines_guard();
--> statement-breakpoint

-- Receipts: file identity is write-once; the link may be made (NULL to a value) and undone (value to NULL) only
-- while the expense is a draft; the soft-delete stamp is set once and a deleted row is final.
CREATE FUNCTION expense_receipts_guard() RETURNS trigger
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
--> statement-breakpoint

CREATE TRIGGER expense_receipts_guard BEFORE UPDATE ON expense_receipts
  FOR EACH ROW EXECUTE FUNCTION expense_receipts_guard();
--> statement-breakpoint

-- --------------------------------------------------------- privileges and RLS
-- 0001's default privileges grant DELETE on every new table: take it back where history must stay.
REVOKE DELETE ON expenses, expense_receipts, expense_recurring_profiles FROM books_app;
--> statement-breakpoint

ALTER TABLE expense_recurring_profiles ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint

ALTER TABLE expense_recurring_profiles FORCE ROW LEVEL SECURITY;
--> statement-breakpoint

CREATE POLICY expense_recurring_profiles_tenant_isolation ON expense_recurring_profiles
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint

ALTER TABLE expenses ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint

ALTER TABLE expenses FORCE ROW LEVEL SECURITY;
--> statement-breakpoint

CREATE POLICY expenses_tenant_isolation ON expenses
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint

ALTER TABLE expense_lines ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint

ALTER TABLE expense_lines FORCE ROW LEVEL SECURITY;
--> statement-breakpoint

CREATE POLICY expense_lines_tenant_isolation ON expense_lines
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint

ALTER TABLE expense_receipts ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint

ALTER TABLE expense_receipts FORCE ROW LEVEL SECURITY;
--> statement-breakpoint

CREATE POLICY expense_receipts_tenant_isolation ON expense_receipts
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
