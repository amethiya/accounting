#!/usr/bin/env bash
# T-1304 live check, acceptance criteria 1-11 (not a test suite, not shipped).
#
#   API=http://127.0.0.1:53744/api/v1 DB=postgresql://books:books@127.0.0.1:55744/bookserp \
#     bash scripts/dev/sales-orders.sh
#
# Needs a scratch stack that is migrated and seeded, plus curl, jq, psql. Uses Demo Company A: it switches
# `sales_orders` off for AC1 and back on, and leaves everything it creates under a T1304 name. The review policy
# stays `auto` until AC5 (the three types are non-posting, so they resolve to `none`); from AC5 it is `none`
# so the owner can post the invoices directly, and it is restored to `auto` on exit.
set -uo pipefail
API=${API:?set API}; DB=${DB:?set DB}
PW='Demo@12345'; PASS=0; FAIL=0
sql() { psql "$DB" -Atq -c "$1"; }
A=$(sql "select id from companies where name='Demo Company A'")
login() { curl -s -X POST "$API/auth/login" -H 'content-type: application/json' -d "{\"email\":\"demo-$1@demo.booksERP.test\",\"password\":\"$PW\"}" | jq -r .accessToken; }
OWNER=$(login business-owner); SALES=$(login sales-user); CAMGR=$(login ca-manager)
call() { local out; out=$(curl -s -w '\n%{http_code}' -X "$3" "$API$4" -H "authorization: Bearer $1" -H "x-company-id: $2" -H 'content-type: application/json' ${6:+-H "$6"} ${5:+-d "$5"}); CODE=${out##*$'\n'}; BODY=${out%$'\n'*}; }
check() { local ok=1; [ "$CODE" = "$2" ] || ok=0
  if [ -n "${3:-}" ]; then [ "$(echo "$BODY" | jq -r "$3")" = "$4" ] || ok=0; fi
  if [ $ok = 1 ]; then PASS=$((PASS+1)); echo "PASS  $1  [$CODE]"; else FAIL=$((FAIL+1)); echo "FAIL  $1  [$CODE] ${3:-} expected ${4:-} :: $(echo "$BODY" | head -c 600)"; fi; }
feature() { sql "insert into company_feature_toggles (company_id, feature_key, enabled, updated_by) select '$A', '$1', $2, (select id from users where email='demo-business-owner@demo.booksERP.test') on conflict (company_id, feature_key) do update set enabled=$2"; }
on_hand() { sql "select coalesce(sum(case when direction='in' then quantity else -quantity end),0) from stock_movements where company_id='$A' and item_id='$1' and voided_at is null"; }

trap "sql \"update company_settings set review_policy='auto' where company_id='$A'\"" EXIT
TODAY=$(sql "select ((now() at time zone 'Asia/Kolkata')::date)::text")
R18=$(sql "select id from tax_rates where company_id='$A' and rate=18 limit 1")
call "$OWNER" "$A" POST /masters/items "{\"name\":\"T1304 G1 $RANDOM\",\"itemType\":\"goods\",\"unit\":\"NOS\",\"hsnCode\":\"8501\",\"taxRateId\":\"$R18\",\"openingStock\":\"100\",\"openingStockRate\":\"100\"}"; G1=$(echo "$BODY" | jq -r .id)
call "$OWNER" "$A" POST /masters/items "{\"name\":\"T1304 G2 $RANDOM\",\"itemType\":\"goods\",\"unit\":\"NOS\",\"hsnCode\":\"8501\",\"taxRateId\":\"$R18\",\"openingStock\":\"100\",\"openingStockRate\":\"100\"}"; G2=$(echo "$BODY" | jq -r .id)
call "$OWNER" "$A" POST /masters/parties "{\"name\":\"T1304 Customer $RANDOM\",\"partyType\":\"customer\",\"stateCode\":\"27\"}"; CUST=$(echo "$BODY" | jq -r .id)
call "$OWNER" "$A" POST /masters/parties "{\"name\":\"T1304 Other $RANDOM\",\"partyType\":\"customer\",\"stateCode\":\"27\"}"; CUST2=$(echo "$BODY" | jq -r .id)
LINES="[{\"itemId\":\"$G1\",\"quantity\":\"10\",\"rate\":\"150.00\"},{\"itemId\":\"$G2\",\"quantity\":\"6\",\"rate\":\"200.00\"}]"
body() { echo "{\"date\":\"$TODAY\",\"customerId\":\"$1\",${2:+$2,}\"lines\":${3:-$LINES}}"; }
convert() { call "$1" "$A" POST /sales/conversions "$2"; }

echo "--- AC1 quotation issued directly by the sales user; orders off -> 409"
feature sales_orders false
call "$SALES" "$A" POST /sales/quotations "$(body "$CUST" "\"issue\":true,\"validUntil\":\"$(sql "select ('$TODAY'::date+30)::text")\"")"
check "sales user creates and issues a quotation" 201 .document.status issued
check "number QT/<fy>/<seq>" 201 '.document.number|test("^QT/[0-9-]+/[0-9]{5}$")' true
check "outcome starts open" 201 .document.quotationOutcome open
check "derived status open" 201 .document.derivedStatus open
QT=$(echo "$BODY" | jq -r .document.id); QTV=$(echo "$BODY" | jq -r .document.version)
echo "      vouchers for it: $(sql "select count(*) from vouchers where source_id='$QT'")  movements: $(sql "select count(*) from stock_movements where source_id='$QT'")"
call "$SALES" "$A" POST /sales/orders "$(body "$CUST")"; check "orders off -> 409" 409 .error.reason SALES_FEATURE_DISABLED
call "$SALES" "$A" POST /sales/quotations "$(body "$CUST" "\"validUntil\":\"2000-01-01\"")"; check "validUntil before date -> 400" 400 .error.fieldIssues.validUntil[0].code DATE_RANGE_INVALID
feature sales_orders true

