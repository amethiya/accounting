-- T-6602, T-6603: a line may be typed in the item's second unit and may carry a free quantity. Quantity, rate and unit
-- stay as typed, so no amount changes; stock_quantity is what the line means in the item's own unit, free goods included.
-- Never edit this file once it has been applied anywhere.
ALTER TABLE sales_document_lines
  ADD COLUMN unit_factor numeric(18,6) NOT NULL DEFAULT 1 CHECK (unit_factor > 0),
  ADD COLUMN free_quantity numeric(18,4) NOT NULL DEFAULT 0 CHECK (free_quantity >= 0),
  ADD COLUMN stock_quantity numeric(18,4) GENERATED ALWAYS AS (round((quantity + free_quantity) * unit_factor, 4)) STORED,
  ADD CONSTRAINT sales_lines_free_needs_quantity CHECK (free_quantity = 0 OR quantity IS NOT NULL);
--> statement-breakpoint
ALTER TABLE purchase_document_lines
  ADD COLUMN unit_factor numeric(18,6) NOT NULL DEFAULT 1 CHECK (unit_factor > 0),
  ADD COLUMN free_quantity numeric(18,4) NOT NULL DEFAULT 0 CHECK (free_quantity >= 0),
  ADD COLUMN stock_quantity numeric(18,4) GENERATED ALWAYS AS (round((quantity + free_quantity) * unit_factor, 4)) STORED,
  ADD CONSTRAINT purchase_lines_free_needs_quantity CHECK (free_quantity = 0 OR quantity IS NOT NULL);
--> statement-breakpoint
-- Free goods that came with a goods receipt, in the order line's unit.
ALTER TABLE goods_receipt_lines ADD COLUMN free_quantity numeric(18,4) NOT NULL DEFAULT 0 CHECK (free_quantity >= 0);
