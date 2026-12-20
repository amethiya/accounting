#!/usr/bin/env bash
# T-1302 live check, acceptance criteria 1-13 (not a test suite, not shipped).
#
#   API=http://127.0.0.1:53702/api/v1 DB=postgresql://books:books@127.0.0.1:55702/bookserp \
#     bash scripts/dev/sales-invoices.sh
#
# Needs a scratch stack that is migrated and seeded, plus curl, jq, psql. Uses Demo Company A: it switches the
# company's review policy to `none` for AC1-9 (self-managed) and restores `auto` for AC10; it also nulls the
# company GSTIN for AC5 and restores it. Everything it creates has a T1302 name.
set -uo pipefail
API=${API:?set API}; DB=${DB:?set DB}
PW='Demo@12345'; PASS=0; FAIL=0
sql() { psql "$DB" -Atq -c "$1"; }
A=$(sql "select id from companies where name='Demo Company A'")
GSTIN=$(sql "select gstin from companies where id='$A'")
login() { curl -s -X POST "$API/auth/login" -H 'content-type: application/json' -d "{\"email\":\"demo-$1@demo.booksERP.test\",\"password\":\"$PW\"}" | jq -r .accessToken; }
OWNER=$(login business-owner); SALES=$(login sales-user); CAMGR=$(login ca-manager)
call() { local out; out=$(curl -s -w '\n%{http_code}' -X "$3" "$API$4" -H "authorization: Bearer $1" -H "x-company-id: $2" -H 'content-type: application/json' ${6:+-H "$6"} ${5:+-d "$5"}); CODE=${out##*$'\n'}; BODY=${out%$'\n'*}; }
check() { local ok=1; [ "$CODE" = "$2" ] || ok=0
  if [ -n "${3:-}" ]; then [ "$(echo "$BODY" | jq -r "$3")" = "$4" ] || ok=0; fi
  if [ $ok = 1 ]; then PASS=$((PASS+1)); echo "PASS  $1  [$CODE]"; else FAIL=$((FAIL+1)); echo "FAIL  $1  [$CODE] ${3:-} expected ${4:-} :: $(echo "$BODY" | head -c 500)"; fi; }
restore() { sql "update company_settings set review_policy='auto' where company_id='$A'"; sql "update companies set gstin='$GSTIN' where id='$A'"; }
trap restore EXIT

TODAY=$(sql "select ((now() at time zone 'Asia/Kolkata')::date)::text")
sql "update company_settings set review_policy='none' where company_id='$A'"

# --- fixtures: 18% goods, 12% service, customers, an item without a tax rate
R18=$(sql "select id from tax_rates where company_id='$A' and rate=18 limit 1"); R12=$(sql "select id from tax_rates where company_id='$A' and rate=12 limit 1")
call "$OWNER" "$A" POST /masters/items "{\"name\":\"T1302 Goods $RANDOM\",\"itemType\":\"goods\",\"unit\":\"NOS\",\"hsnCode\":\"8501\",\"taxRateId\":\"$R18\",\"openingStock\":\"10\",\"openingStockRate\":\"100\"}"; GOODS=$(echo "$BODY" | jq -r .id)
call "$OWNER" "$A" POST /masters/items "{\"name\":\"T1302 Service $RANDOM\",\"itemType\":\"service\",\"unit\":\"HRS\",\"taxRateId\":\"$R12\"}"; SERVICE=$(echo "$BODY" | jq -r .id)
call "$OWNER" "$A" POST /masters/items "{\"name\":\"T1302 NoRate $RANDOM\",\"itemType\":\"goods\",\"unit\":\"NOS\",\"hsnCode\":\"8501\"}"; NORATE=$(echo "$BODY" | jq -r .id)
call "$OWNER" "$A" POST /masters/parties "{\"name\":\"T1302 Customer $RANDOM\",\"partyType\":\"customer\",\"stateCode\":\"27\",\"creditDays\":15}"; CUST=$(echo "$BODY" | jq -r .id)
call "$OWNER" "$A" POST /masters/parties "{\"name\":\"T1302 Limited $RANDOM\",\"partyType\":\"customer\",\"stateCode\":\"27\",\"creditLimit\":\"1000.00\"}"; LIMITED=$(echo "$BODY" | jq -r .id)

LINES="[{\"itemId\":\"$GOODS\",\"quantity\":\"3\",\"rate\":\"1250.0000\",\"discount\":{\"kind\":\"percent\",\"value\":\"10\"}},{\"itemId\":\"$SERVICE\",\"quantity\":\"1\",\"rate\":\"999.99\"}]"
body() { echo "{\"date\":\"$TODAY\",\"customerId\":\"$1\",${2:+$2,}\"lines\":${3:-$LINES}}"; }

echo "--- AC1 draft"
call "$OWNER" "$A" GET /sales/defaults; check "defaults" 200 .supplier.stateCode 27
call "$OWNER" "$A" POST /sales/invoices "$(body "$CUST")"
check "create draft 201" 201 .document.status draft
check "no number" 201 .document.number null
check "taxable total E1" 201 .document.totals.taxableTotal 4374.99
check "cgst total E1" 201 .document.totals.cgstTotal 363.75
check "sgst total E1" 201 .document.totals.sgstTotal 363.75
check "round-off E1" 201 .document.totals.roundOff -0.49
check "grand total E1" 201 .document.totals.grandTotal 5102.00
check "no warnings" 201 '.document.issues.warnings|length' 0
check "due date = date + 15" 201 .document.dueDate "$(sql "select ('$TODAY'::date + 15)::text")"
INV=$(echo "$BODY" | jq -r .document.id); VER=$(echo "$BODY" | jq -r .document.version)
check "approver sees a balanced voucherPreview" 201 .document.voucherPreview.balanced true
echo "$BODY" | jq -c '.document.voucherPreview.lines[]|{ledgerName,debit,credit}'

echo "--- AC2 post"
call "$OWNER" "$A" POST "/sales/invoices/$INV/post" "{\"expectedVersion\":$VER}"; check "post without confirmed -> 400" 400
call "$OWNER" "$A" POST "/sales/invoices/$INV/post" "{\"expectedVersion\":$VER,\"confirmed\":true}"
check "posted" 200 .document.status posted
NUM=$(echo "$BODY" | jq -r .document.number); echo "      number=$NUM"
check "number format INV/<fy>/<seq>" 200 '.document.number|test("^INV/[0-9-]+/[0-9]{5}$")' true
VID=$(echo "$BODY" | jq -r .document.voucher.id)
echo "      voucher:"; sql "select l.line_no, g.name, l.debit, l.credit from voucher_lines l join ledgers g on g.id=l.ledger_id where l.voucher_id='$VID' order by l.line_no"
sql "select 'voucher', voucher_type, status, number, reference, source_module, source_type, (created_by<>approved_by or created_by=approved_by) from vouchers where id='$VID'"
echo "      sums: $(sql "select sum(debit), sum(credit) from voucher_lines where voucher_id='$VID'")"
call "$OWNER" "$A" POST "/accounting/vouchers/$VID/void" '{"expectedVersion":1,"reason":"try"}'; check "voucher not voidable through accounting" 409 .error.reason ACCOUNTING_VOUCHER_OWNED_BY_SOURCE
call "$OWNER" "$A" GET "/accounting/trial-balance?dateFrom=$TODAY&dateTo=$TODAY"; check "trial balance still balances" 200 .balanced true

echo "--- AC3 stock"
echo "      movements: $(sql "select kind, direction, quantity, godown_id is not null from stock_movements where source_id='$INV'")"

echo "--- AC4 place of supply"
call "$OWNER" "$A" POST /sales/invoices "$(body "$CUST" '"placeOfSupply":"29"')"
check "POS 29 -> IGST 727.50" 201 .document.totals.igstTotal 727.50
check "POS 29 -> no cgst" 201 .document.totals.cgstTotal 0.00
IGSTDOC=$(echo "$BODY" | jq -r .document.id)
call "$OWNER" "$A" POST /sales/invoices "$(body "$CUST" '"placeOfSupply":"99"')"; check "POS 99 -> 422" 422 .error.reason SALES_PLACE_OF_SUPPLY_INVALID

echo "--- AC5 no GSTIN, no tax rate"
sql "update companies set gstin=null where id='$A'"
call "$OWNER" "$A" POST /sales/invoices "$(body "$CUST")"; check "save works without GSTIN" 201 .document.status draft
NOGST=$(echo "$BODY" | jq -r .document.id); NV=$(echo "$BODY" | jq -r .document.version)
check "draft carries the blocking issue" 201 '.document.issues.blocking[0].code' SALES_COMPANY_GSTIN_REQUIRED
call "$OWNER" "$A" POST "/sales/invoices/$NOGST/post" "{\"expectedVersion\":$NV,\"confirmed\":true}"; check "post -> 409" 409 .error.reason SALES_COMPANY_GSTIN_REQUIRED
sql "update companies set gstin='$GSTIN' where id='$A'"
call "$OWNER" "$A" POST /sales/invoices "$(body "$CUST" '' "[{\"itemId\":\"$NORATE\",\"quantity\":\"1\",\"rate\":\"10\"}]")"; check "item without rate -> 422" 422 .error.reason SALES_TAX_RATE_REQUIRED

echo "--- AC6 credit limit"
call "$OWNER" "$A" POST /sales/invoices "$(body "$LIMITED")"
check "draft warns" 201 '[.document.issues.warnings[].code]|index("SALES_CREDIT_LIMIT_EXCEEDED")!=null' true
LIM=$(echo "$BODY" | jq -r .document.id); LV=$(echo "$BODY" | jq -r .document.version)
call "$OWNER" "$A" POST "/sales/invoices/$LIM/post" "{\"expectedVersion\":$LV,\"confirmed\":true}"
check "post still succeeds" 200 .document.status posted
check "post response carries the warning" 200 '[.warnings[].code]|index("SALES_CREDIT_LIMIT_EXCEEDED")!=null' true
LIMNUM=$(echo "$BODY" | jq -r .document.number)

echo "--- AC3 negative stock"
call "$OWNER" "$A" POST /sales/invoices "$(body "$CUST" '' "[{\"itemId\":\"$GOODS\",\"quantity\":\"500\",\"rate\":\"10\"}]")"
check "over-stock draft warns" 201 '[.document.issues.warnings[].code]|index("STOCK_GOES_NEGATIVE")!=null' true
OS=$(echo "$BODY" | jq -r .document.id); OSV=$(echo "$BODY" | jq -r .document.version)
call "$OWNER" "$A" POST "/sales/invoices/$OS/post" "{\"expectedVersion\":$OSV,\"confirmed\":true}"
check "over-stock posts" 200 .document.status posted
check "returns STOCK_GOES_NEGATIVE" 200 '[.warnings[].code]|index("STOCK_GOES_NEGATIVE")!=null' true

echo "--- AC7 locked period"
CUR=$(sql "select next_value from number_series where company_id='$A' and series_key='sales.invoice' limit 1")
call "$OWNER" "$A" POST /sales/invoices "$(body "$CUST")"; LK=$(echo "$BODY" | jq -r .document.id); LKV=$(echo "$BODY" | jq -r .document.version)
sql "update accounting_settings set locked_through='$TODAY' where company_id='$A'"
BEFORE_V=$(sql "select count(*) from vouchers where company_id='$A'"); BEFORE_M=$(sql "select count(*) from stock_movements where company_id='$A'"); BEFORE_N=$(sql "select next_value from number_series where company_id='$A' and series_key='sales.invoice' limit 1")
call "$OWNER" "$A" POST "/sales/invoices/$LK/post" "{\"expectedVersion\":$LKV,\"confirmed\":true}"; check "locked period -> ACCOUNTING_PERIOD_LOCKED" 409 .error.reason ACCOUNTING_PERIOD_LOCKED
echo "      vouchers $BEFORE_V -> $(sql "select count(*) from vouchers where company_id='$A'"); movements $BEFORE_M -> $(sql "select count(*) from stock_movements where company_id='$A'"); next_value $BEFORE_N -> $(sql "select next_value from number_series where company_id='$A' and series_key='sales.invoice' limit 1")"
sql "update accounting_settings set locked_through=null where company_id='$A'"
call "$OWNER" "$A" POST "/sales/invoices/$LK/discard" "{\"expectedVersion\":$LKV}"; check "discard the draft" 200 .document.status discarded

echo "--- AC8 void"
QOH_BEFORE=$(sql "select coalesce(sum(case direction when 'out' then -quantity else quantity end),0) from stock_movements where company_id='$A' and item_id='$GOODS' and voided_at is null")
call "$OWNER" "$A" POST "/sales/invoices/$INV/void" '{"expectedVersion":99,"reason":"x"}'; check "stale version -> 409" 409 .error.reason SALES_VERSION_CONFLICT
call "$OWNER" "$A" GET "/sales/invoices/$INV"; PV=$(echo "$BODY" | jq -r .version)
call "$OWNER" "$A" POST "/sales/invoices/$INV/void" "{\"expectedVersion\":$PV,\"reason\":\"Customer cancelled\"}"
check "void" 200 .document.status voided
check "number kept" 200 .document.number "$NUM"
echo "      voucher: $(sql "select status from vouchers where id='$VID'"); live movements of invoice: $(sql "select count(*) from stock_movements where source_id='$INV' and voided_at is null"); on hand $QOH_BEFORE -> $(sql "select coalesce(sum(case direction when 'out' then -quantity else quantity end),0) from stock_movements where company_id='$A' and item_id='$GOODS' and voided_at is null")"
call "$OWNER" "$A" POST "/sales/invoices/$INV/void" "{\"expectedVersion\":$PV,\"reason\":\"again\"}"; check "void again -> 409" 409 .error.reason SALES_DOCUMENT_STATE_INVALID

echo "--- AC9 sales user"
call "$SALES" "$A" POST /sales/invoices "$(body "$CUST")"; check "sales user creates a draft" 201 .document.status draft
SD=$(echo "$BODY" | jq -r .document.id); SV=$(echo "$BODY" | jq -r .document.version)
check "voucherPreview is null for the sales user" 201 .document.voucherPreview null
call "$SALES" "$A" PUT "/sales/invoices/$SD" "$(echo "$(body "$CUST" '"notes":"edited"')" | jq -c ". + {expectedVersion:$SV}")"; check "sales user edits" 200 .document.notes edited
call "$SALES" "$A" POST /sales/invoices "$(body "$CUST" '"post":true,"confirmed":true')"; check "post:true -> 403 sales.approve" 403 .error.params.permission sales.approve
call "$SALES" "$A" GET "/sales/invoices/$INV"; echo "      cost-like fields: $(echo "$BODY" | jq -c '[paths(scalars)|map(tostring)|join(".")|select(test("purchase|cost|margin|valuation";"i"))]')"
check "no purchase/cost/margin in detail" 200 '[paths(scalars)|map(tostring)|join(".")|select(test("purchase|cost|margin|valuation";"i"))]|length' 0
call "$SALES" "$A" GET /sales/invoices; check "list has no cost fields" 200 '[paths(scalars)|map(tostring)|join(".")|select(test("purchase|cost|margin|valuation";"i"))]|length' 0
call "$SALES" "$A" POST "/sales/invoices/$SD/discard" "{\"expectedVersion\":$((SV+1))}"; check "sales user discards own draft" 200 .document.status discarded

echo "--- AC11 copy"
call "$OWNER" "$A" POST "/sales/invoices/$INV/copy" '{}'
check "copy 201" 201 .document.status draft
check "copy has no number" 201 .document.number null
check "copiedFrom set" 201 .document.copiedFrom.number "$NUM"
check "same lines" 201 '.document.lines|length' 2
check "dated today" 201 .document.date "$TODAY"
CP=$(echo "$BODY" | jq -r .document.id); CPV=$(echo "$BODY" | jq -r .document.version)
call "$OWNER" "$A" POST "/sales/invoices/$CP/discard" "{\"expectedVersion\":$CPV}"; check "discard the copy" 200 .document.status discarded

echo "--- AC12 idempotency"
KEY="t1302-$RANDOM-$RANDOM-key"
call "$OWNER" "$A" POST /sales/invoices "$(body "$CUST")" "Idempotency-Key: $KEY"; check "first call 201" 201 .document.status draft; ID1=$(echo "$BODY" | jq -r .document.id)
call "$OWNER" "$A" POST /sales/invoices "$(body "$CUST")" "Idempotency-Key: $KEY"; check "replay 200" 200 .document.id "$ID1"
call "$OWNER" "$A" POST /sales/invoices "$(body "$CUST" '"notes":"different"')" "Idempotency-Key: $KEY"; check "same key other body -> 409" 409 .error.reason SALES_IDEMPOTENCY_MISMATCH

echo "--- AC13 party guard"
call "$OWNER" "$A" PATCH "/masters/parties/$CUST" '{"partyType":"supplier"}'; check "customer with invoices -> supplier refused" 409 .error.reason SALES_PARTY_HAS_DOCUMENTS

echo "--- list and filters"
call "$OWNER" "$A" GET "/sales/invoices?status=posted&sort=grandTotal&order=asc&pageSize=5"; check "list posted" 200 '[.data[].status]|unique|join(",")' posted
call "$OWNER" "$A" GET "/sales/invoices?search=T1302&pageSize=2"; check "search by customer" 200 '.data|length' 2
call "$OWNER" "$A" GET "/sales/invoices?reviewState=submitted"; check "review state filter" 200 '.data|length' 0
call "$OWNER" "$A" GET "/sales/invoices?overdue=true"; check "overdue filter ok" 200

echo "--- AC10 practice company"
sql "update company_settings set review_policy='auto' where company_id='$A'"
call "$OWNER" "$A" POST /sales/invoices "$(body "$CUST" '"post":true,"confirmed":true')"; check "owner direct post -> 403 practice" 403 .error.params.policy practice
check "reason" 403 .error.reason REVIEW_SUBMISSION_REQUIRED
call "$OWNER" "$A" POST /sales/invoices "$(body "$CUST")"; DD=$(echo "$BODY" | jq -r .document.id); DDV=$(echo "$BODY" | jq -r .document.version)
call "$CAMGR" "$A" POST "/sales/invoices/$DD/post" "{\"expectedVersion\":$DDV,\"confirmed\":true}"; check "ca-manager (via the firm) posts directly" 200 .document.status posted
echo "      voucher maker/approver: $(sql "select (select email from users where id=created_by), (select email from users where id=approved_by) from vouchers where source_id='$DD'")"

echo; echo "passed=$PASS failed=$FAIL"; [ $FAIL = 0 ]
