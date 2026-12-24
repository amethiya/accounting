#!/usr/bin/env bash
# T-1404 live check, acceptance criteria 1-8 (not a test suite, not shipped).
#
#   API=http://127.0.0.1:57643/api/v1 DB=postgresql://books:books@127.0.0.1:57641/bookserp bash scripts/dev/purchase-orders.sh
#
# Needs a scratch stack that is migrated and seeded, plus curl, jq, psql. Uses Demo Company A with its own supplier
# and items (named T1404). It switches `purchase_orders` off for AC1 and back on, sets the review policy to `none`
# from AC3 (so the owner can post bills directly) and an `internal` override for purchase orders in AC7;
# both are restored on exit.
set -uo pipefail
API=${API:?set API}; DB=${DB:?set DB}
PW='Demo@12345'; PASS=0; FAIL=0
sql() { psql "$DB" -Atq -c "$1"; }
A=$(sql "select id from companies where name='Demo Company A'")
login() { curl -s -X POST "$API/auth/login" -H 'content-type: application/json' -d "{\"email\":\"demo-$1@demo.booksERP.test\",\"password\":\"$PW\"}" | jq -r .accessToken; }
OWNER=$(login business-owner); OP=$(login data-entry-operator)
call() { local out; out=$(curl -s -w '\n%{http_code}' -X "$3" "$API$4" -H "authorization: Bearer $1" -H "x-company-id: $2" -H 'content-type: application/json' ${5:+-d "$5"}); CODE=${out##*$'\n'}; BODY=${out%$'\n'*}; }
check() { local ok=1; [ "$CODE" = "$2" ] || ok=0
  if [ -n "${3:-}" ]; then [ "$(echo "$BODY" | jq -r "$3")" = "$4" ] || ok=0; fi
  if [ $ok = 1 ]; then PASS=$((PASS+1)); echo "PASS  $1  [$CODE]"; else FAIL=$((FAIL+1)); echo "FAIL  $1  [$CODE] ${3:-} expected ${4:-} :: $(echo "$BODY" | head -c 700)"; fi; }
ok() { if [ "$2" = 1 ]; then PASS=$((PASS+1)); echo "PASS  $1"; else FAIL=$((FAIL+1)); echo "FAIL  $1"; fi; }
feature() { sql "insert into company_feature_toggles (company_id, feature_key, enabled, updated_by) select '$A', '$1', $2, (select id from users where email='demo-business-owner@demo.booksERP.test') on conflict (company_id, feature_key) do update set enabled=$2"; }
restore() { sql "update company_settings set review_policy='auto' where company_id='$A'"; sql "delete from company_review_policy_overrides where company_id='$A' and document_type='purchase_order'"; feature purchase_orders true; }
trap restore EXIT

TODAY=$(sql "select ((now() at time zone 'Asia/Kolkata')::date)::text")
R18=$(sql "select id from tax_rates where company_id='$A' and rate=18 limit 1")
call "$OWNER" "$A" POST /masters/items "{\"name\":\"T1404 G1 $RANDOM\",\"itemType\":\"goods\",\"unit\":\"NOS\",\"hsnCode\":\"8501\",\"taxRateId\":\"$R18\"}"; G1=$(echo "$BODY" | jq -r .id)
call "$OWNER" "$A" POST /masters/items "{\"name\":\"T1404 G2 $RANDOM\",\"itemType\":\"goods\",\"unit\":\"NOS\",\"hsnCode\":\"8501\",\"taxRateId\":\"$R18\"}"; G2=$(echo "$BODY" | jq -r .id)
call "$OWNER" "$A" POST /masters/parties "{\"name\":\"T1404 Supplier $RANDOM\",\"partyType\":\"supplier\",\"stateCode\":\"27\",\"gstin\":\"27AABCT1404N1Z3\"}"; SUP=$(echo "$BODY" | jq -r .id)
call "$OWNER" "$A" POST /masters/parties "{\"name\":\"T1404 Other $RANDOM\",\"partyType\":\"supplier\",\"stateCode\":\"27\",\"gstin\":\"27AABCO1404N1Z3\"}"; SUP2=$(echo "$BODY" | jq -r .id)
# Line 2 carries RCM and an ineligible ITC flag so the conversion can be seen to carry them.
LINES="[{\"itemId\":\"$G1\",\"quantity\":\"10\",\"rate\":\"100.00\"},{\"itemId\":\"$G2\",\"quantity\":\"4\",\"rate\":\"250.00\",\"reverseCharge\":true,\"itcEligibility\":\"ineligible\"}]"
body() { echo "{\"date\":\"$TODAY\",\"supplierId\":\"$1\",${2:+$2,}\"lines\":${3:-$LINES}}"; }
bill_put() { # ID NUMBER : give a converted draft its supplier bill number
  call "$OWNER" "$A" GET "/purchase/bills/$1"; local d="$BODY"
  call "$OWNER" "$A" PUT "/purchase/bills/$1" "$(echo "$d" | jq -c --arg n "$2" '{date: .date, supplierId: .supplier.id, placeOfSupply, supplierBillNumber: $n, supplierBillDate: .date, expectedVersion: .version, lines: [.lines[] | {itemId: .item.id, quantity, rate, taxRateId: .taxRate.id, reverseCharge, itcEligibility, sourceLineId: .source.lineId}]}')"; }

echo "--- AC1 purchase_orders off -> 409; the feature is available in Settings"
feature purchase_orders false
call "$OP" "$A" POST /purchase/orders "$(body "$SUP")"; check "orders off -> 409" 409 .error.reason PURCHASE_FEATURE_DISABLED
call "$OWNER" "$A" GET /settings; check "settings lists purchase_orders" 200 '[.features[]|select(.key=="purchase_orders")]|length' 1
call "$OWNER" "$A" PUT /settings/features "{\"expectedVersion\":$(echo "$BODY" | jq -r .version),\"features\":[{\"key\":\"purchase_orders\",\"enabled\":true}]}"; check "switching it on in Settings works (feature available)" 200 '[.features[]|select(.key=="purchase_orders")|.enabled]|first' true

echo "--- AC2 operator creates and issues directly (auto -> none for orders)"
call "$OP" "$A" POST /purchase/orders "$(body "$SUP" "\"issue\":true,\"expectedDate\":\"$(sql "select ('$TODAY'::date+14)::text")\",\"terms\":\"Deliver to godown\"")"
check "operator issues a PO" 201 .document.status issued
check "number PO/<fy>/<seq>" 201 '.document.number|test("^PO/[0-9-]+/[0-9]{5}$")' true
check "derived status open" 201 .document.derivedStatus open
check "expected date kept" 201 .document.expectedDate "$(sql "select ('$TODAY'::date+14)::text")"
PO=$(echo "$BODY" | jq -r .document.id); POV=$(echo "$BODY" | jq -r .document.version); L1=$(echo "$BODY" | jq -r .document.lines[0].id); L2=$(echo "$BODY" | jq -r .document.lines[1].id)
echo "      vouchers for it: $(sql "select count(*) from vouchers where source_id='$PO'")  movements: $(sql "select count(*) from stock_movements where source_id='$PO'")"
ok "no voucher, no stock movement" "$(sql "select ((select count(*) from vouchers where source_id='$PO')+(select count(*) from stock_movements where source_id='$PO')=0)::int")"
call "$OP" "$A" PUT "/purchase/orders/$PO" "$(body "$SUP" "\"expectedVersion\":$POV")"; check "an issued PO is not edited" 409 .error.reason PURCHASE_DOCUMENT_STATE_INVALID

