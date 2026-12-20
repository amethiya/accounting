-- 0025_purchase (T-1401): purchase foundation (M6, build step 14).
--
--   * stock_movement_kind gains purchase_in, purchase_return_out (enum values cannot be dropped, see the down file)
--   * enums for purchase documents, ITC eligibility and debit notes (sales_tax_regime, sales_line_kind,
--     sales_discount_kind are reused from 0023)
--   * purchase_documents (one table for purchase orders, bills and debit notes), purchase_document_lines,
--     purchase_attachments
--   * guards (SQLSTATE BKS01): header immutability by status, frozen lines of a non-draft header, attachments
--     are append-only apart from one soft delete
--   * REVOKE DELETE on the header and attachment tables; forced RLS on all three new tables
--
-- Money is NUMERIC(18,2), rates and quantities NUMERIC(18,4); nothing here is float (HANDOFF section 9.7).
-- PG16: ADD VALUE is allowed inside the migration transaction as long as the new values are not used in it.
-- Reversible except the enum values: see 0025_purchase.down.sql.

ALTER TYPE stock_movement_kind ADD VALUE IF NOT EXISTS 'purchase_in';
--> statement-breakpoint

ALTER TYPE stock_movement_kind ADD VALUE IF NOT EXISTS 'purchase_return_out';
--> statement-breakpoint

CREATE TYPE purchase_doc_type AS ENUM ('purchase_order','purchase_bill','debit_note');
--> statement-breakpoint

CREATE TYPE purchase_doc_status AS ENUM ('draft','issued','posted','discarded','voided');
--> statement-breakpoint

CREATE TYPE purchase_itc_eligibility AS ENUM ('eligible','ineligible','reversal');
--> statement-breakpoint

CREATE TYPE debit_note_kind AS ENUM ('return','adjustment');
--> statement-breakpoint

-- reuse sales_tax_regime, sales_line_kind, sales_discount_kind from 0023

