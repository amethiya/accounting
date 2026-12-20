#!/usr/bin/env bash
# T-1401 live check: acceptance criteria 1 (psql side) and 3 (not a test suite, not shipped).
#
#   OWNER=postgresql://books:books@127.0.0.1:55441/bookserp bash scripts/dev/purchase-foundation.sh
#
# Every case runs in its own transaction as the runtime role `books_app` with app.company_id set, and is
# ROLLED BACK, so nothing persists. Needs a migrated and seeded scratch database and psql.
set -uo pipefail
OWNER=${OWNER:?set OWNER}
PASS=0; FAIL=0
q() { psql "$OWNER" -Atq -c "$1"; }
A=$(q "select id from companies where name='Demo Company A'")
B=$(q "select id from companies where name='Demo Company B'")
USR=$(q "select id from users limit 1")
SUP=$(q "select id from parties where company_id='$A' and name='Bharat Suppliers'")
LED=$(q "select id from ledgers where company_id='$A' and name='Purchase'")
FY=$(q "select id from financial_years where company_id='$A' order by start_date desc limit 1")
VCH=$(q "select voucher_id from sales_documents where company_id='$A' and voucher_id is not null limit 1")
ITEM=$(q "select id from items where company_id='$A' and item_type='goods' limit 1")
TAXR=$(q "select id from tax_rates where company_id='$A' limit 1")
BSUP=$(q "select id from parties where company_id='$B' limit 1")

# run NAME EXPECT_REGEX SQL...: executes the SQL as books_app inside BEGIN..ROLLBACK, passes when the output matches.
run() {
  local name=$1 expect=$2 company=$3; shift 3
  local out
  out=$(psql "$OWNER" -A -v ON_ERROR_STOP=0 <<SQL 2>&1
BEGIN;
SET LOCAL ROLE books_app;
SELECT set_config('app.company_id', '$company', true);
$*
ROLLBACK;
SQL
)
  if echo "$out" | grep -Eq "$expect"; then PASS=$((PASS+1)); echo "PASS  $name"; else FAIL=$((FAIL+1)); echo "FAIL  $name :: expected /$expect/ :: $(echo "$out" | tr '\n' ' ' | head -c 500)"; fi
}

# A header insert; $1 = extra columns, $2 = extra values. Totals default to a consistent 1000 + 180 tax bill.
hdr() {
  echo "INSERT INTO purchase_documents (company_id, doc_type, date, supplier_id, supplier_name, supplier_state_code, place_of_supply, tax_regime, purchase_ledger_id, created_by,
    taxable_total, cgst_total, sgst_total, itc_total, cost_tax_total, grand_total $1)
  VALUES ('$A','purchase_bill','2026-05-10','$SUP','Bharat Suppliers','27','27','intra','$LED','$USR', 1000, 90, 90, 180, 0, 1180 $2)"
}

echo "== AC 1: migration applied"
q "select count(*) from drizzle.__drizzle_migrations" | sed 's/^/      migrations applied: /'
[ "$(q "select count(*) from pg_enum e join pg_type t on t.oid=e.enumtypid where t.typname='stock_movement_kind' and e.enumlabel in ('purchase_in','purchase_return_out')")" = 2 ] && { PASS=$((PASS+1)); echo "PASS  both stock kinds exist"; } || { FAIL=$((FAIL+1)); echo "FAIL  stock kinds"; }
[ "$(q "select count(*) from information_schema.tables where table_name in ('purchase_documents','purchase_document_lines','purchase_attachments')")" = 3 ] && { PASS=$((PASS+1)); echo "PASS  three purchase tables exist"; } || { FAIL=$((FAIL+1)); echo "FAIL  tables"; }