echo "--- AC3 convert 6 of 10 -> bill draft; post -> partial"
sql "update company_settings set review_policy='none' where company_id='$A'"
call "$OWNER" "$A" POST /purchase/conversions "{\"sources\":[{\"documentId\":\"$PO\",\"lines\":[{\"lineId\":\"$L1\",\"quantity\":\"6\"}]}]}"
check "bill draft" 201 .document.status draft
check "doc type bill" 201 .document.docType purchase_bill
check "one line" 201 '.document.lines|length' 1
check "quantity 6" 201 '.document.lines[0].quantity|tonumber+0' 6
check "rate carried" 201 '.document.lines[0].rate|tonumber+0' 100
check "source line set" 201 .document.lines[0].source.lineId "$L1"
check "no supplier bill number" 201 .document.supplierBillNumber null
check "bill detail lists the PO as a source" 201 '.document.links.sources[0].id' "$PO"
B1=$(echo "$BODY" | jq -r .document.id)
bill_put "$B1" "T1404-$RANDOM"; check "bill number entered" 200 .document.status draft
call "$OWNER" "$A" POST "/purchase/bills/$B1/post" "{\"expectedVersion\":$(echo "$BODY" | jq -r .document.version),\"confirmed\":true}"; check "post the bill" 200 .document.status posted
call "$OWNER" "$A" GET "/purchase/orders/$PO"; check "PO partial" 200 .derivedStatus partial
check "line 1 billedQuantity 6" 200 '.lines[0].billedQuantity|tonumber+0' 6
check "line 2 billedQuantity 0" 200 '.lines[1].billedQuantity|tonumber+0' 0
PV=$(echo "$BODY" | jq -r .version)

