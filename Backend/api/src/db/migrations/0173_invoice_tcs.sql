-- T-6707: tax collected at source (TCS) on the sales invoice itself. The four columns are set together or not at all, and
-- the collected tax is part of what the customer pays, so the invoice total takes it in.
-- Never edit this file once it has been applied anywhere.

ALTER TABLE sales_documents
  ADD COLUMN tcs_section_code text,
  ADD COLUMN tcs_rate numeric(7,4),
  ADD COLUMN tcs_base numeric(18,2),
  ADD COLUMN tcs_amount numeric(18,2) NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE sales_documents ADD CONSTRAINT sales_documents_tcs_check CHECK (
  (tcs_section_code IS NULL AND tcs_rate IS NULL AND tcs_base IS NULL AND tcs_amount = 0)
  OR (doc_type = 'sales_invoice' AND tcs_section_code IS NOT NULL AND tcs_rate > 0 AND tcs_base > 0 AND tcs_amount > 0)
);
--> statement-breakpoint
-- The rule that the total is the sum of its parts was made without a name, so it is found by what it says.
DO $$
DECLARE
  v_name text;
BEGIN
  SELECT conname INTO v_name FROM pg_constraint
   WHERE conrelid = 'sales_documents'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%grand_total = %round_off%';
  IF v_name IS NULL THEN
    RAISE EXCEPTION 'the total check of sales_documents was not found';
  END IF;
  EXECUTE format('ALTER TABLE sales_documents DROP CONSTRAINT %I', v_name);
END $$;
--> statement-breakpoint
ALTER TABLE sales_documents ADD CONSTRAINT sales_documents_total_check
  CHECK (grand_total = taxable_total + cgst_total + sgst_total + igst_total + cess_total + round_off + tcs_amount);
