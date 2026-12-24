#!/usr/bin/env bash
# T-1501 live check: acceptance criterion 3 (constraints, guards, RLS as the runtime role `books_app`).
# Not a test suite, not shipped. Needs a migrated and seeded scratch Postgres (owner role `books`, runtime role `books_app`).
# Rows are written and NOT rolled back: run it against a throwaway database only.
#   PGPORT_SCRATCH=5871 bash Backend/api/scripts/dev/expense-foundation.sh
# Each case prints the database error it provoked; a case marked "[OK, no error]" other than the control is a failure.

export PATH=/opt/homebrew/opt/postgresql@18/bin:$PATH
PA() { psql -h 127.0.0.1 -p ${PGPORT_SCRATCH:?set PGPORT_SCRATCH} -U books_app -d bookserp -X -q -t -A "$@"; }
OWN() { psql -h 127.0.0.1 -p ${PGPORT_SCRATCH:?set PGPORT_SCRATCH} -U books -d bookserp -X -q -t -A "$@"; }
A=$(OWN -c "select id from companies where name='Demo Company A'")
B=$(OWN -c "select id from companies where name='Demo Company B'")
U=$(OWN -c "select id from users limit 1")
CASH=$(OWN -c "select id from ledgers where company_id='$A' and name='Cash' limit 1")
PARTY=$(OWN -c "select id from parties where company_id='$A' and party_type in ('supplier','both') limit 1")
FY=$(OWN -c "select id from financial_years where company_id='$A' order by start_date desc limit 1")
CAT=$(OWN -c "select id from expense_categories where company_id='$A' limit 1")
LEDGER=$(OWN -c "select ledger_id from expense_categories where company_id='$A' and ledger_id is not null limit 1")
CATB=$(OWN -c "select id from expense_categories where company_id='$B' limit 1")
BCASH=$(OWN -c "select id from ledgers where company_id='$B' and name='Cash' limit 1")
VOUCHER=$(OWN -c "select id from vouchers where company_id='$A' limit 1")
echo "A cash=$CASH party=$PARTY fy=$FY cat=$CAT ledger=$LEDGER voucher=$VOUCHER"
H="company_id,status,date,payment_mode,vendor_state_code,vendor_registered,place_of_supply,tax_regime,created_by"
HV="'$A','draft','2026-05-10'"
run() { # label, sql  -> prints the first ERROR line or OK
  local label="$1"; shift
  out=$(PA -c "select set_config('app.company_id','${CO:-$A}',false)" -c "$*" 2>&1 >/dev/null | head -2 | tr '\n' ' ')
  [ -z "$out" ] && echo "  [OK, no error] $label" || echo "  $label => $out"
}
echo "-- AC3 constraint cases"
run "paid without paid_from_ledger_id" "insert into expenses ($H) values ($HV,'paid','27',false,'27','intra','$U')"
run "payable without party_id" "insert into expenses ($H) values ($HV,'payable','27',false,'27','intra','$U')"
run "posted without voucher_id" "insert into expenses ($H,number,paid_from_ledger_id) values ('$A','posted','2026-05-10','paid','27',false,'27','intra','$U','EXP/X/1','$CASH')"
EXP=$(OWN -c "insert into expenses (company_id,status,date,payment_mode,paid_from_ledger_id,vendor_state_code,vendor_registered,place_of_supply,tax_regime,created_by) values ('$A','draft','2026-05-10','paid','$CASH','27',false,'27','intra','$U') returning id")
echo "draft expense (owner insert) = $EXP"
run "line no tax_rate_id with reverse_charge=true" "insert into expense_lines (company_id,expense_id,line_no,category_id,category_name,ledger_id,amount,taxable_amount,line_total,reverse_charge) values ('$A','$EXP',1,'$CAT','c','$LEDGER',10,10,10,true)"
run "valid line under draft (control, should be OK)" "insert into expense_lines (company_id,expense_id,line_no,category_id,category_name,ledger_id,amount,taxable_amount,line_total) values ('$A','$EXP',1,'$CAT','c','$LEDGER',10,10,10)"
# voided row, posted row via owner (guards still fire for owner: triggers apply to all roles)
OWN -c "insert into expense_lines (company_id,expense_id,line_no,category_id,category_name,ledger_id,amount,taxable_amount,line_total) values ('$A','$EXP',1,'$CAT','c','$LEDGER',10,10,10)"
OWN -c "update expenses set status='posted', number='EXP/T/1', series_key='expenses.expense', financial_year_id='$FY', voucher_id='$VOUCHER', grand_total=10, taxable_total=10, gross_total=10, posted_at=now() where id='$EXP'" 
echo "posted status: $(OWN -c "select status from expenses where id='$EXP'")"
run "insert a line under a POSTED expense" "insert into expense_lines (company_id,expense_id,line_no,category_id,category_name,ledger_id,amount,taxable_amount,line_total) values ('$A','$EXP',2,'$CAT','c','$LEDGER',5,5,5)"
run "edit a posted expense (notes)" "update expenses set notes='x' where id='$EXP'"
OWN -c "update expenses set status='voided', voided_at=now(), voided_by='$U', void_reason='t' where id='$EXP'"
echo "voided status: $(OWN -c "select status from expenses where id='$EXP'")"
run "update a VOIDED expense" "update expenses set notes='y' where id='$EXP'"
run "DELETE FROM expenses" "delete from expenses where id='$EXP'"
run "DELETE FROM expense_receipts" "delete from expense_receipts"
run "DELETE FROM expense_recurring_profiles" "delete from expense_recurring_profiles"
echo "-- duplicate posted vendor bill (party, FY, normalised key)"
mk() { OWN -c "insert into expenses (company_id,status,date,payment_mode,party_id,vendor_state_code,vendor_registered,place_of_supply,tax_regime,created_by,vendor_bill_number,vendor_bill_key,vendor_bill_date,vendor_bill_fy_id,number,series_key,financial_year_id,voucher_id,posted_at) values ('$A','posted','2026-05-10','payable','$PARTY','27',false,'27','intra','$U','$1','$2','2026-05-09','$FY','$3','expenses.expense','$FY','$VOUCHER',now()) returning id" 2>&1 | head -2; }
echo "first:  $(mk 'INV 001' 'inv001' 'EXP/T/11')"
echo "second same normalised key: $(mk 'inv  001' 'inv001' 'EXP/T/12')"
echo "-- receipts sha256 uniqueness"
SHA=$(printf 'a%.0s' {1..64})
mr() { OWN -c "insert into expense_receipts (company_id,storage_key,file_name,content_type,size_bytes,sha256,uploaded_by) values ('$A','$1','r.pdf','application/pdf',10,'$SHA','$U') returning id" 2>&1 | head -2; }
echo "first:  $(mr k1)"
echo "second: $(mr k2)"
echo "-- RLS: company B invisible / insert fails WITH CHECK (session = A)"
OWN -c "insert into expenses (company_id,status,date,payment_mode,paid_from_ledger_id,vendor_state_code,vendor_registered,place_of_supply,tax_regime,created_by) values ('$B','draft','2026-05-10','paid','$BCASH','27',false,'27','intra','$U')" >/dev/null
echo "owner sees total expenses: $(OWN -c 'select count(*) from expenses') ; books_app (A) sees: $(PA -c "select set_config('app.company_id','$A',false)" -c 'select count(*) from expenses' | tail -1) ; books_app (A) sees B rows: $(PA -c "select set_config('app.company_id','$A',false)" -c "select count(*) from expenses where company_id='$B'" | tail -1)"
run "insert company B row as A" "insert into expenses ($H,paid_from_ledger_id) values ('$B','draft','2026-05-10','paid','27',false,'27','intra','$U','$BCASH')"
echo "no company set: books_app sees $(PA -c 'select count(*) from expenses')"