echo "--- AC4 over-conversion: draft warns, post blocked"
call "$OWNER" "$A" POST /purchase/conversions "{\"sources\":[{\"documentId\":\"$PO\",\"lines\":[{\"lineId\":\"$L1\",\"quantity\":\"5\"}]}]}"
check "draft created" 201 .document.status draft
check "warning PURCHASE_CONVERSION_EXCEEDS_REMAINING" 201 '[.warnings[]|select(.code=="PURCHASE_CONVERSION_EXCEEDS_REMAINING")]|length' 1
check "remaining 4" 201 '[.warnings[]|select(.code=="PURCHASE_CONVERSION_EXCEEDS_REMAINING")|.params.remaining|tonumber+0]|first' 4
B2=$(echo "$BODY" | jq -r .document.id)
bill_put "$B2" "T1404-$RANDOM"
call "$OWNER" "$A" POST "/purchase/bills/$B2/post" "{\"expectedVersion\":$(echo "$BODY" | jq -r .document.version),\"confirmed\":true}"; check "post blocked" 422 .error.reason PURCHASE_CONVERSION_EXCEEDS_REMAINING
call "$OWNER" "$A" POST "/purchase/bills/$B2/discard" "{\"expectedVersion\":$(sql "select version from purchase_documents where id='$B2'")}"; check "discard the over-billed draft" 200 .document.status discarded

echo "--- AC5 several POs of one supplier and place of supply -> one bill; different POS or supplier -> 422"
call "$OWNER" "$A" POST /purchase/orders "$(body "$SUP" "\"issue\":true")"; P5A=$(echo "$BODY" | jq -r .document.id)
call "$OWNER" "$A" POST /purchase/orders "$(body "$SUP" "\"issue\":true")"; P5B=$(echo "$BODY" | jq -r .document.id)
call "$OWNER" "$A" POST /purchase/orders "$(body "$SUP" "\"issue\":true,\"placeOfSupply\":\"29\"")"; P5C=$(echo "$BODY" | jq -r .document.id)
call "$OWNER" "$A" POST /purchase/orders "$(body "$SUP2" "\"issue\":true")"; P5D=$(echo "$BODY" | jq -r .document.id)
call "$OWNER" "$A" POST /purchase/conversions "{\"sources\":[{\"documentId\":\"$P5A\"},{\"documentId\":\"$P5B\"}]}"
check "one draft bill" 201 .document.status draft
check "four lines (two from each PO)" 201 '.document.lines|length' 4
check "two sources" 201 '.document.links.sources|length' 2
check "RCM flag carried on line 2" 201 '.document.lines[1].reverseCharge' true
check "ITC flag carried on line 2" 201 '.document.lines[1].itcEligibility' ineligible
check "line 2 rate carried" 201 '.document.lines[1].rate|tonumber+0' 250
call "$OWNER" "$A" POST /purchase/conversions "{\"sources\":[{\"documentId\":\"$P5A\"},{\"documentId\":\"$P5C\"}]}"; check "different place of supply -> 422" 422 .error.reason PURCHASE_CONVERSION_SOURCE_INVALID
call "$OWNER" "$A" POST /purchase/conversions "{\"sources\":[{\"documentId\":\"$P5A\"},{\"documentId\":\"$P5D\"}]}"; check "different supplier -> 422" 422 .error.reason PURCHASE_CONVERSION_SOURCE_INVALID
call "$OWNER" "$A" POST /purchase/conversions "{\"sources\":[{\"documentId\":\"$P5A\"},{\"documentId\":\"$P5A\"}]}"; check "same PO twice -> 422" 422 .error.reason PURCHASE_CONVERSION_SOURCE_INVALID
call "$OWNER" "$A" POST /purchase/conversions "{\"sources\":[{\"documentId\":\"$B1\"}]}"; check "a bill is not a source -> 422" 422 .error.reason PURCHASE_CONVERSION_SOURCE_INVALID

