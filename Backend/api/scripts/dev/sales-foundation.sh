#!/usr/bin/env bash
# T-1301 live check, acceptance criteria 5 and 6 (not a test suite, not shipped).
#
#   API=http://127.0.0.1:53101/api/v1 DB=postgresql://books:books@127.0.0.1:55431/bookserp \
#     bash scripts/dev/sales-foundation.sh
#
# Needs a scratch stack that is migrated and seeded, plus curl, jq, psql. Restores the party it touches.
set -uo pipefail
API=${API:?set API}; DB=${DB:?set DB}
PW='Demo@12345'; PASS=0; FAIL=0
sql() { psql "$DB" -Atq -c "$1"; }
A=$(sql "select id from companies where name='Demo Company A'")
login() { curl -s -X POST "$API/auth/login" -H 'content-type: application/json' -d "{\"email\":\"demo-$1@demo.booksERP.test\",\"password\":\"$PW\"}" | jq -r .accessToken; }
OWNER=$(login business-owner)
call() { local out; out=$(curl -s -w '\n%{http_code}' -X "$3" "$API$4" -H "authorization: Bearer $1" -H "x-company-id: $2" -H 'content-type: application/json' ${5:+-d "$5"}); CODE=${out##*$'\n'}; BODY=${out%$'\n'*}; }
check() { local ok=1; [ "$CODE" = "$2" ] || ok=0
  if [ -n "${3:-}" ]; then [ "$(echo "$BODY" | jq -r "$3")" = "$4" ] || ok=0; fi
  if [ $ok = 1 ]; then PASS=$((PASS+1)); echo "PASS  $1  [$CODE]"; else FAIL=$((FAIL+1)); echo "FAIL  $1  [$CODE] ${3:-} expected ${4:-} :: $(echo "$BODY" | head -c 400)"; fi; }

# --- AC 5: creditLimit round-trips on parties
call "$OWNER" "$A" POST /masters/parties "{\"name\":\"T1301 Credit Co $RANDOM\",\"partyType\":\"customer\",\"stateCode\":\"27\",\"creditLimit\":\"50000.00\"}"
check "create party with creditLimit" 201 .creditLimit 50000.00
PID=$(echo "$BODY" | jq -r .id)
call "$OWNER" "$A" GET "/masters/parties/$PID"; check "GET returns creditLimit" 200 .creditLimit 50000.00
call "$OWNER" "$A" PATCH "/masters/parties/$PID" '{"creditLimit":"75000.50"}'; check "PATCH sets 75000.50" 200 .creditLimit 75000.50
call "$OWNER" "$A" PATCH "/masters/parties/$PID" '{"creditLimit":null}'; check "PATCH null clears" 200 .creditLimit null
call "$OWNER" "$A" PATCH "/masters/parties/$PID" '{"creditLimit":"-5"}'; check "negative limit rejected" 400 .error.code VALIDATION_FAILED
call "$OWNER" "$A" PATCH "/masters/parties/$PID" '{"creditLimit":"abc"}'; check "malformed limit rejected" 400 .error.code VALIDATION_FAILED
call "$OWNER" "$A" PATCH "/masters/parties/$PID" '{"partyType":"supplier"}'; check "no sales docs: change to supplier allowed" 200 .partyType supplier
call "$OWNER" "$A" PATCH "/masters/parties/$PID/status" '{"status":"inactive"}'; check "deactivate the check party" 200 .status inactive

# --- AC 6: number series
call "$OWNER" "$A" GET /settings/number-series
check "series list ok" 200
echo "$BODY" | jq -r '.templates[] | select(.seriesKey|startswith("sales.")) | "      \(.seriesKey) prefix=\(.prefix) pad=\(.padWidth) gst=\(.gstDocument) max=\(.maxLength)"'
check "five sales series" 200 '[.templates[]|select(.seriesKey|startswith("sales."))]|length' 5
check "invoice, credit note and challan are GST documents" 200 '[.templates[]|select(.seriesKey|IN("sales.invoice","sales.credit_note","sales.delivery_challan"))|select(.gstDocument and .maxLength==16)]|length' 3
check "quotation and order are not" 200 '[.templates[]|select(.seriesKey|IN("sales.quotation","sales.sales_order"))|select(.gstDocument==false and .maxLength==null)]|length' 2
# 16-character limit (Q-GST-12 A) applies to GST documents only
call "$OWNER" "$A" PUT /settings/number-series/templates/sales.invoice '{"prefix":"INVOICE-XY","padWidth":10}'; check "too-long invoice template refused (16-character limit)" 400 .error.reason NUMBERING_NUMBER_TOO_LONG
call "$OWNER" "$A" PUT /settings/number-series/templates/sales.quotation '{"prefix":"QUOTATION1","padWidth":10}'; check "same prefix on a non-GST quotation series allowed" 200
call "$OWNER" "$A" PUT /settings/number-series/templates/sales.quotation '{"prefix":"QT","padWidth":5}'; check "restore quotation template" 200
call "$OWNER" "$A" GET /settings; check "settings read" 200
echo "$BODY" | jq -c '{documentTypes: [.. | objects | select(.documentType? != null) | .documentType], features: [.. | objects | select(.key? != null and .enabled? != null) | .key]}' | cut -c1-600
check "review-policy and features show no sales entries yet" 200 '[.. | strings | select(test("sales_invoice|quotation|sales_order|delivery_challan|credit_note|recurring_invoices"))] | length' 0
echo; echo "passed=$PASS failed=$FAIL"; [ $FAIL = 0 ]