echo "--- AC2 quotation -> order"
convert "$SALES" "{\"targetType\":\"sales_order\",\"sources\":[{\"documentId\":\"$QT\"}]}"
check "draft order" 201 .document.status draft
check "two lines" 201 '.document.lines|length' 2
check "line 1 source" 201 '.document.lines[0].source.docType' quotation
check "same totals as the quotation" 201 .document.totals.grandTotal "$(sql "select grand_total from sales_documents where id='$QT'")"
SO=$(echo "$BODY" | jq -r .document.id); SOV=$(echo "$BODY" | jq -r .document.version)
call "$SALES" "$A" GET "/sales/quotations/$QT"; check "quotation accepted" 200 .quotationOutcome accepted; check "quotation derived converted" 200 .derivedStatus converted
call "$SALES" "$A" POST "/sales/quotations/$QT/outcome" "{\"outcome\":\"declined\",\"expectedVersion\":$(echo "$BODY" | jq -r .version)}"; check "converted quotation cannot be declined" 409 .error.reason SALES_QUOTATION_OUTCOME_INVALID

echo "--- AC3 order issued, half-delivered by a challan issued by the owner"
call "$SALES" "$A" POST "/sales/orders/$SO/issue" "{\"expectedVersion\":$SOV}"; check "order issued" 200 .document.status issued
check "order number SO/" 200 '.document.number|test("^SO/")' true
SOL1=$(echo "$BODY" | jq -r '.document.lines[0].id')
BEFORE=$(on_hand "$G1")
convert "$OWNER" "{\"targetType\":\"delivery_challan\",\"sources\":[{\"documentId\":\"$SO\",\"lines\":[{\"lineId\":\"$SOL1\",\"quantity\":\"5\"}]}]}"
check "draft challan, one line" 201 '.document.lines|length' 1
check "challan line quantity 5" 201 '.document.lines[0].quantity' 5.0000
CH1=$(echo "$BODY" | jq -r .document.id); CH1V=$(echo "$BODY" | jq -r .document.version)
call "$OWNER" "$A" POST "/sales/challans/$CH1/issue" "{\"expectedVersion\":$CH1V}"; check "challan issued" 200 .document.status issued
check "challan number DC/" 200 '.document.number|test("^DC/")' true
echo "      challan_out: $(sql "select kind, direction, quantity, unit_cost is null from stock_movements where source_id='$CH1' and voided_at is null")  on hand $BEFORE -> $(on_hand "$G1")"
call "$OWNER" "$A" GET "/sales/orders/$SO"; check "order partial" 200 .derivedStatus partial; check "line 1 fulfilled 5" 200 '.lines[0].fulfilledQuantity' 5.0000; check "line 2 fulfilled 0" 200 '.lines[1].fulfilledQuantity' 0.0000
call "$OWNER" "$A" GET "/sales/orders?derivedStatus=partial&customerId=$CUST"; check "list filter by derived status" 200 '.data|length' 1

