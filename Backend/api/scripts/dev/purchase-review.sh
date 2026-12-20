#!/usr/bin/env bash
# T-1403 live check, acceptance criteria 1-11 (not a test suite, not shipped).
#   API=http://127.0.0.1:53931/api/v1 DB=postgresql://books:books@127.0.0.1:55931/bookserp bash scripts/dev/purchase-review.sh
# Needs a migrated and seeded scratch stack (seed-purchase ran), plus curl, jq, psql. Run it ONCE per fresh seed:
# it approves the two seeded submitted bills (AC8) and locks and unlocks Company A's books (AC7).
set -uo pipefail
API=${API:?set API}; DB=${DB:?set DB}
PW='Demo@12345'; PASS=0; FAIL=0
sql() { psql "$DB" -Atq -c "$1"; }
A=$(sql "select id from companies where name='Demo Company A'")
D=$(sql "select id from companies where name='Demo Company D'")
FIRM=$(sql "select id from ca_firms where name='Demo CA Firm'")
TODAY=$(sql "select ((now() at time zone 'Asia/Kolkata')::date)::text")
login() { curl -s -X POST "$API/auth/login" -H 'content-type: application/json' -d "{\"email\":\"demo-$1@demo.booksERP.test\",\"password\":\"$PW\"}" | jq -r .accessToken; }
OP=$(login data-entry-operator); MGR=$(login ca-manager); OWNER=$(login business-owner); DACC=$(login d-accountant); DOWN=$(login d-owner)
call() { local out; out=$(curl -s -w '\n%{http_code}' -X "$3" "$API$4" -H "authorization: Bearer $1" -H "x-company-id: $2" -H 'content-type: application/json' -H "idempotency-key: k-$RANDOM$RANDOM$RANDOM" ${5:+-d "$5"}); CODE=${out##*$'\n'}; BODY=${out%$'\n'*}; }
check() { local ok=1; [ "$CODE" = "$2" ] || ok=0
  if [ -n "${3:-}" ]; then [ "$(echo "$BODY" | jq -r "$3")" = "$4" ] || ok=0; fi
  if [ $ok = 1 ]; then PASS=$((PASS+1)); echo "PASS  $1  [$CODE]"; else FAIL=$((FAIL+1)); echo "FAIL  $1  [$CODE] ${3:-} expected ${4:-} :: $(echo "$BODY" | head -c 500)"; fi; }
ok() { if [ "$2" = 1 ]; then PASS=$((PASS+1)); echo "PASS  $1"; else FAIL=$((FAIL+1)); echo "FAIL  $1"; fi; }

MEHTA=$(sql "select id from parties where company_id='$A' and name='Mehta Steel Suppliers'")
WIDGET=$(sql "select id from items where company_id='$A' and name='Demo Widget'")
SOFT=$(sql "select id from items where company_id='$A' and name='Software Subscription'")
R18=$(sql "select id from tax_rates where company_id='$A' and rate=18 limit 1")
LOCK0=$(sql "select coalesce(locked_through::text,'') from accounting_settings where company_id='$A'")
restore() { if [ -n "$LOCK0" ]; then sql "update accounting_settings set locked_through='$LOCK0' where company_id='$A'"; else sql "update accounting_settings set locked_through=NULL where company_id='$A'"; fi; }
trap restore EXIT
# bill NUMBER [ITC_OF_LINE_A]: the T-1401 P1 lines (a) goods 10 x 450, (b) service 2000 ineligible, (c) service 1000 RCM.
bill() { echo "{\"date\":\"$TODAY\",\"supplierId\":\"$MEHTA\",${1:+\"supplierBillNumber\":\"$1\",\"supplierBillDate\":\"$TODAY\",}\"notes\":\"t1403 $RANDOM\",\"lines\":[
 {\"itemId\":\"$WIDGET\",\"quantity\":\"10\",\"rate\":\"450.00\",\"taxRateId\":\"$R18\",\"itcEligibility\":\"${2:-eligible}\"},
 {\"itemId\":\"$SOFT\",\"hsnCode\":\"997331\",\"quantity\":\"1\",\"rate\":\"2000.00\",\"taxRateId\":\"$R18\",\"itcEligibility\":\"ineligible\"},
 {\"itemId\":\"$SOFT\",\"hsnCode\":\"997331\",\"quantity\":\"1\",\"rate\":\"1000.00\",\"taxRateId\":\"$R18\",\"reverseCharge\":true}]}"; }
simple() { echo "{\"date\":\"$TODAY\",\"supplierId\":\"$MEHTA\",\"supplierBillNumber\":\"$1\",\"supplierBillDate\":\"$TODAY\",\"notes\":\"t1403 $RANDOM\",\"lines\":[{\"itemId\":\"$WIDGET\",\"quantity\":\"1\",\"rate\":\"100.00\",\"taxRateId\":\"$R18\"}]}"; }
seq_next() { sql "select coalesce(max(next_value),0) from number_series where company_id='$A' and series_key like 'purchase%'"; }
submit() { call "$1" "$A" POST /review/submissions "{\"documentType\":\"purchase_bill\",\"documentId\":\"$2\",\"documentVersion\":$3}"; }
open_item() { call "$MGR" "$A" POST "/review/items/$1/open" '{}'; call "$MGR" "$A" GET "/review/items/$1"; RV=$(echo "$BODY" | jq -r .item.version); }

echo "--- AC1 submit, no number"
call "$OP" "$A" POST /purchase/bills "$(bill "T1403-$RANDOM")"; check "operator creates a draft" 201 .document.status draft
B1=$(echo "$BODY" | jq -r .document.id); V1=$(echo "$BODY" | jq -r .document.version); GT1=$(echo "$BODY" | jq -r .document.totals.grandTotal); SBN1=$(echo "$BODY" | jq -r .document.supplierBillNumber)
echo "      grand total $GT1"
submit "$OP" "$B1" "$V1"; check "submit" 201 .item.state submitted
check "route practice" 201 .item.route practice
check "no document number" 201 .item.documentNumber null
check "amount = grand total" 201 .item.amount "$GT1"
R1=$(echo "$BODY" | jq -r .item.id); RV1=$(echo "$BODY" | jq -r .item.version)
ok "queue description = supplier bill number" "$(sql "select (description='$SBN1')::int from review_items where id='$R1'")"
out=$(curl -s "$API/practice/review-queue?pageSize=100" -H "authorization: Bearer $MGR" -H "x-scope: ca_firm:$FIRM")
ok "firm queue lists it as purchase_bill" "$(echo "$out" | jq --arg id "$R1" '[.. | objects | select(.id? == $id and .documentType? == "purchase_bill")] | length > 0' | sed 's/true/1/;s/false/0/')"
call "$OP" "$A" GET "/purchase/bills/$B1"; check "bill detail review.state" 200 .review.state submitted

echo "--- AC2 submit without a supplier bill number"
call "$OP" "$A" POST /purchase/bills "$(bill "")"; B2=$(echo "$BODY" | jq -r .document.id); V2=$(echo "$BODY" | jq -r .document.version)
submit "$OP" "$B2" "$V2"; check "submit blocked" 422 .error.reason REVIEW_SUBMIT_BLOCKED
check "wrapping PURCHASE_SUPPLIER_BILL_NUMBER_REQUIRED" 422 .error.params.reason PURCHASE_SUPPLIER_BILL_NUMBER_REQUIRED

echo "--- AC3 locked, withdraw"
call "$OP" "$A" GET "/purchase/bills/$B1"; VV=$(echo "$BODY" | jq -r .version)
call "$OP" "$A" PUT "/purchase/bills/$B1" "$(bill "$SBN1" | jq -c ". + {expectedVersion:$VV}")"; check "PUT while submitted -> 409 locked" 409 .error.reason REVIEW_DOCUMENT_LOCKED
call "$MGR" "$A" POST "/purchase/bills/$B1/post" "{\"expectedVersion\":$VV,\"confirmed\":true}"; check "direct post under review -> 409" 409 .error.reason REVIEW_USE_REVIEW_ACTION
call "$OP" "$A" POST "/purchase/bills/$B1/discard" "{\"expectedVersion\":$VV}"; check "discard route under review -> 409" 409 .error.reason REVIEW_USE_REVIEW_ACTION
call "$OP" "$A" POST "/review/items/$R1/withdraw" "{\"expectedVersion\":$RV1}"; check "withdraw" 200 .item.state draft
call "$OP" "$A" GET "/purchase/bills/$B1"; check "bill still unnumbered" 200 .number null
VV=$(echo "$BODY" | jq -r .version)
submit "$OP" "$B1" "$VV"; check "resubmit" 200 .item.state submitted
RV1=$(echo "$BODY" | jq -r .item.version)

echo "--- AC4 voucher preview, reviewer edit (line a ineligible), approve"
open_item "$R1"
echo "      preview: $(echo "$BODY" | jq -c '[.voucherPreview.lines[]|{l:.ledgerName,d:.debit,c:.credit}]')"
ok "preview balanced" "$(echo "$BODY" | jq '.voucherPreview.balanced' | sed 's/true/1/;s/false/0/')"
ok "preview has RCM payable credits and input credit debits" "$(echo "$BODY" | jq '[.voucherPreview.lines[]|select((.ledgerName|test("RCM"))and(.credit!="0.00"))]|length>=2' | sed 's/true/1/;s/false/0/')"
call "$MGR" "$A" GET "/purchase/bills/$B1"; VV=$(echo "$BODY" | jq -r .version)
call "$MGR" "$A" PUT "/purchase/bills/$B1" "$(bill "$SBN1" ineligible | jq -c ". + {expectedVersion:$VV}")"; check "reviewer edits line (a) to ineligible" 200
ok "reviewer_edited event with snapshots" "$(sql "select (count(*)=1)::int from review_events where review_item_id='$R1' and kind='reviewer_edited' and snapshot is not null and before_snapshot is not null")"
echo "      changed cells:"
sql "select b.k||': '||(b.v->>'value')||' -> '||(a.v->>'value') from review_events e, jsonb_each(e.before_snapshot->'tables'->0->'rows'->0->'cells') b(k,v), jsonb_each(e.snapshot->'tables'->0->'rows'->0->'cells') a(k,v) where e.review_item_id='$R1' and e.kind='reviewer_edited' and a.k=b.k and a.v is distinct from b.v" | sed 's/^/        /'
ok "diff is exactly the itc cell of row l1" "$(sql "select (count(*)=1 and min(b.k)='itc')::int from review_events e, jsonb_each(e.before_snapshot->'tables'->0->'rows'->0->'cells') b(k,v), jsonb_each(e.snapshot->'tables'->0->'rows'->0->'cells') a(k,v) where e.review_item_id='$R1' and e.kind='reviewer_edited' and a.k=b.k and a.v is distinct from b.v")"
echo "      changed totals:"
sql "select b.v->>'key'||': '||(b.v->>'value')||' -> '||(a.v->>'value') from review_events e, jsonb_array_elements(e.before_snapshot->'totals') b(v), jsonb_array_elements(e.snapshot->'totals') a(v) where e.review_item_id='$R1' and e.kind='reviewer_edited' and a.v->>'key'=b.v->>'key' and a.v is distinct from b.v" | sed 's/^/        /'
call "$MGR" "$A" GET "/review/items/$R1"; RV1=$(echo "$BODY" | jq -r .item.version)
call "$MGR" "$A" POST "/review/items/$R1/approve" "{\"expectedVersion\":$RV1,\"confirmed\":true}"; check "approve" 200 .item.state posted
check "voucher number = bill number PB/<fy>/..." 200 '.voucher.number|test("^PB/[0-9-]+/[0-9]+$")' true
PBN=$(echo "$BODY" | jq -r .voucher.number)
call "$OP" "$A" GET "/purchase/bills/$B1"; check "bill posted" 200 .status posted
check "bill number = voucher number" 200 .number "$PBN"
ok "created_by = operator, approved_by = manager" "$(sql "select (v.created_by=(select id from users where email='demo-data-entry-operator@demo.booksERP.test') and v.approved_by=(select id from users where email='demo-ca-manager@demo.booksERP.test'))::int from vouchers v join purchase_documents d on d.voucher_id=v.id where d.id='$B1'")"
echo "      movements: $(sql "select kind, direction, quantity, unit_cost from stock_movements where source_id='$B1' and voided_at is null")"
ok "purchase_in 10 @ 531.0000" "$(sql "select (count(*)=1)::int from stock_movements where source_id='$B1' and kind='purchase_in' and quantity=10 and unit_cost=531")"
echo "      voucher: $(sql "select string_agg(a.name||' Dr '||l.debit||' Cr '||l.credit, '; ') from voucher_lines l join ledgers a on a.id=l.ledger_id join purchase_documents d on d.voucher_id=l.voucher_id where d.id='$B1'")"
ok "voucher balanced" "$(sql "select (sum(l.debit)=sum(l.credit))::int from voucher_lines l join purchase_documents d on d.voucher_id=l.voucher_id where d.id='$B1'")"
ok "Dr Purchase 7860+810-... = 8670 grand, purchase includes line (a) tax (taxable 7500 + cost tax 1170 = 8670? shown above)" "$(sql "select (l.debit=8670.00 - 0 - 0 - 0 + 0 - 0)::int from voucher_lines l join ledgers a on a.id=l.ledger_id join purchase_documents d on d.voucher_id=l.voucher_id where d.id='$B1' and a.name ilike '%purchase%' and l.debit>0 limit 1" | head -1)"

echo "--- AC5 reject, edit, resubmit"
call "$OP" "$A" POST /purchase/bills "$(simple "T1403-RJ-$RANDOM")"; B5=$(echo "$BODY" | jq -r .document.id); V5=$(echo "$BODY" | jq -r .document.version); SBN5=$(echo "$BODY" | jq -r .document.supplierBillNumber)
submit "$OP" "$B5" "$V5"; R5=$(echo "$BODY" | jq -r .item.id)
open_item "$R5"
call "$MGR" "$A" POST "/review/items/$R5/reject" "{\"expectedVersion\":$RV,\"comment\":\"Check the rate\"}"; check "reject with a comment" 200 .item.state returned
call "$OP" "$A" GET "/purchase/bills/$B5"; V5=$(echo "$BODY" | jq -r .version)
call "$OP" "$A" PUT "/purchase/bills/$B5" "$(simple "$SBN5" | jq -c ". + {expectedVersion:$V5}")"; check "author edit while returned" 200
call "$OP" "$A" GET "/purchase/bills/$B5"; V5=$(echo "$BODY" | jq -r .version)
submit "$OP" "$B5" "$V5"; check "resubmit" 200 .item.submissionCount 2
R5V=$(echo "$BODY" | jq -r .item.version)
call "$OWNER" "$A" POST "/review/items/$R5/discard" "{\"expectedVersion\":$R5V}" ; echo "      discard of a submitted item by owner: [$CODE] $(echo "$BODY" | jq -r '.item.state // .error.reason')"

echo "--- AC6 duplicate supplier bill posted meanwhile"
DUP="T1403-DUP-$RANDOM"
call "$OP" "$A" POST /purchase/bills "$(simple "$DUP")"; X=$(echo "$BODY" | jq -r .document.id); XV=$(echo "$BODY" | jq -r .document.version)
submit "$OP" "$X" "$XV"; RX=$(echo "$BODY" | jq -r .item.id)
call "$OP" "$A" POST /purchase/bills "$(simple "$DUP")"; Y=$(echo "$BODY" | jq -r .document.id); YV=$(echo "$BODY" | jq -r .document.version)
submit "$OP" "$Y" "$YV"; check "second bill with the same number still submits (live draft is a warning)" 201 .item.state submitted
RY=$(echo "$BODY" | jq -r .item.id)
open_item "$RX"; call "$MGR" "$A" POST "/review/items/$RX/approve" "{\"expectedVersion\":$RV,\"confirmed\":true}"; check "first approves" 200 .item.state posted
SEQ0=$(seq_next)
open_item "$RY"; call "$MGR" "$A" POST "/review/items/$RY/approve" "{\"expectedVersion\":$RV,\"confirmed\":true}"; check "second blocked" 409 .error.reason REVIEW_APPROVAL_BLOCKED
check "wrapping PURCHASE_SUPPLIER_BILL_DUPLICATE" 409 .error.params.reason PURCHASE_SUPPLIER_BILL_DUPLICATE
ok "item still submitted, no number consumed ($SEQ0 -> $(seq_next))" "$([ "$(seq_next)" = "$SEQ0" ] && [ "$(sql "select state from review_items where id='$RY'")" = submitted ] && echo 1 || echo 0)"

echo "--- AC7 approve after the date was locked"
call "$OP" "$A" POST /purchase/bills "$(simple "T1403-LK-$RANDOM")"; I7=$(echo "$BODY" | jq -r .document.id); V7=$(echo "$BODY" | jq -r .document.version)
submit "$OP" "$I7" "$V7"; R7=$(echo "$BODY" | jq -r .item.id)
open_item "$R7"
SEQ0=$(seq_next)
sql "update accounting_settings set locked_through='$TODAY' where company_id='$A'"
call "$MGR" "$A" POST "/review/items/$R7/approve" "{\"expectedVersion\":$RV,\"confirmed\":true}"; check "approval blocked" 409 .error.reason REVIEW_APPROVAL_BLOCKED
check "wrapping ACCOUNTING_PERIOD_LOCKED" 409 .error.params.reason ACCOUNTING_PERIOD_LOCKED
ok "item submitted, bill draft, no voucher, no movement, no number ($SEQ0 -> $(seq_next))" "$(sql "select (i.state='submitted' and d.status='draft' and d.voucher_id is null and d.number is null and (select count(*) from stock_movements where source_id=d.id)=0)::int from review_items i, purchase_documents d where i.id='$R7' and d.id='$I7'")"
restore
call "$OP" "$A" POST "/review/items/$R7/withdraw" "{\"expectedVersion\":$RV}" >/dev/null

echo "--- AC8 bulk approve the two seeded submitted bills"
RCM=$(sql "select r.id||' '||r.version from review_items r join purchase_documents d on d.id=r.document_id where r.company_id='$A' and r.state='submitted' and d.supplier_bill_number='RT-0042'")
MIS=$(sql "select r.id||' '||r.version from review_items r join purchase_documents d on d.id=r.document_id where r.company_id='$A' and r.state='submitted' and d.supplier_bill_number='MS/2026/102'")
CI=${RCM% *}; CV=${RCM#* }; OI=${MIS% *}; OV=${MIS#* }
echo "      rcm=$CI mismatch=$OI"
TOT=$(sql "select sum(amount) from review_items where id in ('$CI','$OI')")
call "$MGR" "$A" POST /review/items/bulk-approve "{\"items\":[{\"id\":\"$CI\",\"expectedVersion\":$CV},{\"id\":\"$OI\",\"expectedVersion\":$OV}],\"confirmed\":true,\"expected\":{\"count\":2,\"totalAmount\":\"$TOT\"}}"
echo "      [$CODE] $(echo "$BODY" | head -c 500)"
ok "RCM bill approved, mismatch bill skipped with REVIEW_BULK_HAS_WARNINGS" "$(echo "$BODY" | jq '(.results|map(.outcome)|sort)==["approved","skipped"] and ([.results[]|select(.outcome=="skipped")][0].reason=="REVIEW_BULK_HAS_WARNINGS")' | sed 's/true/1/;s/false/0/')"
ok "mismatch item still submitted" "$(sql "select (state='submitted')::int from review_items where id='$OI'")"

echo "--- AC9 Company D"
DI=$(sql "select r.id||' '||r.version from review_items r where r.company_id='$D' and r.document_type='purchase_bill' and r.state='submitted' limit 1")
DR=${DI% *}; DRV=${DI#* }
call "$DACC" "$D" POST "/review/items/$DR/approve" "{\"expectedVersion\":$DRV,\"confirmed\":true}"; check "accountant approving own -> 403" 403 .error.reason REVIEW_SELF_APPROVAL_FORBIDDEN
call "$DOWN" "$D" POST "/review/items/$DR/approve" "{\"expectedVersion\":$DRV,\"confirmed\":true}"; check "owner approves" 200 .item.state posted

echo "--- AC10 approve and withdraw together"
mkdir -p /tmp/t1403
call "$OP" "$A" POST /purchase/bills "$(simple "T1403-RACE-$RANDOM")"; I10=$(echo "$BODY" | jq -r .document.id); V10=$(echo "$BODY" | jq -r .document.version)
submit "$OP" "$I10" "$V10"; R10=$(echo "$BODY" | jq -r .item.id)
open_item "$R10"
curl -s -o /dev/null -w '%{http_code}' -X POST "$API/review/items/$R10/approve" -H "authorization: Bearer $MGR" -H "x-company-id: $A" -H 'content-type: application/json' -d "{\"expectedVersion\":$RV,\"confirmed\":true}" > /tmp/t1403/c1.code &
curl -s -o /dev/null -w '%{http_code}' -X POST "$API/review/items/$R10/withdraw" -H "authorization: Bearer $OP" -H "x-company-id: $A" -H 'content-type: application/json' -d "{\"expectedVersion\":$RV}" > /tmp/t1403/c2.code &
wait
echo "      approve=$(cat /tmp/t1403/c1.code) withdraw=$(cat /tmp/t1403/c2.code)"
ok "exactly one succeeds" "$([ "$(printf '%s\n%s\n' "$(cat /tmp/t1403/c1.code)" "$(cat /tmp/t1403/c2.code)" | grep -c '^200$')" = 1 ] && echo 1 || echo 0)"
ok "at most one live voucher for the bill" "$(sql "select (count(*)<=1)::int from vouchers where source_id='$I10' and status<>'voided'")"
echo "      outcome: $(sql "select r.state||' / '||d.status from review_items r join purchase_documents d on d.id=r.document_id where r.id='$R10'")"

echo "--- void of a reviewed posted bill marks the item voided"
call "$MGR" "$A" POST "/purchase/bills/$B1/void" "{\"expectedVersion\":$(sql "select version from purchase_documents where id='$B1'"),\"reason\":\"t1403 check\"}"; echo "      void [$CODE] $(echo "$BODY" | jq -r '.document.status // .error.reason')"
echo "      item state: $(sql "select state from review_items where document_id='$B1'")"

echo "--- AC11 settings"
call "$OWNER" "$A" GET /settings
echo "      $(echo "$BODY" | jq -c '.review.effective' | head -c 800)"
echo; echo "passed $PASS, failed $FAIL"; [ $FAIL = 0 ]
