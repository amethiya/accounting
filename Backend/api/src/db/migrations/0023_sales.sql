-- 0023_sales (T-1301): sales foundation (M5, build step 13).
--
--   * stock_movement_kind gains sale_out, challan_out, sales_return_in (enum values cannot be dropped, see the down file)
--   * enums for sales documents, recurring profiles and credit notes
--   * parties.credit_limit (D10); composite UNIQUE (company_id, id) on parties and tax_rates (FK targets)
--   * accounting_ledger_defaults (D7), sales_recurring_profiles, sales_documents, sales_document_lines (D1)
--   * guards (SQLSTATE BKS01): header immutability by status, frozen lines of a non-draft header
--   * REVOKE DELETE on the document and profile headers; forced RLS on all four new tables
--
-- Money is NUMERIC(18,2), rates and quantities NUMERIC(18,4); nothing here is float (HANDOFF section 9.7).
-- PG16: ADD VALUE is allowed inside the migration transaction as long as the new values are not used in it.
-- Reversible except the enum values: see 0023_sales.down.sql.

ALTER TYPE stock_movement_kind ADD VALUE IF NOT EXISTS 'sale_out';
--> statement-breakpoint

ALTER TYPE stock_movement_kind ADD VALUE IF NOT EXISTS 'challan_out';
--> statement-breakpoint

ALTER TYPE stock_movement_kind ADD VALUE IF NOT EXISTS 'sales_return_in';
--> statement-breakpoint

CREATE TYPE sales_doc_type AS ENUM ('quotation','sales_order','delivery_challan','sales_invoice','credit_note');
--> statement-breakpoint

CREATE TYPE sales_doc_status AS ENUM ('draft','issued','posted','discarded','voided');
--> statement-breakpoint

CREATE TYPE sales_tax_regime AS ENUM ('intra','inter');
--> statement-breakpoint

CREATE TYPE sales_line_kind AS ENUM ('quantity','value');
--> statement-breakpoint

CREATE TYPE sales_discount_kind AS ENUM ('percent','amount');
--> statement-breakpoint

CREATE TYPE quotation_outcome AS ENUM ('open','accepted','declined');
--> statement-breakpoint

CREATE TYPE credit_note_kind AS ENUM ('return','adjustment');
--> statement-breakpoint

CREATE TYPE recurring_status AS ENUM ('active','paused','ended');
--> statement-breakpoint

CREATE TYPE recurring_unit AS ENUM ('week','month','year');
--> statement-breakpoint

CREATE TYPE recurring_pause_reason AS ENUM ('manual','owner_no_access','generation_failed');
--> statement-breakpoint

ALTER TABLE parties ADD CONSTRAINT parties_company_id_id_key UNIQUE (company_id, id);
--> statement-breakpoint

ALTER TABLE tax_rates ADD CONSTRAINT tax_rates_company_id_id_key UNIQUE (company_id, id);
--> statement-breakpoint

ALTER TABLE parties ADD COLUMN credit_limit numeric(18,2) CHECK (credit_limit IS NULL OR credit_limit >= 0);
--> statement-breakpoint

CREATE TABLE accounting_ledger_defaults (
  company_id uuid NOT NULL REFERENCES companies(id),
  key text NOT NULL CHECK (key ~ '^[a-z][a-z_]{1,40}$'),
  ledger_id uuid NOT NULL,
  updated_by uuid REFERENCES users(id), updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, key),
  FOREIGN KEY (company_id, ledger_id) REFERENCES ledgers (company_id, id)
);
--> statement-breakpoint

