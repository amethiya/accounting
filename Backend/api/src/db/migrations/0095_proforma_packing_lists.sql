-- 0095_proforma_packing_lists: a bill sent before the sale, and the box list that goes with goods.
--
--   * sales_doc_type gains 'proforma_invoice': issued like a quotation, never posted to the books
--   * sales_packing_lists / _boxes / _box_items: one packing list per issued or posted sales document
--   * forced RLS on the three new tables; the list header is never deleted
--
-- PG16: ADD VALUE is allowed inside the migration transaction as long as the new value is not used in it, so the
-- CHECKs below compare `doc_type::text`.
-- Reversible except the enum value: see 0095_proforma_packing_lists.down.sql.

ALTER TYPE sales_doc_type ADD VALUE IF NOT EXISTS 'proforma_invoice';
--> statement-breakpoint

-- 0023 left these two CHECKs unnamed, so they are found by what they say.
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT conname FROM pg_constraint
     WHERE conrelid = 'sales_documents'::regclass AND contype = 'c'
       AND (pg_get_constraintdef(oid) LIKE '%''issued''::sales_doc_status) OR (doc_type%' OR pg_get_constraintdef(oid) LIKE '%valid_until IS NULL) OR (doc_type%')
  LOOP
    EXECUTE format('ALTER TABLE sales_documents DROP CONSTRAINT %I', r.conname);
  END LOOP;
END $$;
--> statement-breakpoint
ALTER TABLE sales_documents ADD CONSTRAINT sales_documents_issued_type_check
  CHECK (status <> 'issued' OR doc_type::text IN ('quotation', 'proforma_invoice', 'sales_order', 'delivery_challan'));
--> statement-breakpoint
ALTER TABLE sales_documents ADD CONSTRAINT sales_documents_valid_until_type_check
  CHECK (valid_until IS NULL OR doc_type::text IN ('quotation', 'proforma_invoice'));
--> statement-breakpoint

CREATE TABLE sales_packing_lists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  document_id uuid NOT NULL,
  notes text CHECK (length(notes) <= 1000),
  version integer NOT NULL DEFAULT 1,
  created_by uuid NOT NULL REFERENCES users(id), updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  UNIQUE (company_id, document_id),
  FOREIGN KEY (company_id, document_id) REFERENCES sales_documents (company_id, id)
);
--> statement-breakpoint

-- One row can stand for several identical boxes (`box_from`..`box_to`); every measure is for ONE box.
CREATE TABLE sales_packing_boxes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  packing_list_id uuid NOT NULL,
  box_from integer NOT NULL CHECK (box_from BETWEEN 1 AND 99999),
  box_to integer NOT NULL CHECK (box_to BETWEEN 1 AND 99999),
  package_type text NOT NULL CHECK (package_type IN ('box', 'carton', 'bag', 'pallet', 'drum', 'bundle')),
  length_cm numeric(18,4) CHECK (length_cm > 0),
  width_cm numeric(18,4) CHECK (width_cm > 0),
  height_cm numeric(18,4) CHECK (height_cm > 0),
  net_weight_kg numeric(18,4) CHECK (net_weight_kg >= 0),
  gross_weight_kg numeric(18,4) CHECK (gross_weight_kg >= 0),
  marks text CHECK (length(marks) <= 200),
  UNIQUE (company_id, id),
  UNIQUE (packing_list_id, box_from),
  FOREIGN KEY (company_id, packing_list_id) REFERENCES sales_packing_lists (company_id, id),
  CHECK (box_to >= box_from),
  CHECK (net_weight_kg IS NULL OR gross_weight_kg IS NULL OR gross_weight_kg >= net_weight_kg)
);
--> statement-breakpoint

CREATE TABLE sales_packing_box_items (
  company_id uuid NOT NULL,
  box_id uuid NOT NULL,
  document_line_id uuid NOT NULL,
  quantity numeric(18,4) NOT NULL CHECK (quantity > 0),
  PRIMARY KEY (box_id, document_line_id),
  FOREIGN KEY (company_id, box_id) REFERENCES sales_packing_boxes (company_id, id) ON DELETE CASCADE,
  FOREIGN KEY (company_id, document_line_id) REFERENCES sales_document_lines (company_id, id)
);
--> statement-breakpoint
CREATE INDEX sales_packing_box_items_line_idx ON sales_packing_box_items (company_id, document_line_id);
--> statement-breakpoint

REVOKE DELETE ON sales_packing_lists FROM books_app;
--> statement-breakpoint
ALTER TABLE sales_packing_lists ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE sales_packing_lists FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY sales_packing_lists_tenant_isolation ON sales_packing_lists
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
ALTER TABLE sales_packing_boxes ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE sales_packing_boxes FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY sales_packing_boxes_tenant_isolation ON sales_packing_boxes
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
ALTER TABLE sales_packing_box_items ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE sales_packing_box_items FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY sales_packing_box_items_tenant_isolation ON sales_packing_box_items
  USING      (app_is_platform_scope() OR company_id = app_current_company())
  WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
