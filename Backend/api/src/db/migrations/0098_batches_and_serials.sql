-- Batches, expiry dates and serial numbers: which batch or single unit each stock movement was of.
-- Never edit this file once it has been applied anywhere.

ALTER TABLE items ADD COLUMN tracking text NOT NULL DEFAULT 'none' CHECK (tracking IN ('none', 'batch', 'serial'));
--> statement-breakpoint
ALTER TABLE items ADD COLUMN tracks_expiry boolean NOT NULL DEFAULT false;
--> statement-breakpoint
ALTER TABLE items ADD CONSTRAINT items_tracking_goods CHECK (tracking = 'none' OR item_type = 'goods');
--> statement-breakpoint
-- One batch of an item, or one unit of it when the item is tracked by serial number.
CREATE TABLE stock_lots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  item_id uuid NOT NULL,
  code text NOT NULL CHECK (length(btrim(code)) BETWEEN 1 AND 60),
  made_on date,
  expiry_on date,
  note text CHECK (note IS NULL OR length(note) <= 500),
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id),
  updated_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (company_id, item_id) REFERENCES items (company_id, id),
  UNIQUE (company_id, id),
  UNIQUE (company_id, item_id, id)
);
--> statement-breakpoint
CREATE UNIQUE INDEX stock_lots_item_code_key ON stock_lots (company_id, item_id, lower(code));
--> statement-breakpoint
CREATE INDEX stock_lots_expiry_idx ON stock_lots (company_id, expiry_on) WHERE expiry_on IS NOT NULL;
--> statement-breakpoint
ALTER TABLE stock_lots ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE stock_lots FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY stock_lots_tenant ON stock_lots USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON stock_lots TO books_app;
--> statement-breakpoint
REVOKE DELETE, TRUNCATE ON stock_lots FROM books_app;
--> statement-breakpoint
-- What went in or out of a lot. An entry belongs to a stock movement and stops counting when that movement is undone.
-- An entry without a movement gives a batch to stock that was already held; it moves no stock.
CREATE TABLE stock_lot_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  lot_id uuid NOT NULL,
  item_id uuid NOT NULL,
  godown_id uuid NOT NULL,
  movement_id uuid REFERENCES stock_movements(id),
  direction stock_direction NOT NULL,
  quantity numeric(18,4) NOT NULL CHECK (quantity > 0),
  created_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (company_id, item_id, lot_id) REFERENCES stock_lots (company_id, item_id, id),
  FOREIGN KEY (company_id, godown_id) REFERENCES godowns (company_id, id)
);
--> statement-breakpoint
CREATE INDEX stock_lot_entries_lot_idx ON stock_lot_entries (company_id, lot_id);
--> statement-breakpoint
CREATE INDEX stock_lot_entries_item_idx ON stock_lot_entries (company_id, item_id, godown_id);
--> statement-breakpoint
CREATE INDEX stock_lot_entries_movement_idx ON stock_lot_entries (movement_id) WHERE movement_id IS NOT NULL;
--> statement-breakpoint
ALTER TABLE stock_lot_entries ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE stock_lot_entries FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY stock_lot_entries_tenant ON stock_lot_entries USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
-- Append-only, like the stock movements it belongs to.
GRANT SELECT, INSERT ON stock_lot_entries TO books_app;
--> statement-breakpoint
REVOKE UPDATE, DELETE, TRUNCATE ON stock_lot_entries FROM books_app;
--> statement-breakpoint
-- The batches typed on a line: [{ code, expiryOn, quantity }]. Once posted, the batches that really moved.
ALTER TABLE sales_document_lines ADD COLUMN lots jsonb NOT NULL DEFAULT '[]'::jsonb;
--> statement-breakpoint
ALTER TABLE purchase_document_lines ADD COLUMN lots jsonb NOT NULL DEFAULT '[]'::jsonb;
--> statement-breakpoint
ALTER TABLE stock_transfer_lines ADD COLUMN lots jsonb NOT NULL DEFAULT '[]'::jsonb;
--> statement-breakpoint
ALTER TABLE stock_adjustment_lines ADD COLUMN lots jsonb NOT NULL DEFAULT '[]'::jsonb;
--> statement-breakpoint
ALTER TABLE goods_receipt_lines ADD COLUMN lots jsonb NOT NULL DEFAULT '[]'::jsonb;