CREATE TABLE purchase_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  doc_type purchase_doc_type NOT NULL,
  status purchase_doc_status NOT NULL DEFAULT 'draft',
  version integer NOT NULL DEFAULT 1,
  number text CHECK (number IS NULL OR length(number) <= 40),
  series_key text, series_seq bigint, financial_year_id uuid,
  date date NOT NULL, due_date date, expected_date date,
  supplier_id uuid NOT NULL,
  supplier_name text NOT NULL, supplier_gstin text, supplier_state_code char(2) NOT NULL,
  supplier_address text CHECK (supplier_address IS NULL OR length(supplier_address) <= 500),
  supplier_bill_number text CHECK (supplier_bill_number IS NULL OR length(btrim(supplier_bill_number)) BETWEEN 1 AND 40),
  supplier_bill_key text, supplier_bill_date date, supplier_bill_fy_id uuid,
  supplier_bill_total numeric(18,2) CHECK (supplier_bill_total IS NULL OR supplier_bill_total >= 0),
  recipient_gstin text, recipient_state_code char(2),
  place_of_supply char(2) NOT NULL,
  tax_regime sales_tax_regime NOT NULL,
  prices_include_tax boolean NOT NULL DEFAULT false,
  round_off_enabled boolean NOT NULL DEFAULT true,
  purchase_ledger_id uuid,
  godown_id uuid,
  supplier_reference text CHECK (supplier_reference IS NULL OR length(supplier_reference) <= 60),
  notes text CHECK (notes IS NULL OR length(notes) <= 2000),
  terms text CHECK (terms IS NULL OR length(terms) <= 2000),
  gross_total numeric(18,2) NOT NULL DEFAULT 0, discount_total numeric(18,2) NOT NULL DEFAULT 0,
  taxable_total numeric(18,2) NOT NULL DEFAULT 0,
  cgst_total numeric(18,2) NOT NULL DEFAULT 0, sgst_total numeric(18,2) NOT NULL DEFAULT 0,
  igst_total numeric(18,2) NOT NULL DEFAULT 0, cess_total numeric(18,2) NOT NULL DEFAULT 0,
  rcm_tax_total numeric(18,2) NOT NULL DEFAULT 0,
  itc_total numeric(18,2) NOT NULL DEFAULT 0, cost_tax_total numeric(18,2) NOT NULL DEFAULT 0,
  round_off numeric(18,2) NOT NULL DEFAULT 0, grand_total numeric(18,2) NOT NULL DEFAULT 0,
  closed_at timestamptz, closed_by uuid REFERENCES users(id),
  close_reason text CHECK (close_reason IS NULL OR length(close_reason) <= 500),
  debit_note_kind debit_note_kind, original_bill_id uuid,
  reason text CHECK (reason IS NULL OR length(reason) <= 500),
  voucher_id uuid,
  idempotency_key text, idempotency_hash char(64),
  created_by uuid NOT NULL REFERENCES users(id), updated_by uuid REFERENCES users(id),
  issued_by uuid REFERENCES users(id), issued_at timestamptz,          -- issued or posted
  approved_by uuid REFERENCES users(id),
  voided_by uuid REFERENCES users(id), voided_at timestamptz, void_reason text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  FOREIGN KEY (company_id, supplier_id) REFERENCES parties (company_id, id),
  FOREIGN KEY (company_id, purchase_ledger_id) REFERENCES ledgers (company_id, id),
  FOREIGN KEY (company_id, godown_id) REFERENCES godowns (company_id, id),
  FOREIGN KEY (company_id, financial_year_id) REFERENCES financial_years (company_id, id),
  FOREIGN KEY (company_id, supplier_bill_fy_id) REFERENCES financial_years (company_id, id),
  FOREIGN KEY (company_id, voucher_id) REFERENCES vouchers (company_id, id),
  FOREIGN KEY (company_id, original_bill_id) REFERENCES purchase_documents (company_id, id),
  CHECK (status <> 'posted' OR (doc_type IN ('purchase_bill','debit_note') AND voucher_id IS NOT NULL)),
  CHECK (status <> 'issued' OR doc_type = 'purchase_order'),
  CHECK (status NOT IN ('issued','posted','voided') OR number IS NOT NULL),
  CHECK (status <> 'discarded' OR number IS NULL),
  CHECK ((status = 'voided') = (voided_at IS NOT NULL)),
  CHECK ((doc_type = 'debit_note') = (original_bill_id IS NOT NULL AND debit_note_kind IS NOT NULL)),
  CHECK ((doc_type IN ('purchase_bill','debit_note')) = (purchase_ledger_id IS NOT NULL)),
  CHECK (supplier_bill_number IS NULL OR doc_type = 'purchase_bill'),
  CHECK ((supplier_bill_number IS NULL) = (supplier_bill_key IS NULL)),
  CHECK (status <> 'posted' OR doc_type <> 'purchase_bill' OR (supplier_bill_number IS NOT NULL AND supplier_bill_date IS NOT NULL)),
  CHECK (supplier_bill_date IS NULL OR supplier_bill_date <= date),
  CHECK (due_date IS NULL OR doc_type = 'purchase_bill'),
  CHECK (expected_date IS NULL OR doc_type = 'purchase_order'),
  CHECK (closed_at IS NULL OR doc_type = 'purchase_order'),
  CHECK (place_of_supply <> '99'),
  CHECK (tax_regime <> 'intra' OR igst_total = 0),
  CHECK (tax_regime <> 'inter' OR (cgst_total = 0 AND sgst_total = 0)),
  CHECK (round_off > -1 AND round_off < 1),
  CHECK (LEAST(gross_total, discount_total, taxable_total, cgst_total, sgst_total, igst_total, cess_total,
               rcm_tax_total, itc_total, cost_tax_total, grand_total) >= 0),
  CHECK (itc_total + cost_tax_total = cgst_total + sgst_total + igst_total + cess_total),
  CHECK (rcm_tax_total <= cgst_total + sgst_total + igst_total + cess_total),
  CHECK (grand_total = taxable_total + cgst_total + sgst_total + igst_total + cess_total - rcm_tax_total + round_off)
);
--> statement-breakpoint

CREATE UNIQUE INDEX purchase_documents_number_key ON purchase_documents (company_id, financial_year_id, series_key, number) WHERE number IS NOT NULL;
--> statement-breakpoint