echo "--- AC4 sales user and challans"
call "$SALES" "$A" POST /sales/challans "$(body "$CUST" '"issue":true')"; check "direct challan issue -> 403 sales.approve" 403 .error.params.permission sales.approve
call "$SALES" "$A" POST /sales/challans "$(body "$CUST")"; check "draft challan saved by the sales user" 201 .document.status draft
DRAFTCH=$(echo "$BODY" | jq -r .document.id); DCV=$(echo "$BODY" | jq -r .document.version)
call "$SALES" "$A" POST "/sales/challans/$DRAFTCH/issue" "{\"expectedVersion\":$DCV}"; check "issue endpoint as sales user -> 403" 403 .error.params.permission sales.approve
call "$SALES" "$A" POST /review/submissions "{\"documentType\":\"delivery_challan\",\"documentId\":\"$DRAFTCH\",\"documentVersion\":$DCV}"; check "submit the challan" 201 .item.state submitted
echo "      route=$(echo "$BODY" | jq -c '.item.route') number=$(echo "$BODY" | jq -r .item.documentNumber)"
check "number allocated at submit" 201 '.item.documentNumber|test("^DC/")' true
call "$SALES" "$A" POST "/sales/challans/$DRAFTCH/issue" "{\"expectedVersion\":$DCV}"; echo "      direct issue after submit: [$CODE]"
ITEM=$(echo "$BODY" | jq -r '.item.id // empty')
call "$OWNER" "$A" GET "/review/items?documentType=delivery_challan"; echo "      owner inbox rows: $(echo "$BODY" | jq '.data|length' 2>/dev/null)"

echo "--- AC5 second challan, both invoiced in one invoice"
sql "update company_settings set review_policy='none' where company_id='$A'"
convert "$OWNER" "{\"targetType\":\"delivery_challan\",\"sources\":[{\"documentId\":\"$SO\"}]}"
check "second challan takes what is left (3 lines? 2)" 201 '.document.lines|length' 2
check "G1 remaining 5" 201 '.document.lines[0].quantity' 5.0000
CH2=$(echo "$BODY" | jq -r .document.id); CH2V=$(echo "$BODY" | jq -r .document.version)
call "$OWNER" "$A" POST "/sales/challans/$CH2/issue" "{\"expectedVersion\":$CH2V}"; check "challan 2 issued" 200 .document.status issued
call "$OWNER" "$A" GET "/sales/orders/$SO"; check "order fulfilled" 200 .derivedStatus fulfilled
call "$OWNER" "$A" GET "/sales/conversions/candidates?targetType=sales_invoice&customerId=$CUST"; check "candidates list both challans" 200 '[.sources[]|select(.docType=="delivery_challan")]|length' 2
ONHAND1=$(on_hand "$G1"); ONHAND2=$(on_hand "$G2")
convert "$OWNER" "{\"targetType\":\"sales_invoice\",\"sources\":[{\"documentId\":\"$CH1\"},{\"documentId\":\"$CH2\"}]}"
check "invoice draft, 3 lines" 201 '.document.lines|length' 3
check "invoice line linked to challan" 201 '.document.lines[0].source.docType' delivery_challan
INV=$(echo "$BODY" | jq -r .document.id)
call "$OWNER" "$A" POST "/sales/invoices/$INV/post" "{\"expectedVersion\":1,\"confirmed\":true}"; check "invoice posted" 200 .document.status posted
echo "      sale_out for the invoice: $(sql "select count(*) from stock_movements where source_id='$INV'")  on hand G1 $ONHAND1 -> $(on_hand "$G1")  G2 $ONHAND2 -> $(on_hand "$G2")"
call "$OWNER" "$A" GET "/sales/challans/$CH1"; check "challan 1 invoiced" 200 .derivedStatus invoiced
call "$OWNER" "$A" GET "/sales/challans/$CH2"; check "challan 2 invoiced" 200 .derivedStatus invoiced

