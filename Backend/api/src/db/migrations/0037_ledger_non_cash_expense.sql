-- 0037_ledger_non_cash_expense (T-1705, M9): Masters ledger flag for non-cash expenses (depreciation, provisions)
-- used by the indirect cash flow statement to add them back. Existing rows default to false: no other report changes.
-- Reversible: see 0037_ledger_non_cash_expense.down.sql.
--> statement-breakpoint
ALTER TABLE "ledgers" ADD COLUMN "is_non_cash_expense" boolean DEFAULT false NOT NULL;