CREATE UNIQUE INDEX purchase_documents_idem_key ON purchase_documents (company_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
--> statement-breakpoint

CREATE UNIQUE INDEX purchase_documents_supplier_bill_key ON purchase_documents (company_id, supplier_id, supplier_bill_fy_id, supplier_bill_key)
  WHERE doc_type = 'purchase_bill' AND status = 'posted' AND supplier_bill_fy_id IS NOT NULL;
--> statement-breakpoint

CREATE INDEX purchase_documents_supplier_bill_lookup ON purchase_documents (company_id, supplier_id, supplier_bill_key) WHERE supplier_bill_key IS NOT NULL;
--> statement-breakpoint

CREATE INDEX purchase_documents_list_idx ON purchase_documents (company_id, doc_type, date DESC, id);
--> statement-breakpoint

CREATE INDEX purchase_documents_supplier_idx ON purchase_documents (company_id, supplier_id, doc_type, date DESC);
--> statement-breakpoint

CREATE INDEX purchase_documents_status_idx ON purchase_documents (company_id, doc_type, status);
--> statement-breakpoint

CREATE INDEX purchase_documents_original_idx ON purchase_documents (company_id, original_bill_id) WHERE original_bill_id IS NOT NULL;
--> statement-breakpoint

CREATE TABLE purchase_document_lines (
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
  tax_rate_id uuid NOT NULL, tax_rate numeric(18,4) NOT NULL, cess_rate numeric(18,4) NOT NULL DEFAULT 0,  -- applied rates (D5)
  cgst_rate numeric(18,4) NOT NULL DEFAULT 0, sgst_rate numeric(18,4) NOT NULL DEFAULT 0, igst_rate numeric(18,4) NOT NULL DEFAULT 0,
  cgst_amount numeric(18,2) NOT NULL DEFAULT 0, sgst_amount numeric(18,2) NOT NULL DEFAULT 0,
  igst_amount numeric(18,2) NOT NULL DEFAULT 0, cess_amount numeric(18,2) NOT NULL DEFAULT 0,
  reverse_charge boolean NOT NULL DEFAULT false,
  itc_eligibility purchase_itc_eligibility NOT NULL DEFAULT 'eligible',
  itc_amount numeric(18,2) NOT NULL DEFAULT 0, cost_tax_amount numeric(18,2) NOT NULL DEFAULT 0,
  stock_unit_cost numeric(18,4),
  line_total numeric(18,2) NOT NULL,          -- taxable + all tax (document value of the line)
  source_document_id uuid, source_line_id uuid,
  UNIQUE (document_id, line_no), UNIQUE (company_id, id),
  FOREIGN KEY (company_id, document_id) REFERENCES purchase_documents (company_id, id),
  FOREIGN KEY (company_id, item_id) REFERENCES items (company_id, id),
  FOREIGN KEY (company_id, tax_rate_id) REFERENCES tax_rates (company_id, id),
  FOREIGN KEY (company_id, godown_id) REFERENCES godowns (company_id, id),
  FOREIGN KEY (company_id, source_document_id) REFERENCES purchase_documents (company_id, id),
  FOREIGN KEY (company_id, source_line_id) REFERENCES purchase_document_lines (company_id, id),
  CHECK ((line_kind = 'quantity') = (quantity IS NOT NULL AND rate IS NOT NULL)),
  CHECK ((discount_kind IS NULL) = (discount_value IS NULL)),
  CHECK (discount_kind <> 'percent' OR discount_value <= 100),
  CHECK (line_kind = 'quantity' OR discount_kind IS NULL),
  CHECK ((source_line_id IS NULL) = (source_document_id IS NULL)),
  CHECK (LEAST(gross_amount, discount_amount, taxable_amount, cgst_amount, sgst_amount, igst_amount, cess_amount,
               itc_amount, cost_tax_amount, line_total) >= 0),
  CHECK (discount_amount <= gross_amount),
  CHECK (itc_amount + cost_tax_amount = cgst_amount + sgst_amount + igst_amount + cess_amount),
  CHECK (line_total = taxable_amount + cgst_amount + sgst_amount + igst_amount + cess_amount),
  CHECK (stock_unit_cost IS NULL OR (item_type = 'goods' AND line_kind = 'quantity'))
);
--> statement-breakpoint

CREATE INDEX purchase_lines_source_idx ON purchase_document_lines (company_id, source_line_id) WHERE source_line_id IS NOT NULL;
--> statement-breakpoint

CREATE INDEX purchase_lines_item_idx ON purchase_document_lines (company_id, item_id);
--> statement-breakpoint

CREATE TABLE purchase_attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL, document_id uuid NOT NULL,
  storage_key text NOT NULL UNIQUE,
  file_name text NOT NULL CHECK (length(file_name) BETWEEN 1 AND 200),
  content_type text NOT NULL CHECK (content_type IN ('application/pdf','image/jpeg','image/png','image/webp')),
  size_bytes integer NOT NULL CHECK (size_bytes > 0),
  sha256 char(64) NOT NULL,
  uploaded_by uuid NOT NULL REFERENCES users(id), created_at timestamptz NOT NULL DEFAULT now(),
  deleted_by uuid REFERENCES users(id), deleted_at timestamptz,
  UNIQUE (company_id, id),
  FOREIGN KEY (company_id, document_id) REFERENCES purchase_documents (company_id, id),
  CHECK ((deleted_at IS NULL) = (deleted_by IS NULL))
);
--> statement-breakpoint

CREATE UNIQUE INDEX purchase_attachments_live_sha ON purchase_attachments (document_id, sha256) WHERE deleted_at IS NULL;
--> statement-breakpoint

CREATE INDEX purchase_attachments_doc_idx ON purchase_attachments (company_id, document_id) WHERE deleted_at IS NULL;

--> statement-breakpoint

-- ------------------------------------------------------------------ guards (BKS01)

