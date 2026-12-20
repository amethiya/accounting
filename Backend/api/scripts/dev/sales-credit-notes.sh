#!/usr/bin/env bash
# T-1305 live check, acceptance criteria 1-8 (not a test suite, not shipped).
#
#   API=http://127.0.0.1:32417/api/v1 DB=postgresql://books:books@127.0.0.1:54731/bookserp \
#     bash scripts/dev/sales-credit-notes.sh
#
# Needs a migrated and seeded scratch stack, plus curl, jq, psql. Uses Demo Company A: it switches the company's
# review policy to `none` (self-managed) for AC1-4, 6-8 and restores `auto` for AC5. Everything it creates is T1305-named.
set -uo pipefail
API=${API:?set API}; DB=${DB:?set DB}
PW='Demo@12345'; PASS=0; FAIL=0
sql() { psql "$DB" -Atq -c "$1"; }
A=$(sql "select id from companies where name='Demo Company A'")
login() { curl -s -X POST "$API/auth/login" -H 'content-type: application/json' -d "{\"email\":\"demo-$1@demo.booksERP.test\",\"password\":\"$PW\"}" | jq -r .accessToken; }
OWNER=$(login business-owner); SALES=$(login sales-user); MGR=$(login ca-manager)
call() { local out; out=$(curl -s -w '\n%{http_code}' -X "$3" "$API$4" -H "authorization: Bearer $1" -H "x-company-id: $2" -H 'content-type: application/json' ${5:+-d "$5"}); CODE=${out##*$'\n'}; BODY=${out%$'\n'*}; }
check() { local ok=1; [ "$CODE" = "$2" ] || ok=0
  if [ -n "${3:-}" ]; then [ "$(echo "$BODY" | jq -r "$3")" = "$4" ] || ok=0; fi
  if [ $ok = 1 ]; then PASS=$((PASS+1)); echo "PASS  $1  [$CODE]"; else FAIL=$((FAIL+1)); echo "FAIL  $1  [$CODE] ${3:-} expected ${4:-} :: $(echo "$BODY" | head -c 600)"; fi; }
restore() { sql "update company_settings set review_policy='auto' where company_id='$A'"; }
trap restore EXIT

TODAY=$(sql "select ((now() at time zone 'Asia/Kolkata')::date)::text")
YESTERDAY=$(sql "select ('$TODAY'::date - 1)::text")
sql "update company_settings set review_policy='none' where company_id='$A'"

R18=$(sql "select id from tax_rates where company_id='$A' and rate=18 limit 1"); R12=$(sql "select id from tax_rates where company_id='$A' and rate=12 limit 1")
call "$OWNER" "$A" POST /masters/items "{\"name\":\"T1305 Goods $RANDOM\",\"itemType\":\"goods\",\"unit\":\"NOS\",\"hsnCode\":\"8501\",\"taxRateId\":\"$R18\",\"openingStock\":\"10\",\"openingStockRate\":\"100\"}"; GOODS=$(echo "$BODY" | jq -r .id)
call "$OWNER" "$A" POST /masters/items "{\"name\":\"T1305 Service $RANDOM\",\"itemType\":\"service\",\"unit\":\"HRS\",\"taxRateId\":\"$R12\"}"; SERVICE=$(echo "$BODY" | jq -r .id)
call "$OWNER" "$A" POST /masters/parties "{\"name\":\"T1305 Customer $RANDOM\",\"partyType\":\"customer\",\"stateCode\":\"27\"}"; CUST=$(echo "$BODY" | jq -r .id)
LINES="[{\"itemId\":\"$GOODS\",\"quantity\":\"3\",\"rate\":\"1250.0000\",\"discount\":{\"kind\":\"percent\",\"value\":\"10\"}},{\"itemId\":\"$SERVICE\",\"quantity\":\"1\",\"rate\":\"999.99\"}]"
newinv() { call "$OWNER" "$A" POST /sales/invoices "{\"date\":\"$TODAY\",\"customerId\":\"$CUST\",${1:+$1,}\"lines\":$LINES,\"post\":true,\"confirmed\":true}"; INV=$(echo "$BODY" | jq -r .document.id); }
# Net stock effect of INV1 and its credit notes (opening stock is virtual, so this is a delta, not the on-hand).
onhand() { sql "select coalesce(sum(case when direction='in' then quantity else -quantity end),0) from stock_movements where voided_at is null and (source_id='$INV1' or source_id in (select id from sales_documents where original_invoice_id='$INV1'))"; }

echo "--- fixtures: E1 invoice (intra), posted"
newinv; check "invoice posted" 201 .document.status posted
INV1=$INV; INVN=$(echo "$BODY" | jq -r .document.number); LA=$(echo "$BODY" | jq -r '.document.lines[0].id'); LB=$(echo "$BODY" | jq -r '.document.lines[1].id')
echo "      invoice $INVN, net stock after sale: $(onhand)"

echo "--- AC1 prefill"
call "$OWNER" "$A" POST "/sales/invoices/$INV/credit-note" '{"kind":"return"}'
check "create return draft" 201 .document.status draft
check "kind return" 201 .document.creditNoteKind return
check "two lines prefilled" 201 '.document.lines|length' 2
check "line a at full quantity" 201 '.document.lines[0].quantity' 3.0000
check "customer copied" 201 '.document.customer.id' "$CUST"
check "place of supply copied" 201 .document.placeOfSupply 27
check "original invoice" 201 .document.originalInvoice.number "$INVN"
CN1=$(echo "$BODY" | jq -r .document.id); V1=$(echo "$BODY" | jq -r .document.version)
check "full-remaining return = invoice taxable" 201 .document.totals.taxableTotal 4374.99
check "full-remaining return = invoice cgst" 201 .document.totals.cgstTotal 363.75
call "$OWNER" "$A" PUT "/sales/credit-notes/$CN1" "{\"expectedVersion\":$V1,\"date\":\"$TODAY\",\"kind\":\"return\",\"placeOfSupply\":\"29\",\"lines\":[{\"sourceLineId\":\"$LA\",\"quantity\":\"1\"}]}"
check "PUT with placeOfSupply -> 400" 400
call "$OWNER" "$A" PUT "/sales/credit-notes/$CN1" "{\"expectedVersion\":$V1,\"date\":\"$TODAY\",\"kind\":\"return\",\"lines\":[{\"sourceLineId\":\"$LA\",\"quantity\":\"1\"}]}"
check "PUT return 1 of 3 (no reason yet)" 200 .document.totals.taxableTotal 1125.00
echo "--- AC2 return 1 of 3, post"
check "cgst 101.25" 200 .document.totals.cgstTotal 101.25
check "sgst 101.25" 200 .document.totals.sgstTotal 101.25
check "round-off +0.50" 200 .document.totals.roundOff 0.50
check "grand 1328.00" 200 .document.totals.grandTotal 1328.00
V1=$(echo "$BODY" | jq -r .document.version)
call "$OWNER" "$A" POST "/sales/credit-notes/$CN1/post" "{\"expectedVersion\":$V1,\"confirmed\":true}"; check "post without reason -> 422" 422 .error.reason SALES_CREDIT_NOTE_REASON_REQUIRED
call "$OWNER" "$A" PUT "/sales/credit-notes/$CN1" "{\"expectedVersion\":$V1,\"date\":\"$TODAY\",\"kind\":\"return\",\"reason\":\"One unit damaged\",\"lines\":[{\"sourceLineId\":\"$LA\",\"quantity\":\"1\"}]}"; V1=$(echo "$BODY" | jq -r .document.version)
call "$OWNER" "$A" POST "/sales/credit-notes/$CN1/post" "{\"expectedVersion\":$V1,\"confirmed\":true}"
check "posted" 200 .document.status posted
check "number CN/<fy>/<seq>" 200 '.document.number|test("^CN/[0-9-]+/[0-9]{5}$")' true
CNN=$(echo "$BODY" | jq -r .document.number); VID=$(echo "$BODY" | jq -r .document.voucher.id)
check "voucher number = credit-note number" 200 .document.voucher.number "$CNN"
echo "      voucher:"; sql "select l.line_no, g.name, l.debit, l.credit from voucher_lines l join ledgers g on g.id=l.ledger_id where l.voucher_id='$VID' order by l.line_no"
sql "select 'voucher', voucher_type, status, number, source_type from vouchers where id='$VID'"
echo "      sums: $(sql "select sum(debit), sum(credit) from voucher_lines where voucher_id='$VID'")"
echo "      movements: $(sql "select kind, direction, quantity, unit_cost from stock_movements where source_id='$CN1' and voided_at is null")"
[ "$(sql "select count(*) from stock_movements where source_id='$CN1' and kind='sales_return_in' and voided_at is null")" = 1 ] && { PASS=$((PASS+1)); echo "PASS  one sales_return_in movement"; } || { FAIL=$((FAIL+1)); echo "FAIL  movement count"; }
[ "$(onhand)" = "-2.0000" ] && { PASS=$((PASS+1)); echo "PASS  stock: sold 3, returned 1 -> net -2"; } || { FAIL=$((FAIL+1)); echo "FAIL  net stock $(onhand)"; }
call "$OWNER" "$A" POST "/sales/credit-notes/$CN1/post" "{\"expectedVersion\":$V1,\"confirmed\":true}"; check "post again -> 409" 409
call "$OWNER" "$A" PUT "/sales/credit-notes/$CN1" "{\"expectedVersion\":$V1,\"date\":\"$TODAY\",\"kind\":\"return\",\"lines\":[{\"sourceLineId\":\"$LA\",\"quantity\":\"1\"}]}"; check "posted note not editable -> 409" 409

echo "--- AC3 remaining 2 units, then a third return"
call "$OWNER" "$A" POST "/sales/invoices/$INV/credit-note" '{"kind":"return"}'; CN2=$(echo "$BODY" | jq -r .document.id); V2=$(echo "$BODY" | jq -r .document.version)
check "prefill line a = remaining 2" 201 '.document.lines[0].quantity' 2.0000
call "$OWNER" "$A" PUT "/sales/credit-notes/$CN2" "{\"expectedVersion\":$V2,\"date\":\"$TODAY\",\"kind\":\"return\",\"reason\":\"Rest returned\",\"lines\":[{\"sourceLineId\":\"$LA\",\"quantity\":\"2\"}]}"
check "taxable 2250.00 = 3375.00 - 1125.00" 200 .document.totals.taxableTotal 2250.00
check "cgst = invoice - credited (202.50)" 200 .document.totals.cgstTotal 202.50
V2=$(echo "$BODY" | jq -r .document.version)
call "$OWNER" "$A" POST "/sales/credit-notes/$CN2/post" "{\"expectedVersion\":$V2,\"confirmed\":true}"; check "post remaining" 200 .document.status posted
call "$OWNER" "$A" POST "/sales/invoices/$INV/credit-note" '{"kind":"return"}'; CN3=$(echo "$BODY" | jq -r .document.id); V3=$(echo "$BODY" | jq -r .document.version)
check "prefill skips the fully returned line" 201 '.document.lines|length' 1
call "$OWNER" "$A" PUT "/sales/credit-notes/$CN3" "{\"expectedVersion\":$V3,\"date\":\"$TODAY\",\"kind\":\"return\",\"reason\":\"Third\",\"lines\":[{\"sourceLineId\":\"$LA\",\"quantity\":\"1\"}]}"
check "draft over-credit is a warning" 200 '.warnings[0].code' SALES_CREDIT_NOTE_EXCEEDS_INVOICE
V3=$(echo "$BODY" | jq -r .document.version)
call "$OWNER" "$A" POST "/sales/credit-notes/$CN3/post" "{\"expectedVersion\":$V3,\"confirmed\":true}"
check "third return -> 422 exceeds" 422 .error.reason SALES_CREDIT_NOTE_EXCEEDS_INVOICE
check "remaining 0" 422 '.error.params.remaining' 0
echo "      error: $(echo "$BODY" | jq -c .error)"
call "$OWNER" "$A" POST "/sales/credit-notes/$CN3/discard" "{\"expectedVersion\":$V3}"; check "discard the over-credit draft" 200 .document.status discarded

echo "--- AC4 adjustments"
call "$OWNER" "$A" POST "/sales/invoices/$INV/credit-note" '{"kind":"adjustment"}'; CN4=$(echo "$BODY" | jq -r .document.id); V4=$(echo "$BODY" | jq -r .document.version)
check "adjustment starts empty" 201 '.document.lines|length' 0
call "$OWNER" "$A" PUT "/sales/credit-notes/$CN4" "{\"expectedVersion\":$V4,\"date\":\"$TODAY\",\"kind\":\"adjustment\",\"reason\":\"Price difference\",\"lines\":[{\"sourceLineId\":\"$LB\",\"amount\":\"100.00\"}]}"
check "taxable 100.00" 200 .document.totals.taxableTotal 100.00
check "intra: cgst 6.00" 200 .document.totals.cgstTotal 6.00
check "intra: sgst 6.00" 200 .document.totals.sgstTotal 6.00
check "intra: igst 0" 200 .document.totals.igstTotal 0.00
check "value line" 200 '.document.lines[0].lineKind' value
V4=$(echo "$BODY" | jq -r .document.version)
call "$OWNER" "$A" POST "/sales/credit-notes/$CN4/post" "{\"expectedVersion\":$V4,\"confirmed\":true}"; check "adjustment posted" 200 .document.status posted
[ "$(sql "select count(*) from stock_movements where source_id='$CN4'")" = 0 ] && { PASS=$((PASS+1)); echo "PASS  adjustment moved no stock"; } || { FAIL=$((FAIL+1)); echo "FAIL  adjustment stock"; }
call "$OWNER" "$A" POST "/sales/invoices/$INV/credit-note" '{"kind":"adjustment"}'; CN5=$(echo "$BODY" | jq -r .document.id); V5=$(echo "$BODY" | jq -r .document.version)
call "$OWNER" "$A" PUT "/sales/credit-notes/$CN5" "{\"expectedVersion\":$V5,\"date\":\"$TODAY\",\"kind\":\"adjustment\",\"reason\":\"Too much\",\"lines\":[{\"sourceLineId\":\"$LB\",\"amount\":\"900.00\"}]}"
V5=$(echo "$BODY" | jq -r .document.version)
call "$OWNER" "$A" POST "/sales/credit-notes/$CN5/post" "{\"expectedVersion\":$V5,\"confirmed\":true}"
check "adjustment above remaining taxable (899.99) -> 422" 422 .error.reason SALES_CREDIT_NOTE_EXCEEDS_INVOICE
check "remaining 899.99" 422 '.error.params.remaining' 899.99
call "$OWNER" "$A" POST "/sales/credit-notes/$CN5/discard" "{\"expectedVersion\":$V5}"
echo "      inter-state invoice (POS 29)"
newinv '"placeOfSupply":"29"'; INVI=$INV; INV=$INV1; LIB=$(echo "$BODY" | jq -r '.document.lines[1].id')
call "$OWNER" "$A" POST "/sales/invoices/$INVI/credit-note" '{"kind":"adjustment"}'; CN6=$(echo "$BODY" | jq -r .document.id); V6=$(echo "$BODY" | jq -r .document.version)
call "$OWNER" "$A" PUT "/sales/credit-notes/$CN6" "{\"expectedVersion\":$V6,\"date\":\"$TODAY\",\"kind\":\"adjustment\",\"reason\":\"Inter\",\"lines\":[{\"sourceLineId\":\"$LIB\",\"amount\":\"100.00\"}]}"
check "inter: igst 12.00" 200 .document.totals.igstTotal 12.00
check "inter: no cgst" 200 .document.totals.cgstTotal 0.00
V6=$(echo "$BODY" | jq -r .document.version)
call "$OWNER" "$A" POST "/sales/credit-notes/$CN6/post" "{\"expectedVersion\":$V6,\"confirmed\":true}"; check "inter adjustment posted" 200 .document.status posted

echo "--- AC7 date before invoice"
call "$OWNER" "$A" POST "/sales/invoices/$INVI/credit-note" '{"kind":"adjustment"}'; CN7=$(echo "$BODY" | jq -r .document.id); V7=$(echo "$BODY" | jq -r .document.version)
call "$OWNER" "$A" PUT "/sales/credit-notes/$CN7" "{\"expectedVersion\":$V7,\"date\":\"$YESTERDAY\",\"kind\":\"adjustment\",\"reason\":\"Early\",\"lines\":[{\"sourceLineId\":\"$LIB\",\"amount\":\"10.00\"}]}"
check "dated before invoice -> 422" 422 .error.reason SALES_CREDIT_NOTE_DATE_BEFORE_INVOICE
call "$OWNER" "$A" POST "/sales/credit-notes/$CN7/discard" "{\"expectedVersion\":$V7}"
call "$OWNER" "$A" POST "/sales/invoices/$(sql "select id from sales_documents where company_id='$A' and doc_type='sales_invoice' and status='draft' limit 1")/credit-note" '{"kind":"return"}'; check "credit note from a draft invoice -> 422" 422 .error.reason SALES_CREDIT_NOTE_INVOICE_INVALID

echo "--- AC8 invoice detail"
call "$OWNER" "$A" GET "/sales/invoices/$INV"
check "line a credited quantity 3" 200 '.lines[0].creditedQuantity' 3.0000
check "line a credited taxable 3375.00" 200 '.lines[0].creditedTaxable' 3375.00
check "line b credited taxable 100.00" 200 '.lines[1].creditedTaxable' 100.00
check "credit notes under links.targets" 200 '[.links.targets[]|select(.docType=="credit_note" and .status=="posted")]|length' 3
call "$OWNER" "$A" GET "/sales/credit-notes?invoiceId=$INV&kind=return"; check "list filtered by invoice and kind" 200 '.data|length' 3
check "list: rows are credit notes" 200 '[.data[]|select(.docType=="credit_note")]|length' 3
call "$OWNER" "$A" GET "/sales/credit-notes/$CN1"; check "detail" 200 .id "$CN1"

echo "--- AC6 void"
call "$OWNER" "$A" POST "/sales/invoices/$INV/void" "{\"expectedVersion\":$(echo "$(curl -s "$API/sales/invoices/$INV" -H "authorization: Bearer $OWNER" -H "x-company-id: $A" | jq -r .version)"),\"reason\":\"try\"}"
check "void invoice with live credit notes -> 409" 409 .error.reason SALES_DOCUMENT_HAS_DEPENDENTS
check "dependents say credit_note" 409 '.error.params.documentType' credit_note
call "$OWNER" "$A" GET "/sales/credit-notes/$CN2"; V2=$(echo "$BODY" | jq -r .version)
call "$OWNER" "$A" POST "/sales/credit-notes/$CN2/void" "{\"expectedVersion\":$V2,\"reason\":\"Customer kept the goods\"}"; check "void credit note" 200 .document.status voided
[ "$(onhand)" = "-2.0000" ] && { PASS=$((PASS+1)); echo "PASS  stock reversed (net back to -2)"; } || { FAIL=$((FAIL+1)); echo "FAIL  net stock after void $(onhand)"; }
call "$OWNER" "$A" GET "/sales/invoices/$INV"; check "remaining restored: credited quantity 1" 200 '.lines[0].creditedQuantity' 1.0000
echo "      voided voucher: $(sql "select status from vouchers where source_id='$CN2'")"
call "$OWNER" "$A" GET "/accounting/trial-balance?dateFrom=$TODAY&dateTo=$TODAY"; check "trial balance balanced" 200 .balanced true

echo "--- AC5 review: sales user submits an adjustment, the firm approves"
sql "update company_settings set review_policy='auto' where company_id='$A'"
newinv_sales() { call "$SALES" "$A" POST /sales/invoices "{\"date\":\"$TODAY\",\"customerId\":\"$CUST\",\"lines\":$LINES}"; }
newinv_sales; INVR=$(echo "$BODY" | jq -r .document.id); VR=$(echo "$BODY" | jq -r .document.version)
call "$SALES" "$A" POST /review/submissions "{\"documentType\":\"sales_invoice\",\"documentId\":\"$INVR\",\"documentVersion\":$VR}"; RI=$(echo "$BODY" | jq -r .item.id); RIV=$(echo "$BODY" | jq -r .item.version)
call "$MGR" "$A" POST "/review/items/$RI/open" '{}'; call "$MGR" "$A" GET "/review/items/$RI"; RIV=$(echo "$BODY" | jq -r .item.version)
call "$MGR" "$A" POST "/review/items/$RI/approve" "{\"expectedVersion\":$RIV,\"confirmed\":true}"; check "fixture invoice approved by the firm" 200 .item.state posted
LRA=$(curl -s "$API/sales/invoices/$INVR" -H "authorization: Bearer $SALES" -H "x-company-id: $A" | jq -r '.lines[1].id')
call "$SALES" "$A" POST "/sales/invoices/$INVR/credit-note" '{"kind":"adjustment"}'; check "sales user creates the draft" 201 .document.status draft
CNR=$(echo "$BODY" | jq -r .document.id); VRN=$(echo "$BODY" | jq -r .document.version)
call "$SALES" "$A" PUT "/sales/credit-notes/$CNR" "{\"expectedVersion\":$VRN,\"date\":\"$TODAY\",\"kind\":\"adjustment\",\"reason\":\"Discount agreed\",\"lines\":[{\"sourceLineId\":\"$LRA\",\"amount\":\"100.00\"}]}"; VRN=$(echo "$BODY" | jq -r .document.version)
call "$SALES" "$A" POST "/sales/credit-notes/$CNR/post" "{\"expectedVersion\":$VRN,\"confirmed\":true}"; check "sales user cannot post directly -> 403" 403
call "$SALES" "$A" POST /review/submissions "{\"documentType\":\"credit_note\",\"documentId\":\"$CNR\",\"documentVersion\":$VRN}"
check "submitted" 201 .item.state submitted
RC=$(echo "$BODY" | jq -r .item.id)
echo "      snapshot fields: $(sql "select string_agg((f->>'key')||'='||coalesce(f->>'display',f->>'value',''), '; ') from (select snapshot from review_events where review_item_id='$RC' and snapshot is not null order by created_at limit 1) e, jsonb_array_elements(e.snapshot->'fields') f")"
echo "      line columns: $(sql "select string_agg(c->>'key', ',') from (select snapshot from review_events where review_item_id='$RC' and snapshot is not null order by created_at limit 1) e, jsonb_array_elements(e.snapshot->'tables'->0->'columns') c")"
call "$SALES" "$A" GET "/sales/credit-notes/$CNR"; check "number allocated on submit" 200 '.number|test("^CN/")' true
CNRN=$(echo "$BODY" | jq -r .number)
call "$MGR" "$A" POST "/review/items/$RC/open" '{}'; call "$MGR" "$A" GET "/review/items/$RC"; RCV=$(echo "$BODY" | jq -r .item.version)
call "$MGR" "$A" POST "/review/items/$RC/approve" "{\"expectedVersion\":$RCV,\"confirmed\":true}"; check "firm approves -> posted" 200 .item.state posted
call "$MGR" "$A" GET "/sales/credit-notes/$CNR"; check "credit note posted" 200 .status posted
check "voucher number = credit-note number" 200 .voucher.number "$CNRN"
echo "      note $CNRN voucher $(echo "$BODY" | jq -r .voucher.number)"
call "$MGR" "$A" GET "/accounting/trial-balance?dateFrom=$TODAY&dateTo=$TODAY"; check "trial balance balanced after approval" 200 .balanced true

echo; echo "PASS=$PASS FAIL=$FAIL"
