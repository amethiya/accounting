-- 0087_online_shops (K15): sales made through online shops, from the shops' own monthly files.
--
--   * online_shops: a shop the company sells on, the customer account it settles through, and the GSTIN it collects tax under.
--   * online_shop_documents / _lines: every invoice, return and cancelled number in the files, as the shop issued it. This is
--     what GSTR-1 reads. `identity` keeps the same document from coming in twice.
--   * online_shop_postings: the monthly sales and returns entries an import made, one row per voucher.
--   Nothing is deleted: undoing an import marks its documents and voids its vouchers. Forced RLS throughout.
--   Reversible: see 0087_online_shops.down.sql.
--> statement-breakpoint

CREATE TABLE online_shops (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  platform text NOT NULL CHECK (platform IN ('amazon','flipkart','meesho','other')),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 100),
  gstin text CHECK (gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]C[0-9A-Z]$'),
  party_id uuid NOT NULL,
  version integer NOT NULL DEFAULT 1,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
CREATE UNIQUE INDEX online_shops_name_key ON online_shops (company_id, lower(name));
--> statement-breakpoint

CREATE TABLE online_shop_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  import_id uuid NOT NULL,
  doc_type text NOT NULL CHECK (doc_type IN ('invoice','credit_note')),
  status text NOT NULL CHECK (status IN ('posted','cancelled','undone')),
  identity text NOT NULL,
  number text CHECK (char_length(number) <= 60),
  date date NOT NULL,
  order_ref text,
  buyer_gstin text,
  buyer_name text,
  place_of_supply char(2) NOT NULL,
  supplier_state_code char(2) NOT NULL,
  tax_regime text NOT NULL CHECK (tax_regime IN ('intra','inter')),
  original_number text,
  original_date date,
  taxable numeric(18,2) NOT NULL CHECK (taxable >= 0),
  igst numeric(18,2) NOT NULL CHECK (igst >= 0),
  cgst numeric(18,2) NOT NULL CHECK (cgst >= 0),
  sgst numeric(18,2) NOT NULL CHECK (sgst >= 0),
  cess numeric(18,2) NOT NULL CHECK (cess >= 0),
  total numeric(18,2) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (total = taxable + igst + cgst + sgst + cess),
  CHECK ((tax_regime = 'inter' AND cgst = 0 AND sgst = 0) OR (tax_regime = 'intra' AND igst = 0)),
  FOREIGN KEY (company_id, shop_id) REFERENCES online_shops (company_id, id),
  FOREIGN KEY (company_id, import_id) REFERENCES book_imports (company_id, id),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
CREATE UNIQUE INDEX online_shop_documents_identity_key ON online_shop_documents (company_id, shop_id, identity) WHERE status <> 'undone';
--> statement-breakpoint
CREATE INDEX online_shop_documents_period_idx ON online_shop_documents (company_id, date);
--> statement-breakpoint
CREATE INDEX online_shop_documents_import_idx ON online_shop_documents (company_id, import_id);
--> statement-breakpoint

CREATE TABLE online_shop_document_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  document_id uuid NOT NULL,
  line_no integer NOT NULL,
  item_name text NOT NULL,
  hsn_code text,
  quantity numeric(18,4) NOT NULL CHECK (quantity >= 0),
  tax_rate numeric(9,4) NOT NULL CHECK (tax_rate >= 0),
  taxable numeric(18,2) NOT NULL CHECK (taxable >= 0),
  igst numeric(18,2) NOT NULL CHECK (igst >= 0),
  cgst numeric(18,2) NOT NULL CHECK (cgst >= 0),
  sgst numeric(18,2) NOT NULL CHECK (sgst >= 0),
  cess numeric(18,2) NOT NULL CHECK (cess >= 0),
  FOREIGN KEY (company_id, document_id) REFERENCES online_shop_documents (company_id, id),
  UNIQUE (document_id, line_no)
);
--> statement-breakpoint

CREATE TABLE online_shop_postings (
  id uuid PRIMARY KEY,
  company_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  import_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('sales','returns')),
  month char(7) NOT NULL,
  voucher_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (company_id, shop_id) REFERENCES online_shops (company_id, id),
  FOREIGN KEY (company_id, import_id) REFERENCES book_imports (company_id, id),
  FOREIGN KEY (company_id, voucher_id) REFERENCES vouchers (company_id, id),
  UNIQUE (company_id, import_id, kind, month)
);
--> statement-breakpoint

-- What a shop reported never changes; undoing an import only marks it.
CREATE FUNCTION online_shop_documents_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF OLD.status = 'undone' OR NEW.status <> 'undone' OR (to_jsonb(NEW) - 'status') IS DISTINCT FROM (to_jsonb(OLD) - 'status') THEN
    RAISE EXCEPTION 'an online shop document can only be marked undone, once' USING ERRCODE = 'BKR04';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER online_shop_documents_guard BEFORE UPDATE ON online_shop_documents FOR EACH ROW EXECUTE FUNCTION online_shop_documents_guard();
--> statement-breakpoint

-- 0001's default privileges grant UPDATE and DELETE on every new table: take back what history must not lose.
REVOKE DELETE ON online_shops, online_shop_documents, online_shop_document_lines, online_shop_postings FROM books_app;
--> statement-breakpoint
REVOKE UPDATE ON online_shop_document_lines, online_shop_postings FROM books_app;
--> statement-breakpoint

ALTER TABLE online_shops ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE online_shops FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY online_shops_tenant_isolation ON online_shops
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint

ALTER TABLE online_shop_documents ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE online_shop_documents FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY online_shop_documents_tenant_isolation ON online_shop_documents
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint

ALTER TABLE online_shop_document_lines ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE online_shop_document_lines FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY online_shop_document_lines_tenant_isolation ON online_shop_document_lines
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint

ALTER TABLE online_shop_postings ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE online_shop_postings FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY online_shop_postings_tenant_isolation ON online_shop_postings
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