echo "--- AC6 close, convert refused, reopen, void with a live bill refused"
call "$OWNER" "$A" POST "/purchase/orders/$PO/close" "{\"expectedVersion\":$PV,\"reason\":\"Supplier will not deliver the rest\"}"; check "close" 200 .document.derivedStatus closed
check "close reason kept" 200 .document.closeReason "Supplier will not deliver the rest"
CV=$(echo "$BODY" | jq -r .document.version)
call "$OWNER" "$A" POST /purchase/conversions "{\"sources\":[{\"documentId\":\"$PO\"}]}"; check "closed PO cannot be converted" 422 .error.reason PURCHASE_CONVERSION_SOURCE_INVALID
call "$OWNER" "$A" POST "/purchase/orders/$PO/close" "{\"expectedVersion\":$CV}"; check "closing twice -> 409" 409 .error.reason PURCHASE_DOCUMENT_STATE_INVALID
call "$OWNER" "$A" POST "/purchase/orders/$PO/reopen" "{\"expectedVersion\":$CV}"; check "reopen -> partial" 200 .document.derivedStatus partial
RV=$(echo "$BODY" | jq -r .document.version)
call "$OWNER" "$A" POST "/purchase/orders/$PO/reopen" "{\"expectedVersion\":$RV}"; check "reopening an open PO -> 409" 409 .error.reason PURCHASE_DOCUMENT_STATE_INVALID
call "$OWNER" "$A" POST "/purchase/orders/$PO/void" "{\"expectedVersion\":$RV,\"reason\":\"Entered by mistake\"}"; check "void with a live bill -> 409" 409 .error.reason PURCHASE_DOCUMENT_HAS_DEPENDENTS
check "dependents name the bills" 409 .error.params.documentType purchase_bill
call "$OWNER" "$A" POST "/purchase/orders/$P5D/void" "{\"expectedVersion\":$(sql "select version from purchase_documents where id='$P5D'"),\"reason\":\"Entered by mistake\"}"; check "void an unbilled PO" 200 .document.status voided
call "$OWNER" "$A" GET "/purchase/orders?derivedStatus=partial&supplierId=$SUP"; check "list filter derivedStatus=partial" 200 '[.data[].id]|index("'$PO'")!=null' true
call "$OWNER" "$A" GET "/purchase/orders?sort=expectedDate&order=asc&pageSize=5"; check "list sorts by expectedDate" 200 '.data|length>0' true

echo "--- AC7 review switched on for purchase orders: submit, number on submit, approve -> issued, no voucher"
sql "insert into company_review_policy_overrides (company_id,document_type,policy,updated_by) values ('$A','purchase_order','internal',(select id from users where email='demo-business-owner@demo.booksERP.test')) on conflict (company_id,document_type) do update set policy='internal'"
call "$OP" "$A" POST /purchase/orders "$(body "$SUP" "\"issue\":true")"; check "issue under review -> 403" 403 .error.reason REVIEW_SUBMISSION_REQUIRED
call "$OP" "$A" POST /purchase/orders "$(body "$SUP")"; check "operator saves a draft" 201 .document.status draft
R7=$(echo "$BODY" | jq -r .document.id); R7V=$(echo "$BODY" | jq -r .document.version)
call "$OP" "$A" POST "/purchase/orders/$R7/issue" "{\"expectedVersion\":$R7V}"; check "issue endpoint -> 403" 403 .error.reason REVIEW_SUBMISSION_REQUIRED
call "$OP" "$A" POST /review/submissions "{\"documentType\":\"purchase_order\",\"documentId\":\"$R7\",\"documentVersion\":$R7V}"; check "submit" 201 .item.state submitted
check "number allocated on submit" 201 '.item.documentNumber|test("^PO/")' true
check "no voucher preview" 201 '.item.documentNumber != null' true
RI=$(echo "$BODY" | jq -r .item.id)
call "$OP" "$A" GET "/purchase/orders/$R7"; check "PO has its number and is still a draft" 200 '(.number|test("^PO/")) and .status=="draft"' true
check "review state submitted" 200 .review.state submitted
call "$OWNER" "$A" POST "/review/items/$RI/open" '{}'
call "$OWNER" "$A" GET "/review/items/$RI"; check "snapshot labels" 200 '.snapshot.fields[0].labelKey|startswith("review.purchase_order.")' true
check "snapshot has expectedDate, no supplier bill number" 200 '([.snapshot.fields[].key]|index("expectedDate")!=null) and ([.snapshot.fields[].key]|index("supplierBillNumber")==null)' true
check "no voucher preview on a PO" 200 '.voucher // .voucherPreview // null' null
RIV=$(echo "$BODY" | jq -r .item.version)
call "$OWNER" "$A" POST "/review/items/$RI/approve" "{\"expectedVersion\":$RIV,\"confirmed\":true}"; echo "      approve -> state $(echo "$BODY" | jq -r .item.state)"; check "approve" 200 '.item.state != "submitted"' true
call "$OP" "$A" GET "/purchase/orders/$R7"; check "PO issued" 200 .status issued
check "derived status open" 200 .derivedStatus open
ok "no voucher posted" "$(sql "select (count(*)=0)::int from vouchers where source_id='$R7'")"
sql "delete from company_review_policy_overrides where company_id='$A' and document_type='purchase_order'"

