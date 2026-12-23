-- Procurement: requests to buy, goods receipts against purchase orders, and the check of a bill against its order and receipt.
-- Never edit this file once it has been applied anywhere.

CREATE TABLE purchase_requisitions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  code text NOT NULL,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 160),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'submitted', 'approved', 'rejected', 'cancelled')),
  needed_by date,
  notes text,
  requested_by uuid NOT NULL REFERENCES users(id),
  decided_by uuid REFERENCES users(id),
  decided_at timestamptz,
  decision_reason text,
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, code),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE purchase_requisitions ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE purchase_requisitions FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY purchase_requisitions_tenant ON purchase_requisitions USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON purchase_requisitions TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON purchase_requisitions FROM books_app;
--> statement-breakpoint
CREATE TABLE purchase_requisition_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  requisition_id uuid NOT NULL,
  line_no integer NOT NULL,
  item_id uuid NOT NULL,
  quantity numeric(18,4) NOT NULL CHECK (quantity > 0),
  rate numeric(18,4) CHECK (rate >= 0),
  note text,
  order_id uuid,
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (requisition_id, line_no),
  FOREIGN KEY (company_id, requisition_id) REFERENCES purchase_requisitions (company_id, id),
  FOREIGN KEY (company_id, item_id) REFERENCES items (company_id, id),
  FOREIGN KEY (company_id, order_id) REFERENCES purchase_documents (company_id, id),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE purchase_requisition_lines ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE purchase_requisition_lines FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY purchase_requisition_lines_tenant ON purchase_requisition_lines USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON purchase_requisition_lines TO books_app;
--> statement-breakpoint
GRANT DELETE ON purchase_requisition_lines TO books_app;
--> statement-breakpoint
CREATE INDEX purchase_requisition_lines_order_idx ON purchase_requisition_lines (company_id, order_id) WHERE order_id IS NOT NULL;
--> statement-breakpoint
CREATE TABLE receipt_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  order_id uuid NOT NULL,
  -- Goods of this order enter stock with the goods receipt, so its bills move no stock.
  active boolean NOT NULL DEFAULT true,
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, order_id),
  FOREIGN KEY (company_id, order_id) REFERENCES purchase_documents (company_id, id),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE receipt_orders ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE receipt_orders FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY receipt_orders_tenant ON receipt_orders USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON receipt_orders TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON receipt_orders FROM books_app;
--> statement-breakpoint
CREATE TABLE goods_receipts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  code text NOT NULL,
  order_id uuid NOT NULL,
  received_on date NOT NULL,
  delivery_note text,
  godown_id uuid,
  notes text,
  status text NOT NULL DEFAULT 'posted' CHECK (status IN ('posted', 'voided')),
  void_reason text,
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, code),
  FOREIGN KEY (company_id, order_id) REFERENCES purchase_documents (company_id, id),
  FOREIGN KEY (company_id, godown_id) REFERENCES godowns (company_id, id),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE goods_receipts ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE goods_receipts FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY goods_receipts_tenant ON goods_receipts USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON goods_receipts TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON goods_receipts FROM books_app;
--> statement-breakpoint
CREATE INDEX goods_receipts_order_idx ON goods_receipts (company_id, order_id);
--> statement-breakpoint
CREATE INDEX goods_receipts_date_idx ON goods_receipts (company_id, received_on);
--> statement-breakpoint
CREATE TABLE goods_receipt_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  receipt_id uuid NOT NULL,
  order_line_id uuid NOT NULL,
  received numeric(18,4) NOT NULL CHECK (received > 0),
  rejected numeric(18,4) NOT NULL DEFAULT 0 CHECK (rejected >= 0 AND rejected <= received),
  reason text,
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (receipt_id, order_line_id),
  FOREIGN KEY (company_id, receipt_id) REFERENCES goods_receipts (company_id, id),
  FOREIGN KEY (company_id, order_line_id) REFERENCES purchase_document_lines (company_id, id),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE goods_receipt_lines ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE goods_receipt_lines FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY goods_receipt_lines_tenant ON goods_receipt_lines USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON goods_receipt_lines TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON goods_receipt_lines FROM books_app;
--> statement-breakpoint
CREATE INDEX goods_receipt_lines_order_idx ON goods_receipt_lines (company_id, order_line_id);
--> statement-breakpoint
CREATE TABLE bill_match_acceptances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  bill_id uuid NOT NULL,
  -- What the bill said when the difference was accepted: a later change to the bill needs a fresh look.
  signature text NOT NULL,
  reason text NOT NULL,
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, bill_id),
  FOREIGN KEY (company_id, bill_id) REFERENCES purchase_documents (company_id, id),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE bill_match_acceptances ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE bill_match_acceptances FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY bill_match_acceptances_tenant ON bill_match_acceptances USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON bill_match_acceptances TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON bill_match_acceptances FROM books_app;
--> statement-breakpoint
CREATE TABLE procurement_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  auto_approve_below numeric(18,2) CHECK (auto_approve_below > 0),
  allow_self_approval boolean NOT NULL DEFAULT false,
  quantity_tolerance numeric(5,2) NOT NULL DEFAULT 0 CHECK (quantity_tolerance BETWEEN 0 AND 100),
  rate_tolerance numeric(5,2) NOT NULL DEFAULT 0 CHECK (rate_tolerance BETWEEN 0 AND 100),
  hold_bills boolean NOT NULL DEFAULT false,
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id),
  UNIQUE (company_id, id)
);
--> statement-breakpoint
ALTER TABLE procurement_settings ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE procurement_settings FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY procurement_settings_tenant ON procurement_settings USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON procurement_settings TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON procurement_settings FROM books_app;