CREATE TABLE sales_recurring_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
  status recurring_status NOT NULL DEFAULT 'active',
  paused_reason recurring_pause_reason,
  customer_id uuid NOT NULL,
  template jsonb NOT NULL CHECK (pg_column_size(template) <= 65536),   -- salesInvoiceTemplate (shared Zod), validated on write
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
  FOREIGN KEY (company_id, customer_id) REFERENCES parties (company_id, id),
  CHECK (end_date IS NULL OR end_date >= start_date),
  CHECK ((status = 'ended') = (next_run_date IS NULL)),
  CHECK ((status = 'paused') = (paused_reason IS NOT NULL)),
  CHECK (interval_unit = 'week' OR day_of_month IS NOT NULL)
);
--> statement-breakpoint

CREATE INDEX sales_recurring_due_idx ON sales_recurring_profiles (next_run_date) WHERE status = 'active';
--> statement-breakpoint

CREATE INDEX sales_recurring_company_idx ON sales_recurring_profiles (company_id, status, lower(name));
--> statement-breakpoint

CREATE TABLE sales_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  doc_type sales_doc_type NOT NULL,
  status sales_doc_status NOT NULL DEFAULT 'draft',
  version integer NOT NULL DEFAULT 1,
  number text CHECK (number IS NULL OR length(number) <= 40),
  series_key text, series_seq bigint, financial_year_id uuid,
  date date NOT NULL, due_date date, valid_until date,
  customer_id uuid NOT NULL,
  customer_name text NOT NULL, customer_gstin text, customer_state_code char(2) NOT NULL,
  billing_address text CHECK (billing_address IS NULL OR length(billing_address) <= 500),
  ship_to_name text CHECK (ship_to_name IS NULL OR length(ship_to_name) <= 200),
  ship_to_address text CHECK (ship_to_address IS NULL OR length(ship_to_address) <= 500),
  ship_to_state_code char(2),
  place_of_supply char(2) NOT NULL,
  supplier_state_code char(2), supplier_gstin text,
  tax_regime sales_tax_regime NOT NULL,
  prices_include_tax boolean NOT NULL DEFAULT false,
  sales_ledger_id uuid,
  godown_id uuid,
  customer_reference text CHECK (customer_reference IS NULL OR length(customer_reference) <= 60),
  customer_reference_date date,
  notes text CHECK (notes IS NULL OR length(notes) <= 2000),
  terms text CHECK (terms IS NULL OR length(terms) <= 2000),
  gross_total numeric(18,2) NOT NULL DEFAULT 0, discount_total numeric(18,2) NOT NULL DEFAULT 0,
  taxable_total numeric(18,2) NOT NULL DEFAULT 0,
  cgst_total numeric(18,2) NOT NULL DEFAULT 0, sgst_total numeric(18,2) NOT NULL DEFAULT 0,
  igst_total numeric(18,2) NOT NULL DEFAULT 0, cess_total numeric(18,2) NOT NULL DEFAULT 0,
  round_off numeric(18,2) NOT NULL DEFAULT 0, grand_total numeric(18,2) NOT NULL DEFAULT 0,
  quotation_outcome quotation_outcome,
  closed_at timestamptz, closed_by uuid REFERENCES users(id), close_reason text CHECK (close_reason IS NULL OR length(close_reason) <= 500),
  credit_note_kind credit_note_kind, original_invoice_id uuid,
  reason text CHECK (reason IS NULL OR length(reason) <= 500),
  recurring_profile_id uuid, recurring_occurrence date,
  copied_from_id uuid,
  voucher_id uuid,
  idempotency_key text, idempotency_hash char(64),
  created_by uuid NOT NULL REFERENCES users(id), updated_by uuid REFERENCES users(id),
  issued_by uuid REFERENCES users(id), issued_at timestamptz,          -- issued or posted
  approved_by uuid REFERENCES users(id),
  voided_by uuid REFERENCES users(id), voided_at timestamptz, void_reason text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  FOREIGN KEY (company_id, customer_id) REFERENCES parties (company_id, id),
  FOREIGN KEY (company_id, sales_ledger_id) REFERENCES ledgers (company_id, id),
  FOREIGN KEY (company_id, godown_id) REFERENCES godowns (company_id, id),
  FOREIGN KEY (company_id, financial_year_id) REFERENCES financial_years (company_id, id),
  FOREIGN KEY (company_id, voucher_id) REFERENCES vouchers (company_id, id),
  FOREIGN KEY (company_id, original_invoice_id) REFERENCES sales_documents (company_id, id),
  FOREIGN KEY (company_id, copied_from_id) REFERENCES sales_documents (company_id, id),
  FOREIGN KEY (company_id, recurring_profile_id) REFERENCES sales_recurring_profiles (company_id, id),
  CHECK (status <> 'posted' OR (doc_type IN ('sales_invoice','credit_note') AND voucher_id IS NOT NULL)),
  CHECK (status <> 'issued' OR doc_type IN ('quotation','sales_order','delivery_challan')),
  CHECK (status NOT IN ('issued','posted','voided') OR number IS NOT NULL),
  CHECK (status <> 'discarded' OR number IS NULL),
  CHECK ((status = 'voided') = (voided_at IS NOT NULL)),
  CHECK ((doc_type = 'credit_note') = (original_invoice_id IS NOT NULL AND credit_note_kind IS NOT NULL)),
  CHECK ((doc_type IN ('sales_invoice','credit_note')) = (sales_ledger_id IS NOT NULL)),
  CHECK (quotation_outcome IS NULL OR doc_type = 'quotation'),
  CHECK (valid_until IS NULL OR doc_type = 'quotation'),
  CHECK (due_date IS NULL OR doc_type = 'sales_invoice'),
  CHECK (closed_at IS NULL OR doc_type = 'sales_order'),
  CHECK (recurring_profile_id IS NULL OR doc_type = 'sales_invoice'),
  CHECK ((recurring_profile_id IS NULL) = (recurring_occurrence IS NULL)),
  CHECK (place_of_supply <> '99'),
  CHECK (tax_regime <> 'intra' OR igst_total = 0),
  CHECK (tax_regime <> 'inter' OR (cgst_total = 0 AND sgst_total = 0)),
  CHECK (round_off > -1 AND round_off < 1),
  CHECK (LEAST(gross_total, discount_total, taxable_total, cgst_total, sgst_total, igst_total, cess_total, grand_total) >= 0),
  CHECK (grand_total = taxable_total + cgst_total + sgst_total + igst_total + cess_total + round_off)
);
--> statement-breakpoint