echo "--- AC6 more than remaining"
call "$OWNER" "$A" POST /sales/orders "$(body "$CUST" '"issue":true')"; check "order 2 issued" 201 .document.status issued
SO2=$(echo "$BODY" | jq -r .document.id); SO2L1=$(echo "$BODY" | jq -r '.document.lines[0].id')
convert "$OWNER" "{\"targetType\":\"delivery_challan\",\"sources\":[{\"documentId\":\"$SO2\",\"lines\":[{\"lineId\":\"$SO2L1\",\"quantity\":\"12\"}]}]}"
check "draft saved with the warning" 201 '[.warnings[]|select(.code=="SALES_CONVERSION_EXCEEDS_REMAINING")]|length' 1
CH3=$(echo "$BODY" | jq -r .document.id)
call "$OWNER" "$A" POST "/sales/challans/$CH3/issue" '{"expectedVersion":1}'; check "issue refused 422" 422 .error.reason SALES_CONVERSION_EXCEEDS_REMAINING
check "params carry lineNo and remaining" 422 '.error.params|"\(.lineNo) \(.remaining)"' "1 10.0000"
call "$OWNER" "$A" POST "/sales/challans/$CH3/discard" '{"expectedVersion":1}'; check "discard the draft" 200 .document.status discarded

echo "--- AC7 voiding"
call "$OWNER" "$A" POST "/sales/challans/$CH1/void" '{"expectedVersion":2,"reason":"T1304 test"}'; check "void invoiced challan -> 409" 409 .error.reason SALES_DOCUMENT_HAS_DEPENDENTS
check "dependents name the invoice" 409 .error.params.documentType sales_invoice
call "$OWNER" "$A" POST "/sales/invoices/$INV/void" '{"expectedVersion":2,"reason":"T1304 test"}'; check "invoice voided" 200 .document.status voided
BEFORE=$(on_hand "$G1")
call "$OWNER" "$A" GET "/sales/challans/$CH1"; CV=$(echo "$BODY" | jq -r .version); check "challan back to pending" 200 .derivedStatus pending
call "$OWNER" "$A" POST "/sales/challans/$CH1/void" "{\"expectedVersion\":$CV,\"reason\":\"T1304 test\"}"; check "challan voided" 200 .document.status voided
echo "      stock returned: G1 on hand $BEFORE -> $(on_hand "$G1")  voided movements: $(sql "select count(*) from stock_movements where source_id='$CH1' and voided_at is not null")"
call "$OWNER" "$A" POST "/sales/orders/$SO/void" "{\"expectedVersion\":2,\"reason\":\"T1304 test\"}"; check "order with live challan cannot be voided" 409 .error.reason SALES_DOCUMENT_HAS_DEPENDENTS

echo "--- AC8 close and reopen"
call "$OWNER" "$A" POST /sales/orders "$(body "$CUST" '"issue":true')"; SO3=$(echo "$BODY" | jq -r .document.id); SO3V=$(echo "$BODY" | jq -r .document.version)
call "$OWNER" "$A" POST "/sales/orders/$SO3/close" "{\"expectedVersion\":$SO3V,\"reason\":\"Customer cancelled\"}"; check "closed" 200 .document.derivedStatus closed
check "close reason kept" 200 .document.closeReason "Customer cancelled"
SO3V=$(echo "$BODY" | jq -r .document.version)
convert "$OWNER" "{\"targetType\":\"delivery_challan\",\"sources\":[{\"documentId\":\"$SO3\"}]}"; check "closed order not convertible" 422 .error.reason SALES_CONVERSION_SOURCE_INVALID
call "$OWNER" "$A" POST "/sales/orders/$SO3/close" "{\"expectedVersion\":$SO3V}"; check "close twice -> 409" 409 .error.reason SALES_DOCUMENT_STATE_INVALID
call "$OWNER" "$A" POST "/sales/orders/$SO3/reopen" "{\"expectedVersion\":$SO3V}"; check "reopened" 200 .document.derivedStatus open
convert "$OWNER" "{\"targetType\":\"delivery_challan\",\"sources\":[{\"documentId\":\"$SO3\"}]}"; check "convertible again" 201 .document.status draft
call "$OWNER" "$A" POST "/sales/challans/$(echo "$BODY" | jq -r .document.id)/discard" '{"expectedVersion":1}'

