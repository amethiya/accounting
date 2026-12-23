-- Down for 0054_budgets. Tags on posted lines stay as plain ids; expense tags are dropped with their column.
DROP TABLE IF EXISTS budget_lines;
DROP TABLE IF EXISTS budgets;
ALTER TABLE expenses DROP CONSTRAINT IF EXISTS expenses_cost_centre_fk, DROP COLUMN IF EXISTS cost_centre_id;
DROP INDEX IF EXISTS voucher_lines_cost_centre_idx;
ALTER TABLE voucher_lines DROP CONSTRAINT IF EXISTS voucher_lines_cost_centre_fk;
DROP TABLE IF EXISTS cost_centres;
