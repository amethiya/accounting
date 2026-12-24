#!/usr/bin/env bash
# T-1203 live check, acceptance criteria 1-9 (not a test suite, not shipped).
#
#   API=http://127.0.0.1:53703/api/v1 DB=postgresql://books:books@127.0.0.1:55703/bookserp \
#     bash scripts/dev/inventory-reads.sh
#
# Needs a scratch stack that is migrated and seeded (demo users, Demo Company A and B), plus curl, jq, psql.
# It creates its own items and godowns, and restores the multi_godown toggle at the end.
set -uo pipefail
API=${API:?set API}; DB=${DB:?set DB}
PW='Demo@12345'; PASS=0; FAIL=0
sql() { psql "$DB" -Atq -c "$1"; }
A=$(sql "select id from companies where name='Demo Company A'")
B=$(sql "select id from companies where name='Demo Company B'")
TODAY=$(sql "select ((now() at time zone 'Asia/Kolkata')::date)::text")
login() { curl -s -X POST "$API/auth/login" -H 'content-type: application/json' -d "{\"email\":\"demo-$1@demo.booksERP.test\",\"password\":\"$PW\"}" | jq -r .accessToken; }
OWNER=$(login business-owner); STORE=$(login store-user); ACCT=$(login accountant-manager)
call() { local out; out=$(curl -s -w '\n%{http_code}' -X "$3" "$API$4" -H "authorization: Bearer $1" -H "x-company-id: $2" -H 'content-type: application/json' ${5:+-d "$5"}); CODE=${out##*$'\n'}; BODY=${out%$'\n'*}; }
check() { # label expectedCode [jq-expr expected]
  local ok=1; [ "$CODE" = "$2" ] || ok=0
  if [ -n "${3:-}" ]; then [ "$(echo "$BODY" | jq -r "$3")" = "$4" ] || ok=0; fi
  if [ $ok = 1 ]; then PASS=$((PASS+1)); echo "PASS  $1  [$CODE]"; else FAIL=$((FAIL+1)); echo "FAIL  $1  [$CODE] ${3:-} expected ${4:-} :: $(echo "$BODY" | head -c 400)"; fi
}
UID_OWNER=$(sql "select id from users where email='demo-business-owner@demo.booksERP.test'")
TOGGLE0=$(sql "select coalesce((select enabled::text from company_feature_toggles where company_id='$A' and feature_key='multi_godown'),'none')")
settoggle() { sql "insert into company_feature_toggles (company_id,feature_key,enabled,updated_by) values ('$A','multi_godown',$1,'$UID_OWNER') on conflict (company_id,feature_key) do update set enabled=$1"; }

# ------------------------------------------------------------------ setup
SUF=$RANDOM
G1=$(sql "select id from godowns where company_id='$A' and is_default")
item() { call "$OWNER" "$A" POST /masters/items "$1"; echo "$BODY" | jq -r .id; }
I1=$(item "{\"name\":\"T1203 Low $SUF\",\"itemType\":\"goods\",\"unit\":\"NOS\",\"hsnCode\":\"8501\",\"openingStock\":\"10\",\"openingStockRate\":\"5\",\"reorderLevel\":\"50\"}")
I2=$(item "{\"name\":\"T1203 Plain $SUF\",\"itemType\":\"goods\",\"unit\":\"NOS\",\"hsnCode\":\"8501\"}")
I3=$(item "{\"name\":\"T1203 Healthy $SUF\",\"itemType\":\"goods\",\"unit\":\"NOS\",\"hsnCode\":\"8501\",\"openingStock\":\"100\",\"openingStockRate\":\"2\",\"reorderLevel\":\"20\"}")
SV=$(item "{\"name\":\"T1203 Service $SUF\",\"itemType\":\"service\",\"unit\":\"HRS\"}")
echo "company A=$A items=$I1,$I2,$I3 default godown=$G1"
settoggle false
adj() { call "$OWNER" "$A" POST /inventory/adjustments "{\"date\":\"$TODAY\",\"post\":true,\"lines\":[{\"itemId\":\"$I1\",\"godownId\":\"$G1\",\"direction\":\"$1\",\"quantity\":\"$2\"${3:+,\"unitCost\":\"$3\"},\"reason\":\"other\"}]}"; }
adj in 20 10; adj out 3; adj in 4 12; adj out 1; adj in 6 8   # I1: 10 opening + 20 -3 +4 -1 +6 = 36  (<= 50: low)
echo "    I1 expected quantity 36"

echo "--- AC1 store user: quantities only"
call "$STORE" "$A" GET "/inventory/stock?itemIds=$I1,$I3"; check "store user stock list" 200 .valuesVisible false
echo "$BODY" | jq -e '[.items[] | (.unitCost, .value)] | all(. == null)' >/dev/null && { PASS=$((PASS+1)); echo "PASS  every value field null"; } || { FAIL=$((FAIL+1)); echo "FAIL  value fields leaked: $BODY"; }
echo "$BODY" | jq -e '.totals.totalValue == null' >/dev/null && { PASS=$((PASS+1)); echo "PASS  totals.totalValue null"; } || { FAIL=$((FAIL+1)); echo "FAIL  totalValue leaked"; }
check "quantity of I1 = 36" 200 '.items[] | select(.itemId=="'$I1'") | .quantity' 36.0000
call "$STORE" "$A" GET "/inventory/stock?sort=value"; check "store user sort=value -> 400" 400 .error.reason REQUEST_SORT_FIELD_INVALID
call "$STORE" "$A" PATCH "/inventory/godowns/$G1/status" '{"status":"inactive"}'; check "store user status change -> 403" 403 .error.reason RBAC_PERMISSION_MISSING

echo "--- AC2 owner: values; totals add up"
call "$OWNER" "$A" GET "/inventory/stock?pageSize=200"; check "owner stock list" 200 .valuesVisible true
SUMROWS=$(echo "$BODY" | jq -r '[.items[].value | tonumber] | add | . * 100 | round / 100')
TOT=$(echo "$BODY" | jq -r '.totals.totalValue | tonumber')
[ "$SUMROWS" = "$TOT" ] && { PASS=$((PASS+1)); echo "PASS  totals.totalValue ($TOT) == sum of row values"; } || { FAIL=$((FAIL+1)); echo "FAIL  sum rows $SUMROWS != totals $TOT"; }
echo "$BODY" | jq -r '.items[] | select(.itemId=="'$I1'" or .itemId=="'$I3'") | "    \(.name): qty \(.quantity) unitCost \(.unitCost) value \(.value) belowReorder \(.belowReorder)"'
check "I3 value 200.00 (100 x 2)" 200 '.items[] | select(.itemId=="'$I3'") | .value' 200.00
call "$OWNER" "$A" GET "/inventory/stock?search=$SUF&pageSize=2&page=2&sort=quantity&order=desc"; check "pagination: page 2 of 2 rows holds the 3rd item, totals span all" 200 '[(.items|length), .total, .totals.itemCount] | join(",")' 1,3,3
echo "    total=$(echo "$BODY" | jq .total) totals.itemCount=$(echo "$BODY" | jq .totals.itemCount) method=$(echo "$BODY" | jq -r .method)"
call "$OWNER" "$A" GET "/inventory/stock?pageSize=201"; check "pageSize 201 -> 400" 400
call "$OWNER" "$A" GET "/inventory/stock?search=Plain%20$SUF"; check "search finds I2 only" 200 '.items | length' 1
check "service item never listed" 200 '[.items[].itemId] | index("'$SV'")' null

echo "--- AC3 multi_godown"
call "$OWNER" "$A" POST /inventory/godowns "{\"name\":\"Annex $SUF\"}"; check "multi_godown off -> 409" 409 .error.reason INVENTORY_MULTI_GODOWN_DISABLED
settoggle true
call "$STORE" "$A" POST /inventory/godowns "{\"name\":\"Annex $SUF\",\"code\":\"AX$SUF\",\"address\":\"Plot 4\"}"; check "multi_godown on, store user creates -> 201" 201 .isDefault false
G2=$(echo "$BODY" | jq -r .id)
call "$OWNER" "$A" POST /inventory/godowns "{\"name\":\"annex $SUF\"}"; check "duplicate name (case-insensitive) -> 409" 409 .error.fieldIssues.name[0].code ALREADY_EXISTS
call "$OWNER" "$A" POST /inventory/godowns "{\"name\":\"Other $SUF\",\"code\":\"ax$SUF\"}"; check "duplicate code -> 409" 409 .error.fieldIssues.code[0].code ALREADY_EXISTS
call "$OWNER" "$A" POST /inventory/godowns "{\"name\":\"X\",\"isDefault\":true}"; check "unknown key rejected (strict) -> 400" 400
call "$OWNER" "$A" PATCH "/inventory/godowns/$G2" "{\"isDefault\":true}"; check "PATCH cannot set isDefault -> 400" 400
call "$OWNER" "$A" PATCH "/inventory/godowns/$G2" '{}'; check "empty PATCH -> 400" 400
call "$OWNER" "$A" PATCH "/inventory/godowns/$G2" '{"address":null}'; check "PATCH clears address" 200 .address null
call "$OWNER" "$A" GET "/inventory/godowns?search=annex%20$SUF&sort=name:desc"; check "list search" 200 '.data | length' 1
call "$OWNER" "$A" GET "/inventory/godowns?sort=bogus:asc"; check "list bad sort -> 400" 400
call "$OWNER" "$A" GET "/inventory/godowns/$G2"; check "godown detail" 200 .valuesVisible true
echo "    detail: itemCount=$(echo "$BODY" | jq .itemCount) totalValue=$(echo "$BODY" | jq .totalValue)"
call "$STORE" "$A" GET "/inventory/godowns/$G2"; check "store user detail: totalValue null" 200 .totalValue null

echo "--- AC4 deactivation rules"
call "$OWNER" "$A" PATCH "/inventory/godowns/$G1/status" '{"status":"inactive"}'; check "default godown -> 409" 409 .error.reason INVENTORY_GODOWN_DEFAULT_LOCKED
call "$OWNER" "$A" POST /inventory/transfers "{\"date\":\"$TODAY\",\"fromGodownId\":\"$G1\",\"toGodownId\":\"$G2\",\"post\":true,\"lines\":[{\"itemId\":\"$I1\",\"quantity\":\"5\"}]}"; check "owner transfers 5 of I1 to annex" 201
call "$OWNER" "$A" PATCH "/inventory/godowns/$G2/status" '{"status":"inactive"}'; check "godown holding stock -> 409" 409 .error.reason INVENTORY_GODOWN_HAS_STOCK
call "$OWNER" "$A" GET "/inventory/stock/by-godown?itemId=$I1"; check "by-godown for I1" 200 '.rows | length' 2
echo "$BODY" | jq -r '.rows[] | "    \(.godownName): \(.quantity) value \(.value)"'
check "annex holds 5" 200 '.rows[] | select(.godownId=="'$G2'") | .quantity' 5.0000
call "$STORE" "$A" GET "/inventory/stock/by-godown?itemId=$I1"; check "store user by-godown: value null" 200 '.rows[0].value' null
call "$OWNER" "$A" GET "/inventory/stock?godownId=$G2&itemIds=$I1"; check "stock filtered to annex: qty 5" 200 '.items[0].quantity' 5.0000
check "  ...but low-stock uses company qty (36 <= 50)" 200 '.items[0].belowReorder' true
call "$OWNER" "$A" POST /inventory/transfers "{\"date\":\"$TODAY\",\"fromGodownId\":\"$G2\",\"toGodownId\":\"$G1\",\"post\":true,\"lines\":[{\"itemId\":\"$I1\",\"quantity\":\"5\"}]}"; check "transfer back" 201
call "$OWNER" "$A" PATCH "/inventory/godowns/$G2/status" '{"status":"inactive"}'; check "empty godown deactivates" 200 .status inactive
call "$OWNER" "$A" POST "/inventory/godowns/$G2/make-default" '{}'; check "make-default of inactive -> 422" 422 .error.reason INVENTORY_GODOWN_INACTIVE
call "$OWNER" "$A" PATCH "/inventory/godowns/$G2/status" '{"status":"active"}'; check "reactivate" 200 .status active
call "$OWNER" "$A" POST "/inventory/godowns/$G2/make-default" '{}'; check "make-default moves the flag" 200 .isDefault true
check_n=$(sql "select count(*) from godowns where company_id='$A' and is_default"); [ "$check_n" = 1 ] && { PASS=$((PASS+1)); echo "PASS  exactly one default godown"; } || { FAIL=$((FAIL+1)); echo "FAIL  defaults=$check_n"; }
call "$STORE" "$A" POST "/inventory/godowns/$G1/make-default" '{}'; check "store user make-default (inventory.edit) -> 200" 200 .isDefault true
check "default is back on the original" 200 .id "$G1"

echo "--- AC5 low stock"
call "$OWNER" "$A" GET "/inventory/stock?lowOnly=true&pageSize=200"; check "lowOnly list" 200 .totals.lowStockCount "$(echo "$BODY" | jq '.items|length')"
LOWIDS=$(echo "$BODY" | jq -r '[.items[].itemId]|sort|join(",")')
EXPECT=$(sql "select string_agg(id::text, ',' order by id::text) from (select i.id from items i where i.company_id='$A' and i.item_type='goods' and i.status='active' and i.reorder_level>0 and i.opening_stock + coalesce((select sum(case m.direction when 'in' then m.quantity else -m.quantity end) from stock_movements m where m.item_id=i.id and m.voided_at is null),0) <= i.reorder_level) q")
[ "$LOWIDS" = "$EXPECT" ] && { PASS=$((PASS+1)); echo "PASS  lowOnly list == independent SQL ($(echo "$LOWIDS" | tr ',' '\n' | grep -c .) items)"; } || { FAIL=$((FAIL+1)); echo "FAIL  lowOnly=$LOWIDS expected=$EXPECT"; }
check "I1 in the list" 200 '[.items[].itemId] | index("'$I1'") != null' true
call "$OWNER" "$A" GET /inventory/summary; check "summary" 200 .multiGodown true
echo "    summary: $(echo "$BODY" | jq -c .)"
SL=$(echo "$BODY" | jq .lowStockCount)
call "$OWNER" "$A" GET "/inventory/stock?lowOnly=true&pageSize=200"; check "summary.lowStockCount == lowOnly total" 200 .total "$SL"

echo "--- AC6 item ledger"
BS=$(sql "select books_start_date::text from accounting_settings where company_id='$A'")
call "$OWNER" "$A" GET "/inventory/items/$I1/ledger?from=$BS&to=$BS"; check "ledger on the books-start day: the opening row" 200 .total 1
check "  ...it is the virtual opening (no movement id, no kind)" 200 '[.rows[0].movementId, .rows[0].kind] | map(. == null) | all' true
check "  ...in the default godown" 200 '.rows[0].godownId' "$G1"
check "  ...10 in, balance 10 / 50.00" 200 '[.rows[0].inQty, .rows[0].balanceQty, .rows[0].balanceValue] | join(",")' 10.0000,10.0000,50.00
call "$OWNER" "$A" GET "/inventory/items/$I1/ledger?pageSize=500"; check "current FY ledger: 5 adjustments + 4 transfer rows" 200 .total 9
check "  opening carried in from the previous period (10 / 50.00)" 200 '[.opening.quantity, .opening.value] | join(",")' 10.0000,50.00
echo "$BODY" | jq -r '.rows[] | "    \(.date) \(.kind // "opening") \(.documentType // "-") \(.documentNumber // "-") \(.godownName) in \(.inQty) out \(.outQty) bal \(.balanceQty) / \(.balanceValue)"'
check "closing quantity 36" 200 .closing.quantity 36.0000
check "adjustment rows carry their number" 200 '[.rows[] | select(.documentType=="stock_adjustment") | .documentNumber] | all(. != null)' true
check "transfer rows carry their number" 200 '[.rows[] | select(.documentType=="stock_transfer") | .documentNumber] | all(. != null)' true
P1=$(curl -s "$API/inventory/items/$I1/ledger?pageSize=4&page=1" -H "authorization: Bearer $OWNER" -H "x-company-id: $A")
P2=$(curl -s "$API/inventory/items/$I1/ledger?pageSize=4&page=2" -H "authorization: Bearer $OWNER" -H "x-company-id: $A")
L1=$(echo "$P1" | jq -c '.rows[-1] | {q:.balanceQty,v:.balanceValue}'); O2=$(echo "$P2" | jq -c '.openingForPage | {q:.quantity,v:.value}')
[ "$L1" = "$O2" ] && { PASS=$((PASS+1)); echo "PASS  page 2 openingForPage == page 1 last balance ($L1)"; } || { FAIL=$((FAIL+1)); echo "FAIL  $L1 vs $O2"; }
[ "$(echo "$P1" | jq -c '.openingForPage')" = "$(echo "$P1" | jq -c '.opening')" ] && { PASS=$((PASS+1)); echo "PASS  page 1 openingForPage == opening"; } || { FAIL=$((FAIL+1)); echo "FAIL  page 1 opening"; }
call "$STORE" "$A" GET "/inventory/items/$I1/ledger?pageSize=500"; check "store user ledger quantities" 200 .valuesVisible false
echo "$BODY" | jq -e '[.rows[] | (.unitCost,.inValue,.outValue,.balanceValue)] | all(. == null)' >/dev/null && { PASS=$((PASS+1)); echo "PASS  store user ledger: value fields null"; } || { FAIL=$((FAIL+1)); echo "FAIL  ledger value leak"; }
call "$OWNER" "$A" GET "/inventory/items/$I1/ledger?godownId=$G2"; check "ledger filtered to annex" 200 '[.rows[].godownId] | unique' "[
  \"$G2\"
]"
call "$OWNER" "$A" GET "/inventory/items/$SV/ledger"; check "service item ledger -> 422" 422 .error.reason INVENTORY_ITEM_NOT_STOCKABLE
call "$OWNER" "$A" GET "/inventory/items/00000000-0000-4000-8000-000000000000/ledger"; check "unknown item -> 404" 404 .error.reason MASTERS_ITEM_NOT_FOUND
call "$OWNER" "$A" GET "/inventory/items/$I1/ledger?from=$BS&to=$TODAY"; check "range spanning two financial years -> 400 DATE_RANGE_INVALID" 400 .error.fieldIssues.from[0].code DATE_RANGE_INVALID
call "$OWNER" "$A" GET "/inventory/items/$I1/ledger?from=2000-01-01&to=$TODAY"; check "ledger from before books start -> 422" 422 .error.reason ACCOUNTING_BEFORE_BOOKS_START
call "$OWNER" "$A" GET "/inventory/items/$I1/ledger?from=$TODAY&to=$BS"; [ "$TODAY" \> "$BS" ] && check "from > to -> 400 DATE_RANGE_INVALID" 400 .error.fieldIssues.from[0].code DATE_RANGE_INVALID

echo "--- AC7 asOf before books start"
call "$OWNER" "$A" GET "/inventory/stock?asOf=2000-01-01"; check "stock asOf before books start -> 422" 422 .error.reason ACCOUNTING_BEFORE_BOOKS_START
call "$OWNER" "$A" GET "/inventory/stock/by-godown?asOf=2000-01-01"; check "by-godown before books start -> 422" 422 .error.reason ACCOUNTING_BEFORE_BOOKS_START
call "$OWNER" "$A" GET "/inventory/stock?asOf=2999-01-01"; check "asOf far ahead -> 422" 422 .error.reason ACCOUNTING_DATE_TOO_FAR_AHEAD
call "$OWNER" "$A" GET "/inventory/stock?asOf=$BS&itemIds=$I1"; check "asOf = books start: opening only (10)" 200 '.items[0].quantity' 10.0000

echo "--- AC8 valuation methods"
call "$OWNER" "$A" GET /inventory/valuation-methods; check "list methods" 200 '.years | length > 0' true
echo "    $(echo "$BODY" | jq -c .)"
FY=$(echo "$BODY" | jq -r '.years[-1].financialYearId')
call "$ACCT" "$A" PUT "/inventory/valuation-methods/$FY" '{"method":"fifo"}'; check "accountant/manager (no settings.edit) -> 403" 403 .error.reason RBAC_PERMISSION_MISSING
call "$OWNER" "$A" PUT "/inventory/valuation-methods/$FY" '{"method":"fifo"}'; check "owner, FY with movements -> 409" 409 .error.reason INVENTORY_METHOD_LOCKED
call "$OWNER" "$A" PUT "/inventory/valuation-methods/00000000-0000-4000-8000-000000000000" '{"method":"fifo"}'; check "unknown FY -> 404" 404
call "$OWNER" "$A" PUT "/inventory/valuation-methods/$FY" '{"method":"lifo"}'; check "bad method -> 400" 400
call "$OWNER" "$A" GET /inventory/valuation-methods; check "locked year says why" 200 '.years[-1].lockedReason' has_movements

echo "--- AC9 tenancy"
call "$OWNER" "$B" GET /inventory/stock; check "owner of A with company B header -> 403" 403
call "$OWNER" "$A" GET "/inventory/godowns/$(sql "select id from godowns where company_id='$B' limit 1")"; check "godown of B under A -> 404" 404 .error.reason INVENTORY_GODOWN_NOT_FOUND
call "$OWNER" "$A" PATCH "/inventory/godowns/$(sql "select id from godowns where company_id='$B' limit 1")/status" '{"status":"inactive"}'; check "status change of B's godown under A -> 404" 404
call "$OWNER" "$A" GET "/inventory/stock?godownId=$(sql "select id from godowns where company_id='$B' limit 1")"; check "stock filtered by B's godown under A -> 404" 404 .error.reason INVENTORY_GODOWN_NOT_FOUND
call "$OWNER" "$A" GET "/inventory/stock/by-godown?godownId=$(sql "select id from godowns where company_id='$B' limit 1")"; check "by-godown with B's godown -> 404" 404
IB=$(sql "insert into items (company_id,name,item_type,unit,hsn_code) values ('$B','T1203 B-item $SUF','goods','NOS','8501') returning id" | head -1)
call "$OWNER" "$A" GET "/inventory/items/$IB/ledger"; check "B's item ledger under A -> 404" 404 .error.reason MASTERS_ITEM_NOT_FOUND
call "" "$A" GET /inventory/stock; check "no token -> 401" 401

echo "--- audit"
echo "    $(sql "select string_agg(distinct action, ', ') from audit_log where company_id='$A' and action like 'inventory.godown.%'")"

# ------------------------------------------------------------------ restore
case "$TOGGLE0" in none) sql "delete from company_feature_toggles where company_id='$A' and feature_key='multi_godown'";; true|false) settoggle "$TOGGLE0";; esac
echo; echo "passed $PASS, failed $FAIL"; [ $FAIL = 0 ]