echo "--- AC9 invalid conversions"
call "$OWNER" "$A" POST /sales/challans "$(body "$CUST2" '"issue":true')"; check "challan for the other customer issued" 201 .document.status issued
CHX=$(echo "$BODY" | jq -r .document.id)
call "$OWNER" "$A" POST /sales/challans "$(body "$CUST" '"issue":true')"; CHY=$(echo "$BODY" | jq -r .document.id)
convert "$OWNER" "{\"targetType\":\"sales_invoice\",\"sources\":[{\"documentId\":\"$CHX\"},{\"documentId\":\"$CHY\"}]}"; check "two customers -> 422" 422 .error.reason SALES_CONVERSION_SOURCE_INVALID
convert "$OWNER" "{\"targetType\":\"delivery_challan\",\"sources\":[{\"documentId\":\"$QT\"}]}"; check "quotation -> challan -> 422" 422 .error.reason SALES_CONVERSION_TARGET_INVALID
convert "$OWNER" "{\"targetType\":\"sales_order\",\"sources\":[{\"documentId\":\"$QT\"},{\"documentId\":\"$QT\"}]}"; check "same source twice -> 422" 422 .error.reason SALES_CONVERSION_SOURCE_INVALID
convert "$OWNER" "{\"targetType\":\"sales_invoice\",\"sources\":[{\"documentId\":\"$DRAFTCH\"}]}"; check "draft source -> 422" 422 .error.reason SALES_CONVERSION_SOURCE_INVALID

echo "--- AC10 two concurrent invoice posts on one challan"
call "$OWNER" "$A" POST /sales/challans "$(body "$CUST" '"issue":true')"; CHZ=$(echo "$BODY" | jq -r .document.id)
convert "$OWNER" "{\"targetType\":\"sales_invoice\",\"sources\":[{\"documentId\":\"$CHZ\"}]}"; INVA=$(echo "$BODY" | jq -r .document.id)
convert "$OWNER" "{\"targetType\":\"sales_invoice\",\"sources\":[{\"documentId\":\"$CHZ\"}]}"; check "nothing left and no lines named -> 422" 422 .error.reason SALES_CONVERSION_SOURCE_INVALID
call "$OWNER" "$A" GET "/sales/challans/$CHZ"; CHZL=$(echo "$BODY" | jq -c '[.lines[]|{lineId:.id,quantity:.quantity}]')
convert "$OWNER" "{\"targetType\":\"sales_invoice\",\"sources\":[{\"documentId\":\"$CHZ\",\"lines\":$CHZL}]}"; INVB=$(echo "$BODY" | jq -r .document.id)
check "second draft carries the warning on both lines" 201 '[.warnings[]|select(.code=="SALES_CONVERSION_EXCEEDS_REMAINING")]|length' 2
for I in $INVA $INVB; do curl -s -o /tmp/t1304/post-$I.json -w '%{http_code}\n' -X POST "$API/sales/invoices/$I/post" -H "authorization: Bearer $OWNER" -H "x-company-id: $A" -H 'content-type: application/json' -d '{"expectedVersion":1,"confirmed":true}' > /tmp/t1304/code-$I.txt & done; wait
CODES=$(cat /tmp/t1304/code-$INVA.txt /tmp/t1304/code-$INVB.txt | sort | tr '\n' ' ')
if [ "$CODES" = "200 422 " ]; then PASS=$((PASS+1)); echo "PASS  exactly one post wins [$CODES]"; else FAIL=$((FAIL+1)); echo "FAIL  concurrent posts [$CODES]"; fi
jq -c '.error|{reason,params}' /tmp/t1304/post-$INVA.json /tmp/t1304/post-$INVB.json 2>/dev/null | grep -v null

echo "--- AC11 settings"
call "$OWNER" "$A" GET /settings
check "quotations feature present" 200 '[.features[]|select(.key=="quotations")]|length' 1
check "sales_orders feature present" 200 '[.features[]|select(.key=="sales_orders")]|length' 1
check "delivery_challans feature present" 200 '[.features[]|select(.key=="delivery_challans")]|length' 1
check "challan review policy under auto is none" 200 '.review.effective[]|select(.documentType=="delivery_challan")|.policy' none
echo "      effective rows: $(echo "$BODY" | jq -c '[.review.effective[]|select(.documentType|test("quotation|sales_order|delivery_challan"))|{documentType,policy,autoReason}]')"

echo "--- expired filter, audit"
call "$OWNER" "$A" GET "/sales/quotations?derivedStatus=expired"; check "seeded expired quotation listed" 200 '[.data[]|select(.derivedStatus=="expired")]|length>=1' true
echo "      audit: $(sql "select action, count(*) from audit_log where company_id='$A' and action in ('sales.document.issued','sales.document.closed','sales.document.reopened','sales.document.outcome_set') group by 1 order by 1" | tr '\n' ' ')"
echo; echo "RESULT: pass=$PASS fail=$FAIL"