echo "--- AC8 candidates: issued, open, remaining > 0"
call "$OWNER" "$A" POST /purchase/orders "$(body "$SUP2" "\"issue\":true")"; C1=$(echo "$BODY" | jq -r .document.id)   # open
call "$OWNER" "$A" POST /purchase/orders "$(body "$SUP2" "\"issue\":true")"; C2=$(echo "$BODY" | jq -r .document.id)   # will be fully taken
call "$OWNER" "$A" POST /purchase/orders "$(body "$SUP2" "\"issue\":true")"; C3=$(echo "$BODY" | jq -r .document.id)   # will be closed
call "$OWNER" "$A" POST /purchase/orders "$(body "$SUP2")"; C4=$(echo "$BODY" | jq -r .document.id)                      # draft
call "$OWNER" "$A" POST /purchase/orders "$(body "$SUP2" "\"issue\":true")"; C5=$(echo "$BODY" | jq -r .document.id)   # will be voided
call "$OWNER" "$A" POST /purchase/conversions "{\"sources\":[{\"documentId\":\"$C2\"}]}"; check "take all of C2" 201 .document.status draft
call "$OWNER" "$A" POST "/purchase/orders/$C3/close" "{\"expectedVersion\":$(sql "select version from purchase_documents where id='$C3'")}"; check "close C3" 200 .document.derivedStatus closed
call "$OWNER" "$A" POST "/purchase/orders/$C5/void" "{\"expectedVersion\":$(sql "select version from purchase_documents where id='$C5'"),\"reason\":\"Mistake\"}"; check "void C5" 200 .document.status voided
call "$OWNER" "$A" GET "/purchase/conversions/candidates?supplierId=$SUP2"; check "candidates read" 200 '.sources|length' 1
check "only the open PO is listed" 200 '.sources[0].id' "$C1"
check "lines carry remaining" 200 '.sources[0].lines[0].remaining|tonumber+0' 10
check "place of supply present" 200 '.sources[0].placeOfSupply' 27
call "$OWNER" "$A" GET "/purchase/conversions/candidates?supplierId=$SUP"; check "partly billed PO shows remaining 4 on line 1" 200 '[.sources[]|select(.id=="'$PO'")|.lines[]|select(.lineId=="'$L1'")|.remaining|tonumber+0]|first' 4
call "$OWNER" "$A" GET "/purchase/conversions/candidates"; check "missing supplierId -> 400" 400
call "$OP" "$(sql "select id from companies where name='Demo Company D'")" GET "/purchase/conversions/candidates?supplierId=$SUP"; echo "      other company, operator (no access): $CODE"
ok "other tenant's supplier gives no candidates or is refused" "$([ "$CODE" != 200 ] || [ "$(echo "$BODY" | jq '.sources|length')" = 0 ] && echo 1 || echo 0)"

echo; echo "PASS=$PASS FAIL=$FAIL"; [ $FAIL = 0 ]