-- purchase_documents: identity and numbering are write-once; issued/posted documents are frozen (an issued
-- purchase order may still take its close stamp); voided and discarded documents are final.
CREATE FUNCTION purchase_documents_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  v_status_cols text[] := ARRAY['status','version','updated_by','updated_at','voided_by','voided_at','void_reason'];
  v_issued_cols text[] := ARRAY['closed_at','closed_by','close_reason','version','updated_by','updated_at'];
BEGIN
  IF TG_OP = 'INSERT' THEN
    RETURN NEW;
  END IF;
  IF NEW.id <> OLD.id OR NEW.company_id <> OLD.company_id OR NEW.doc_type <> OLD.doc_type THEN
    RAISE EXCEPTION 'id, company_id and doc_type of a purchase document never change' USING ERRCODE = 'BKS01';
  END IF;
  IF NEW.version < OLD.version THEN
    RAISE EXCEPTION 'purchase document version cannot decrease' USING ERRCODE = 'BKS01';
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
    RAISE EXCEPTION 'a % purchase document is final', OLD.status USING ERRCODE = 'BKS01';
  END IF;
  IF OLD.status IN ('issued', 'posted') THEN
    IF NEW.status = 'voided' THEN
      IF (to_jsonb(NEW) - v_status_cols) IS DISTINCT FROM (to_jsonb(OLD) - v_status_cols) THEN
        RAISE EXCEPTION 'a % document can only be voided, not edited', OLD.status USING ERRCODE = 'BKS01';
      END IF;
    ELSIF NEW.status = OLD.status AND OLD.status = 'issued' THEN
      IF (to_jsonb(NEW) - v_issued_cols) IS DISTINCT FROM (to_jsonb(OLD) - v_issued_cols) THEN
        RAISE EXCEPTION 'an issued document cannot be edited, only closed or reopened' USING ERRCODE = 'BKS01';
      END IF;
    ELSE
      RAISE EXCEPTION 'a % document can only be voided', OLD.status USING ERRCODE = 'BKS01';
    END IF;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint

CREATE TRIGGER purchase_documents_guard BEFORE INSERT OR UPDATE ON purchase_documents
  FOR EACH ROW EXECUTE FUNCTION purchase_documents_guard();
--> statement-breakpoint

-- Lines are writable only while their header is a draft.
CREATE FUNCTION purchase_lines_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  v_company uuid;
  v_header uuid;
  v_status purchase_doc_status;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_company := OLD.company_id; v_header := OLD.document_id;
  ELSE
    v_company := NEW.company_id; v_header := NEW.document_id;
  END IF;
  SELECT status INTO v_status FROM purchase_documents WHERE company_id = v_company AND id = v_header;
  IF v_status IS DISTINCT FROM 'draft' THEN
    RAISE EXCEPTION 'lines of a non-draft purchase document are frozen' USING ERRCODE = 'BKS01';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint

CREATE TRIGGER purchase_document_lines_guard BEFORE INSERT OR UPDATE OR DELETE ON purchase_document_lines
  FOR EACH ROW EXECUTE FUNCTION purchase_lines_guard();
--> statement-breakpoint

-- Attachments: only the soft-delete stamp may change, and only once.
CREATE FUNCTION purchase_attachments_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  v_cols text[] := ARRAY['deleted_at','deleted_by'];
BEGIN
  IF OLD.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'a removed purchase attachment is final' USING ERRCODE = 'BKS01';
  END IF;
  IF (to_jsonb(NEW) - v_cols) IS DISTINCT FROM (to_jsonb(OLD) - v_cols) THEN
    RAISE EXCEPTION 'a purchase attachment can only be removed, not edited' USING ERRCODE = 'BKS01';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint

CREATE TRIGGER purchase_attachments_guard BEFORE UPDATE ON purchase_attachments
  FOR EACH ROW EXECUTE FUNCTION purchase_attachments_guard();
--> statement-breakpoint

-- --------------------------------------------------------- privileges and RLS
-- 0001's default privileges grant DELETE on every new table: take it back where history must stay.
REVOKE DELETE ON purchase_documents, purchase_attachments FROM books_app;
--> statement-breakpoint

ALTER TABLE purchase_documents ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint

ALTER TABLE purchase_documents FORCE ROW LEVEL SECURITY;
--> statement-breakpoint

CREATE POLICY purchase_documents_tenant_isolation ON purchase_documents
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint

ALTER TABLE purchase_document_lines ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint

ALTER TABLE purchase_document_lines FORCE ROW LEVEL SECURITY;
--> statement-breakpoint

CREATE POLICY purchase_document_lines_tenant_isolation ON purchase_document_lines
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint

ALTER TABLE purchase_attachments ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint

ALTER TABLE purchase_attachments FORCE ROW LEVEL SECURITY;
--> statement-breakpoint

CREATE POLICY purchase_attachments_tenant_isolation ON purchase_attachments
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
