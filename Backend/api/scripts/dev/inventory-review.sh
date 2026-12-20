#!/usr/bin/env bash
# T-1205 live check, acceptance criteria 1-7, 9 (not a test suite, not shipped).
#   API=http://127.0.0.1:53805/api/v1 DB=postgresql://books:books@127.0.0.1:55805/bookserp bash scripts/dev/inventory-review.sh
# Needs a migrated and seeded scratch stack (seed-inventory ran), plus curl, jq, psql.
set -uo pipefail
API=${API:?set API}; DB=${DB:?set DB}
PW='Demo@12345'; PASS=0; FAIL=0
sql() { psql "$DB" -Atq -c "$1"; }
A=$(sql "select id from companies where name='Demo Company A'")
D=$(sql "select id from companies where name='Demo Company D'")
FIRM=$(sql "select id from ca_firms where name='Demo CA Firm'")
TODAY=$(sql "select ((now() at time zone 'Asia/Kolkata')::date)::text")
login() { curl -s -X POST "$API/auth/login" -H 'content-type: application/json' -d "{\"email\":\"demo-$1@demo.booksERP.test\",\"password\":\"$PW\"}" | jq -r .accessToken; }
STORE=$(login store-user); MGR=$(login ca-manager); DACC=$(login d-accountant); DOWN=$(login d-owner)
call() { local out; out=$(curl -s -w '\n%{http_code}' -X "$3" "$API$4" -H "authorization: Bearer $1" -H "x-company-id: $2" -H 'content-type: application/json' -H "idempotency-key: k-$RANDOM$RANDOM$RANDOM" ${5:+-d "$5"}); CODE=${out##*$'\n'}; BODY=${out%$'\n'*}; }
check() { local ok=1; [ "$CODE" = "$2" ] || ok=0
  if [ -n "${3:-}" ]; then [ "$(echo "$BODY" | jq -r "$3")" = "$4" ] || ok=0; fi
  if [ $ok = 1 ]; then PASS=$((PASS+1)); echo "PASS  $1  [$CODE]"; else FAIL=$((FAIL+1)); echo "FAIL  $1  [$CODE] ${3:-} expected ${4:-} :: $(echo "$BODY" | head -c 400)"; fi; }
ok() { if [ "$2" = 1 ]; then PASS=$((PASS+1)); echo "PASS  $1"; else FAIL=$((FAIL+1)); echo "FAIL  $1"; fi; }

ITEM=$(sql "select id from items where company_id='$A' and name='Demo Widget'")
GIZ=$(sql "select id from items where company_id='$A' and name='Demo Gizmo'")
G1=$(sql "select id from godowns where company_id='$A' and is_default")
adj() { echo "{\"date\":\"$TODAY\",\"narration\":\"t1205 $1\",\"lines\":[{\"itemId\":\"$2\",\"godownId\":\"$G1\",\"direction\":\"out\",\"quantity\":\"$3\",\"reason\":\"damage\"}]}"; }

echo "--- AC1 submit"
call "$STORE" "$A" POST /inventory/adjustments "$(adj clean "$ITEM" 1)"; check "store user creates draft" 201 .adjustment.status draft
S1=$(echo "$BODY" | jq -r .adjustment.id); V1=$(echo "$BODY" | jq -r .adjustment.version)
call "$STORE" "$A" POST /review/submissions "{\"documentType\":\"stock_adjustment\",\"documentId\":\"$S1\",\"documentVersion\":$V1}"; check "submit" 201 .item.state submitted
R1=$(echo "$BODY" | jq -r .item.id); RV1=$(echo "$BODY" | jq -r .item.version)
echo "    route=$(echo "$BODY" | jq -r .item.route) amount=$(echo "$BODY" | jq -r .item.amount)"
call "$STORE" "$A" POST /inventory/adjustments "$(adj negative "$GIZ" 100000)"; S2=$(echo "$BODY" | jq -r .adjustment.id); V2=$(echo "$BODY" | jq -r .adjustment.version)
call "$STORE" "$A" POST /review/submissions "{\"documentType\":\"stock_adjustment\",\"documentId\":\"$S2\",\"documentVersion\":$V2}"; R2=$(echo "$BODY" | jq -r .item.id); RV2=$(echo "$BODY" | jq -r .item.version)
out=$(curl -s "$API/practice/review-queue?pageSize=100" -H "authorization: Bearer $MGR" -H "x-scope: ca_firm:$FIRM")
ok "firm queue lists the item as stock_adjustment" "$(echo "$out" | jq --arg id "$R1" '[.. | objects | select(.id? == $id and .documentType? == "stock_adjustment")] | length > 0' | sed 's/true/1/;s/false/0/')"

echo "--- AC5 direct post of a submitted document"
call "$STORE" "$A" POST "/inventory/adjustments/$S1/post" "{\"expectedVersion\":$V1}"; echo "    store user: [$CODE] $(echo "$BODY" | jq -r .error.reason)"
call "$MGR" "$A" POST "/inventory/adjustments/$S1/post" "{\"expectedVersion\":$V1}"; check "post on submitted -> 409" 409 .error.reason REVIEW_USE_REVIEW_ACTION

echo "--- AC2 open + approve"
call "$MGR" "$A" GET "/review/items/$R2"; check "open negative one" 200
echo "    voucherPreview=$(echo "$BODY" | jq -c .voucherPreview) warnings=$(echo "$BODY" | jq -c "[.. | objects | select(has(\"reason\")) | .reason]" | head -c 200)"
call "$MGR" "$A" POST "/review/items/$R1/open" '{}'
call "$MGR" "$A" POST "/review/items/$R1/approve" "{\"expectedVersion\":$RV1,\"confirmed\":true}"
check "approve clean" 200 .item.state approved
echo "    voucher=$(echo "$BODY" | jq -c .voucher) number=$(echo "$BODY" | jq -r .item.documentNumber)"
ok "document posted with SA number" "$([ "$(sql "select status||' '||number from stock_adjustments where id='$S1'")" ] && sql "select (status='posted' and number like 'SA/%')::int from stock_adjustments where id='$S1'")"
echo "    movements: $(sql "select count(*) from stock_movements where source_id='$S1' and voided_at is null")"

echo "--- AC7 bulk approve (clean + negative)"
call "$STORE" "$A" POST /inventory/adjustments "$(adj bulkclean "$ITEM" 1)"; S3=$(echo "$BODY" | jq -r .adjustment.id); V3=$(echo "$BODY" | jq -r .adjustment.version)
call "$STORE" "$A" POST /review/submissions "{\"documentType\":\"stock_adjustment\",\"documentId\":\"$S3\",\"documentVersion\":$V3}"; R3=$(echo "$BODY" | jq -r .item.id); RV3=$(echo "$BODY" | jq -r .item.version)
call "$MGR" "$A" POST /review/items/bulk-approve "{\"items\":[{\"id\":\"$R3\",\"expectedVersion\":$RV3},{\"id\":\"$R2\",\"expectedVersion\":$RV2}],\"confirmed\":true,\"expected\":{\"count\":2,\"totalAmount\":\"0.00\"}}"
echo "    [$CODE] $(echo "$BODY" | head -c 600)"
ok "clean approved, negative skipped with REVIEW_BULK_HAS_WARNINGS" "$(echo "$BODY" | jq '(.results|map(.outcome)|sort)==["approved","skipped"] and ([.results[]|select(.outcome=="skipped")][0].reason=="REVIEW_BULK_HAS_WARNINGS")' | sed 's/true/1/;s/false/0/')"

echo "--- AC3/AC4 reviewer edit, reject, author edit, resubmit"
call "$STORE" "$A" POST /inventory/adjustments "$(adj edit "$ITEM" 2)"; S4=$(echo "$BODY" | jq -r .adjustment.id); V4=$(echo "$BODY" | jq -r .adjustment.version)
call "$STORE" "$A" POST /review/submissions "{\"documentType\":\"stock_adjustment\",\"documentId\":\"$S4\",\"documentVersion\":$V4}"; R4=$(echo "$BODY" | jq -r .item.id); RV4=$(echo "$BODY" | jq -r .item.version)
call "$MGR" "$A" POST "/review/items/$R4/open" '{}'
call "$MGR" "$A" PUT "/inventory/adjustments/$S4" "{\"expectedVersion\":$V4,\"date\":\"$TODAY\",\"narration\":\"t1205 edit\",\"lines\":[{\"itemId\":\"$ITEM\",\"godownId\":\"$G1\",\"direction\":\"out\",\"quantity\":\"3\",\"reason\":\"damage\"}]}"; check "reviewer edits quantity 2 -> 3" 200
ok "reviewer_edited event recorded" "$(sql "select (count(*)>0)::int from review_events where review_item_id='$R4' and kind='reviewer_edited'")"
call "$MGR" "$A" GET "/review/items/$R4/events"; echo "    events: $(echo "$BODY" | jq -c '[.. | objects | select(has("kind")) | .kind]' | head -c 200)"
call "$MGR" "$A" GET "/review/items/$R4"; RV4=$(echo "$BODY" | jq -r .item.version)
call "$MGR" "$A" POST "/review/items/$R4/reject" "{\"expectedVersion\":$RV4,\"comment\":\"Count again\"}"; check "reject" 200 .item.state returned
[ "$CODE" = 200 ] || { call "$MGR" "$A" GET "/review/items/$R4"; }
call "$STORE" "$A" GET "/inventory/adjustments/$S4"; V4=$(echo "$BODY" | jq -r .version)
call "$STORE" "$A" PUT "/inventory/adjustments/$S4" "{\"expectedVersion\":$V4,\"date\":\"$TODAY\",\"narration\":\"t1205 author fix\",\"lines\":[{\"itemId\":\"$ITEM\",\"godownId\":\"$G1\",\"direction\":\"out\",\"quantity\":\"4\",\"reason\":\"damage\"}]}"; check "author edit while returned" 200
ok "author_edited event with before/after" "$(sql "select (count(*)>0)::int from review_events where review_item_id='$R4' and kind='author_edited' and snapshot is not null")"
call "$STORE" "$A" GET "/inventory/adjustments/$S4"; V4=$(echo "$BODY" | jq -r .version)
call "$STORE" "$A" POST /review/submissions "{\"documentType\":\"stock_adjustment\",\"documentId\":\"$S4\",\"documentVersion\":$V4}"; check "resubmit" 200 .item.submissionCount 2
RV4=$(echo "$BODY" | jq -r .item.version)

echo "--- AC6 locked period"
LOCK0=$(sql "select coalesce(locked_through::text,'') from accounting_settings where company_id='$A'")
sql "update accounting_settings set locked_through='$TODAY' where company_id='$A'"
call "$MGR" "$A" POST "/review/items/$R4/open" '{}'
call "$MGR" "$A" POST "/review/items/$R4/approve" "{\"expectedVersion\":$RV4,\"confirmed\":true}"; check "approval blocked (rolled back)" 409 .error.reason REVIEW_APPROVAL_BLOCKED
echo "    [$CODE] $(echo "$BODY" | jq -c '{r:.error.reason,p:.error.params}')"
ok "item still submitted, doc still draft, no movements" "$(sql "select (i.state='submitted' and d.status='draft' and d.number is null and (select count(*) from stock_movements where source_id=d.id)=0)::int from review_items i, stock_adjustments d where i.id='$R4' and d.id='$S4'")"
if [ -n "$LOCK0" ]; then sql "update accounting_settings set locked_through='$LOCK0' where company_id='$A'"; else sql "update accounting_settings set locked_through=NULL where company_id='$A'"; fi
call "$MGR" "$A" GET "/review/items/$R4"; RV4=$(echo "$BODY" | jq -r .item.version)
call "$MGR" "$A" POST "/review/items/$R4/approve" "{\"expectedVersion\":$RV4,\"confirmed\":true}"; check "approve after unlock posts the edited quantity" 200 .item.state approved
echo "    posted qty: $(sql "select quantity from stock_movements where source_id='$S4' and voided_at is null")"

echo "--- AC9 Company D"
DACC=$(login d-accountant); DOWN=$(login d-owner)
DI=$(sql "select id from items where company_id='$D' and name='Demo Showroom Item'")
DG1=$(sql "select id from godowns where company_id='$D' and is_default"); DG2=$(sql "select id from godowns where company_id='$D' and name='Showroom'")
call "$DACC" "$D" POST /inventory/transfers "{\"date\":\"$TODAY\",\"fromGodownId\":\"$DG1\",\"toGodownId\":\"$DG2\",\"narration\":\"t1205 D\",\"lines\":[{\"itemId\":\"$DI\",\"quantity\":\"2\"}]}"; DT=$(echo "$BODY" | jq -r .transfer.id); DV=$(echo "$BODY" | jq -r .transfer.version)
call "$DACC" "$D" POST /review/submissions "{\"documentType\":\"stock_transfer\",\"documentId\":\"$DT\",\"documentVersion\":$DV}"; check "accountant submits" 201 .item.state submitted
DR=$(echo "$BODY" | jq -r .item.id); DRV=$(echo "$BODY" | jq -r .item.version)
echo "    route=$(echo "$BODY" | jq -r .item.route) counterparty=$(echo "$BODY" | jq -r .item.counterpartyName)"
call "$DACC" "$D" POST "/review/items/$DR/approve" "{\"expectedVersion\":$DRV,\"confirmed\":true}"; check "self-approval refused" 403 .error.reason REVIEW_SELF_APPROVAL_FORBIDDEN
call "$DOWN" "$D" POST "/review/items/$DR/approve" "{\"expectedVersion\":$DRV,\"confirmed\":true}"; check "owner approves" 200 .item.state approved
echo "    transfer: $(sql "select status||' '||number from stock_transfers where id='$DT'")"

echo "--- AC8 no money in snapshots / summaries"
n=$(sql "select count(*) from review_events e join review_items i on i.id=e.review_item_id where i.document_type like 'stock_%' and (e.snapshot::text ~* '(cost|price|rate\"|\"money\"|amount)')")
ok "no cost/value/money in stock review snapshots ($n hits)" "$([ "$n" = 0 ] && echo 1 || echo 0)"
ok "all stock review_items amount = 0.00" "$(sql "select (count(*)=0)::int from review_items where document_type like 'stock_%' and amount<>0")"
echo; echo "passed $PASS, failed $FAIL"; [ $FAIL = 0 ]
