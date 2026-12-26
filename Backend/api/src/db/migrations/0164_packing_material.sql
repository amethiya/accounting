-- T-6605: packing material that leaves stock by itself when the goods packed in it are sold or sent.
-- Never edit this file once it has been applied anywhere.
ALTER TYPE stock_movement_kind ADD VALUE IF NOT EXISTS 'packing_out';
--> statement-breakpoint
CREATE TABLE item_packing_materials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  item_id uuid NOT NULL,
  line_no integer NOT NULL,
  material_item_id uuid NOT NULL,
  -- This much material for every per_quantity of the item, both in their own units.
  quantity numeric(18,4) NOT NULL CHECK (quantity > 0),
  per_quantity numeric(18,4) NOT NULL DEFAULT 1 CHECK (per_quantity > 0),
  -- A part-filled box still uses a whole box.
  round_up boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, item_id, material_item_id),
  CHECK (item_id <> material_item_id),
  FOREIGN KEY (company_id, item_id) REFERENCES items (company_id, id),
  FOREIGN KEY (company_id, material_item_id) REFERENCES items (company_id, id)
);
--> statement-breakpoint
ALTER TABLE item_packing_materials ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE item_packing_materials FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY item_packing_materials_tenant ON item_packing_materials USING (app_is_platform_scope() OR company_id = app_current_company()) WITH CHECK (app_is_platform_scope() OR company_id = app_current_company());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON item_packing_materials TO books_app;