CREATE UNIQUE INDEX sales_documents_number_key ON sales_documents (company_id, financial_year_id, series_key, number) WHERE number IS NOT NULL;
--> statement-breakpoint

CREATE UNIQUE INDEX sales_documents_idem_key ON sales_documents (company_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
--> statement-breakpoint

CREATE UNIQUE INDEX sales_documents_recurring_key ON sales_documents (recurring_profile_id, recurring_occurrence) WHERE recurring_profile_id IS NOT NULL;
--> statement-breakpoint

CREATE INDEX sales_documents_list_idx ON sales_documents (company_id, doc_type, date DESC, id);
--> statement-breakpoint

CREATE INDEX sales_documents_customer_idx ON sales_documents (company_id, customer_id, doc_type, date DESC);
--> statement-breakpoint

CREATE INDEX sales_documents_status_idx ON sales_documents (company_id, doc_type, status);
--> statement-breakpoint

CREATE INDEX sales_documents_original_idx ON sales_documents (company_id, original_invoice_id) WHERE original_invoice_id IS NOT NULL;
--> statement-breakpoint

CREATE TABLE sales_document_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL, document_id uuid NOT NULL,
  line_no integer NOT NULL CHECK (line_no BETWEEN 1 AND 500),
  line_kind sales_line_kind NOT NULL DEFAULT 'quantity',
  item_id uuid NOT NULL, item_name text NOT NULL, item_type item_type NOT NULL,
  description text CHECK (description IS NULL OR length(description) <= 500),
  hsn_code text CHECK (hsn_code IS NULL OR hsn_code ~ '^[0-9]{4,8}$'),
  unit text NOT NULL,
  godown_id uuid,
  quantity numeric(18,4) CHECK (quantity IS NULL OR quantity > 0),
  rate numeric(18,4) CHECK (rate IS NULL OR rate >= 0),
  discount_kind sales_discount_kind, discount_value numeric(18,4) CHECK (discount_value IS NULL OR discount_value >= 0),
  gross_amount numeric(18,2) NOT NULL, discount_amount numeric(18,2) NOT NULL DEFAULT 0, taxable_amount numeric(18,2) NOT NULL,
  tax_rate_id uuid NOT NULL, tax_rate numeric(18,4) NOT NULL, cess_rate numeric(18,4) NOT NULL DEFAULT 0,
  cgst_rate numeric(18,4) NOT NULL DEFAULT 0, sgst_rate numeric(18,4) NOT NULL DEFAULT 0, igst_rate numeric(18,4) NOT NULL DEFAULT 0,
  cgst_amount numeric(18,2) NOT NULL DEFAULT 0, sgst_amount numeric(18,2) NOT NULL DEFAULT 0,
  igst_amount numeric(18,2) NOT NULL DEFAULT 0, cess_amount numeric(18,2) NOT NULL DEFAULT 0,
  line_total numeric(18,2) NOT NULL,
  source_document_id uuid, source_line_id uuid,
  UNIQUE (document_id, line_no), UNIQUE (company_id, id),
  FOREIGN KEY (company_id, document_id) REFERENCES sales_documents (company_id, id),
  FOREIGN KEY (company_id, item_id) REFERENCES items (company_id, id),
  FOREIGN KEY (company_id, tax_rate_id) REFERENCES tax_rates (company_id, id),
  FOREIGN KEY (company_id, godown_id) REFERENCES godowns (company_id, id),
  FOREIGN KEY (company_id, source_document_id) REFERENCES sales_documents (company_id, id),
  FOREIGN KEY (company_id, source_line_id) REFERENCES sales_document_lines (company_id, id),
  CHECK ((line_kind = 'quantity') = (quantity IS NOT NULL AND rate IS NOT NULL)),
  CHECK ((discount_kind IS NULL) = (discount_value IS NULL)),
  CHECK (discount_kind <> 'percent' OR discount_value <= 100),
  CHECK (line_kind = 'quantity' OR discount_kind IS NULL),
  CHECK ((source_line_id IS NULL) = (source_document_id IS NULL)),
  CHECK (LEAST(gross_amount, discount_amount, taxable_amount, cgst_amount, sgst_amount, igst_amount, cess_amount, line_total) >= 0),
  CHECK (discount_amount <= gross_amount),
  CHECK (line_total = taxable_amount + cgst_amount + sgst_amount + igst_amount + cess_amount)
);
--> statement-breakpoint