echo "== AC 3: constraints, guards, RLS (as books_app)"
run "a plain consistent draft bill inserts" 'INSERT 0 1' "$A" "$(hdr '' ''); "
run "posted bill without voucher_id fails a CHECK" 'violates check constraint' "$A" "$(hdr ", status, number, supplier_bill_number, supplier_bill_key, supplier_bill_date" ", 'posted', 'PB/1', 'X1', 'x1', '2026-05-09'"); "
run "posted bill without supplier_bill_number fails a CHECK" 'violates check constraint' "$A" "$(hdr ", status, number, voucher_id" ", 'posted', 'PB/1', '$VCH'"); "
run "itc_total + cost_tax_total <> tax total fails" 'purchase_documents_check[0-9]*"|violates check constraint' "$A" "INSERT INTO purchase_documents (company_id, doc_type, date, supplier_id, supplier_name, supplier_state_code, place_of_supply, tax_regime, purchase_ledger_id, created_by, taxable_total, cgst_total, sgst_total, itc_total, cost_tax_total, grand_total) VALUES ('$A','purchase_bill','2026-05-10','$SUP','S','27','27','intra','$LED','$USR', 1000, 90, 90, 100, 0, 1180);"
run "grand_total <> taxable + tax - rcm + round_off fails" 'violates check constraint' "$A" "INSERT INTO purchase_documents (company_id, doc_type, date, supplier_id, supplier_name, supplier_state_code, place_of_supply, tax_regime, purchase_ledger_id, created_by, taxable_total, cgst_total, sgst_total, itc_total, cost_tax_total, grand_total) VALUES ('$A','purchase_bill','2026-05-10','$SUP','S','27','27','intra','$LED','$USR', 1000, 90, 90, 180, 0, 1000);"
run "intra bill with IGST fails" 'violates check constraint' "$A" "INSERT INTO purchase_documents (company_id, doc_type, date, supplier_id, supplier_name, supplier_state_code, place_of_supply, tax_regime, purchase_ledger_id, created_by, taxable_total, igst_total, itc_total, grand_total) VALUES ('$A','purchase_bill','2026-05-10','$SUP','S','27','27','intra','$LED','$USR', 1000, 180, 180, 1180);"
run "voided row cannot be updated (BKS01)" 'BKS01|is final' "$A" "$(hdr ", status, number, voided_at, voided_by, void_reason" ", 'voided', 'PB/9', now(), '$USR', 'x'"); UPDATE purchase_documents SET notes='edit' WHERE company_id='$A' AND number='PB/9';"
run "line insert under an issued PO fails (BKS01)" 'BKS01|frozen' "$A" "INSERT INTO purchase_documents (company_id, doc_type, status, number, date, supplier_id, supplier_name, supplier_state_code, place_of_supply, tax_regime, created_by) VALUES ('$A','purchase_order','issued','PO/1','2026-05-10','$SUP','S','27','27','intra','$USR');
  INSERT INTO purchase_document_lines (company_id, document_id, line_no, item_id, item_name, item_type, unit, quantity, rate, gross_amount, taxable_amount, tax_rate_id, tax_rate, line_total) SELECT '$A', id, 1, '$ITEM', 'W', 'goods', 'Nos', 1, 10, 10, 10, '$TAXR', 0, 10 FROM purchase_documents WHERE company_id='$A' AND number='PO/1';"
run "issued PO can be closed" 'UPDATE 1' "$A" "INSERT INTO purchase_documents (company_id, doc_type, status, number, date, supplier_id, supplier_name, supplier_state_code, place_of_supply, tax_regime, created_by) VALUES ('$A','purchase_order','issued','PO/2','2026-05-10','$SUP','S','27','27','intra','$USR'); UPDATE purchase_documents SET closed_at=now(), closed_by='$USR', version=2 WHERE company_id='$A' AND number='PO/2';"
run "issued PO cannot otherwise be edited (BKS01)" 'BKS01|cannot be edited' "$A" "INSERT INTO purchase_documents (company_id, doc_type, status, number, date, supplier_id, supplier_name, supplier_state_code, place_of_supply, tax_regime, created_by) VALUES ('$A','purchase_order','issued','PO/3','2026-05-10','$SUP','S','27','27','intra','$USR'); UPDATE purchase_documents SET notes='x' WHERE company_id='$A' AND number='PO/3';"
run "DELETE FROM purchase_documents is denied" 'permission denied' "$A" "DELETE FROM purchase_documents;"
run "DELETE FROM purchase_attachments is denied" 'permission denied' "$A" "DELETE FROM purchase_attachments;"
POSTED=", status, number, voucher_id, supplier_bill_number, supplier_bill_key, supplier_bill_date, supplier_bill_fy_id"
run "two posted bills, same supplier, FY and normalised number: unique index" 'purchase_documents_supplier_bill_key' "$A" "$(hdr "$POSTED" ", 'posted', 'PB/1', '$VCH', 'AB / 12', 'ab/12', '2026-05-09', '$FY'"); $(hdr "$POSTED" ", 'posted', 'PB/2', '$VCH', ' ab/12 ', 'ab/12', '2026-05-09', '$FY'");"
run "a different supplier bill number posts fine" 'INSERT 0 1' "$A" "$(hdr "$POSTED" ", 'posted', 'PB/1', '$VCH', 'AB-12', 'ab-12', '2026-05-09', '$FY'");"
run "company B cannot see company A rows (RLS)" '^0$' "$B" "SELECT count(*) FROM purchase_documents WHERE company_id='$A';"
run "inserting a company A row as company B fails WITH CHECK" 'row-level security' "$B" "$(hdr '' '');"
run "company A sees its own rows" '^1$' "$A" "$(hdr '' ''); SELECT count(*) FROM purchase_documents;"
run "attachment: only the soft-delete stamp may change (BKS01)" 'BKS01|can only be removed' "$A" "$(hdr '' ''); INSERT INTO purchase_attachments (company_id, document_id, storage_key, file_name, content_type, size_bytes, sha256, uploaded_by) SELECT '$A', id, 'k1', 'f.pdf', 'application/pdf', 10, repeat('a',64), '$USR' FROM purchase_documents; UPDATE purchase_attachments SET file_name='g.pdf';"
run "attachment soft delete works once" 'UPDATE 1' "$A" "$(hdr '' ''); INSERT INTO purchase_attachments (company_id, document_id, storage_key, file_name, content_type, size_bytes, sha256, uploaded_by) SELECT '$A', id, 'k2', 'f.pdf', 'application/pdf', 10, repeat('b',64), '$USR' FROM purchase_documents; UPDATE purchase_attachments SET deleted_at=now(), deleted_by='$USR';"

echo; echo "passed=$PASS failed=$FAIL"; [ $FAIL = 0 ]
