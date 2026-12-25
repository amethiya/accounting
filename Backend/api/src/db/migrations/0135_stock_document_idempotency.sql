-- T-6402: a stock transfer or adjustment sent again under the same key gives back the first one, like every other document.
ALTER TABLE stock_transfers ADD COLUMN idempotency_key text, ADD COLUMN idempotency_hash char(64);
--> statement-breakpoint
ALTER TABLE stock_adjustments ADD COLUMN idempotency_key text, ADD COLUMN idempotency_hash char(64);
--> statement-breakpoint
CREATE UNIQUE INDEX stock_transfers_idem_key ON stock_transfers (company_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX stock_adjustments_idem_key ON stock_adjustments (company_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