CREATE INDEX sales_lines_source_idx ON sales_document_lines (company_id, source_line_id) WHERE source_line_id IS NOT NULL;
--> statement-breakpoint

CREATE INDEX sales_lines_item_idx ON sales_document_lines (company_id, item_id);
--> statement-breakpoint

-- ------------------------------------------------------------------ guards (BKS01)

-- sales_documents: identity and numbering are write-once; issued/posted documents are frozen (a non-posting
-- issued document may still take its outcome / close stamp); voided and discarded documents are final.
CREATE FUNCTION sales_documents_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  v_status_cols text[] := ARRAY['status','version','updated_by','updated_at','voided_by','voided_at','void_reason'];
  v_issued_cols text[] := ARRAY['quotation_outcome','closed_at','closed_by','close_reason','version','updated_by','updated_at'];
BEGIN
  IF TG_OP = 'INSERT' THEN
    RETURN NEW;
  END IF;
  IF NEW.id <> OLD.id OR NEW.company_id <> OLD.company_id OR NEW.doc_type <> OLD.doc_type THEN
    RAISE EXCEPTION 'id, company_id and doc_type of a sales document never change' USING ERRCODE = 'BKS01';
  END IF;
  IF NEW.version < OLD.version THEN
    RAISE EXCEPTION 'sales document version cannot decrease' USING ERRCODE = 'BKS01';
  END IF;
  IF OLD.number IS NOT NULL AND NEW.number IS DISTINCT FROM OLD.number THEN
    RAISE EXCEPTION 'a document number never changes once set' USING ERRCODE = 'BKS01';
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
    RAISE EXCEPTION 'a % sales document is final', OLD.status USING ERRCODE = 'BKS01';
  END IF;
  IF OLD.status IN ('issued', 'posted') THEN
    IF NEW.status = 'voided' THEN
      IF (to_jsonb(NEW) - v_status_cols) IS DISTINCT FROM (to_jsonb(OLD) - v_status_cols) THEN
        RAISE EXCEPTION 'a % document can only be voided, not edited', OLD.status USING ERRCODE = 'BKS01';
      END IF;
    ELSIF NEW.status = OLD.status AND OLD.status = 'issued' THEN
      IF (to_jsonb(NEW) - v_issued_cols) IS DISTINCT FROM (to_jsonb(OLD) - v_issued_cols) THEN
        RAISE EXCEPTION 'an issued document cannot be edited, only closed or given an outcome' USING ERRCODE = 'BKS01';
      END IF;
    ELSE
      RAISE EXCEPTION 'a % document can only be voided', OLD.status USING ERRCODE = 'BKS01';
    END IF;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint

CREATE TRIGGER sales_documents_guard BEFORE INSERT OR UPDATE ON sales_documents
  FOR EACH ROW EXECUTE FUNCTION sales_documents_guard();
--> statement-breakpoint

-- Lines are writable only while their header is a draft.
CREATE FUNCTION sales_lines_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  v_company uuid;
  v_header uuid;
  v_status sales_doc_status;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_company := OLD.company_id; v_header := OLD.document_id;
  ELSE
    v_company := NEW.company_id; v_header := NEW.document_id;
  END IF;
  SELECT status INTO v_status FROM sales_documents WHERE company_id = v_company AND id = v_header;
  IF v_status IS DISTINCT FROM 'draft' THEN
    RAISE EXCEPTION 'lines of a non-draft sales document are frozen' USING ERRCODE = 'BKS01';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint

CREATE TRIGGER sales_document_lines_guard BEFORE INSERT OR UPDATE OR DELETE ON sales_document_lines
  FOR EACH ROW EXECUTE FUNCTION sales_lines_guard();
--> statement-breakpoint

-- --------------------------------------------------------- privileges and RLS
-- 0001's default privileges grant DELETE on every new table: take it back where history must stay.
REVOKE DELETE ON sales_documents, sales_recurring_profiles FROM books_app;
--> statement-breakpoint

ALTER TABLE sales_documents ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint

ALTER TABLE sales_documents FORCE ROW LEVEL SECURITY;
--> statement-breakpoint

CREATE POLICY sales_documents_tenant_isolation ON sales_documents
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint

ALTER TABLE sales_document_lines ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint

ALTER TABLE sales_document_lines FORCE ROW LEVEL SECURITY;
--> statement-breakpoint

CREATE POLICY sales_document_lines_tenant_isolation ON sales_document_lines
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint

ALTER TABLE accounting_ledger_defaults ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint

ALTER TABLE accounting_ledger_defaults FORCE ROW LEVEL SECURITY;
--> statement-breakpoint

CREATE POLICY accounting_ledger_defaults_tenant_isolation ON accounting_ledger_defaults
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint

ALTER TABLE sales_recurring_profiles ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint

ALTER TABLE sales_recurring_profiles FORCE ROW LEVEL SECURITY;
--> statement-breakpoint

CREATE POLICY sales_recurring_profiles_tenant_isolation ON sales_recurring_profiles
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
