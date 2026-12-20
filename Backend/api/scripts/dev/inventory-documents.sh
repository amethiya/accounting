#!/usr/bin/env bash
# T-1204 live check, acceptance criteria 1-9 (not a test suite, not shipped).
#
#   API=http://127.0.0.1:53204/api/v1 DB=postgresql://books:books@127.0.0.1:55432/bookserp \
#     bash scripts/dev/inventory-documents.sh
#
# Needs a scratch stack that is migrated and seeded (demo users, Demo Company A and B), plus curl, jq, psql.
# It creates its own items and godown, and restores the company's toggles, review overrides and period lock at the end.
set -uo pipefail
API=${API:?set API}; DB=${DB:?set DB}
PW='Demo@12345'; PASS=0; FAIL=0
sql() { psql "$DB" -Atq -c "$1"; }
A=$(sql "select id from companies where name='Demo Company A'")
B=$(sql "select id from companies where name='Demo Company B'")
TODAY=$(sql "select ((now() at time zone 'Asia/Kolkata')::date)::text")
login() { curl -s -X POST "$API/auth/login" -H 'content-type: application/json' -d "{\"email\":\"demo-$1@demo.booksERP.test\",\"password\":\"$PW\"}" | jq -r .accessToken; }
OWNER=$(login business-owner); STORE=$(login store-user); ACCT=$(login accountant-manager)
# call TOKEN COMPANY METHOD PATH [BODY] -> sets $CODE and $BODY
call() { local out; out=$(curl -s -w '\n%{http_code}' -X "$3" "$API$4" -H "authorization: Bearer $1" -H "x-company-id: $2" -H 'content-type: application/json' ${5:+-d "$5"}); CODE=${out##*$'\n'}; BODY=${out%$'\n'*}; }
check() { # label expectedCode [jq-expr expected]
  local ok=1; [ "$CODE" = "$2" ] || ok=0
  if [ -n "${3:-}" ]; then [ "$(echo "$BODY" | jq -r "$3")" = "$4" ] || ok=0; fi
  if [ $ok = 1 ]; then PASS=$((PASS+1)); echo "PASS  $1  [$CODE]"; else FAIL=$((FAIL+1)); echo "FAIL  $1  [$CODE] ${3:-} expected ${4:-} :: $(echo "$BODY" | head -c 300)"; fi
}
qty() { sql "select coalesce(sum(case direction when 'in' then quantity else -quantity end),0) from stock_movements where company_id='$A' and item_id='$1' and godown_id='$2' and voided_at is null"; }

# ------------------------------------------------------------------ setup
SUF=$RANDOM
call "$OWNER" "$A" POST /masters/items "{\"name\":\"T1204 Widget $SUF\",\"itemType\":\"goods\",\"unit\":\"NOS\",\"hsnCode\":\"8501\"}"; I1=$(echo "$BODY" | jq -r .id)
call "$OWNER" "$A" POST /masters/items "{\"name\":\"T1204 Gadget $SUF\",\"itemType\":\"goods\",\"unit\":\"NOS\",\"hsnCode\":\"8501\"}"; I2=$(echo "$BODY" | jq -r .id)
G1=$(sql "select id from godowns where company_id='$A' and is_default")
G2=$(sql "insert into godowns (company_id,name) values ('$A','T1204 Annex $SUF') returning id" | head -1)
GB=$(sql "insert into godowns (company_id,name) values ('$B','T1204 B-godown $SUF') returning id" | head -1)
UID_OWNER=$(sql "select id from users where email='demo-business-owner@demo.booksERP.test'")
echo "company A=$A items=$I1,$I2 godowns=$G1,$G2"
sql "insert into company_feature_toggles (company_id,feature_key,enabled,updated_by) values ('$A','multi_godown',false,'$UID_OWNER') on conflict (company_id,feature_key) do update set enabled=false"
LOCK0=$(sql "select coalesce(locked_through::text,'') from accounting_settings where company_id='$A'")

tbody() { echo "{\"date\":\"$TODAY\",\"fromGodownId\":\"$G1\",\"toGodownId\":\"$G2\",\"narration\":\"t1204\",\"lines\":[{\"itemId\":\"$I1\",\"quantity\":\"5\"}]${1:+,$1}}"; }

echo "--- AC2 multi_godown off"
call "$OWNER" "$A" POST /inventory/transfers "$(tbody '"post":false')"; check "transfer with multi_godown off -> 409" 409 .error.reason INVENTORY_MULTI_GODOWN_DISABLED
sql "update company_feature_toggles set enabled=true where company_id='$A' and feature_key='multi_godown'"
call "$OWNER" "$A" POST /inventory/transfers "{\"date\":\"$TODAY\",\"fromGodownId\":\"$G1\",\"toGodownId\":\"$G1\",\"lines\":[{\"itemId\":\"$I1\",\"quantity\":\"1\"}]}"; check "from = to -> 422" 422 .error.reason INVENTORY_SAME_GODOWN

echo "--- stock in: an adjustment brings 20 of item 1 into the default godown"
call "$OWNER" "$A" POST /inventory/adjustments "{\"date\":\"$TODAY\",\"post\":true,\"lines\":[{\"itemId\":\"$I1\",\"godownId\":\"$G1\",\"direction\":\"in\",\"quantity\":\"20\",\"unitCost\":\"10\",\"reason\":\"excess\"}]}"
check "owner posts an 'in' adjustment" 201 .adjustment.status posted
echo "    number: $(echo "$BODY" | jq -r .adjustment.number)"

echo "--- AC1 transfer lifecycle"
call "$STORE" "$A" POST /inventory/transfers "$(tbody '"post":false')"; check "store user creates draft" 201 .transfer.status draft
T1=$(echo "$BODY" | jq -r .transfer.id); V=$(echo "$BODY" | jq -r .transfer.version)
[ "$(echo "$BODY" | jq -r .transfer.number)" = null ] && { PASS=$((PASS+1)); echo "PASS  draft has no number"; } || { FAIL=$((FAIL+1)); echo "FAIL  draft has a number"; }
call "$STORE" "$A" POST /inventory/transfers "$(tbody '"post":true')"; check "store user post:true -> 403" 403 .error.reason RBAC_PERMISSION_MISSING
call "$STORE" "$A" POST "/inventory/transfers/$T1/post" "{\"expectedVersion\":$V}"; check "store user post route -> 403" 403
call "$OWNER" "$A" POST "/inventory/transfers/$T1/post" "{\"expectedVersion\":$V}"; check "owner posts the draft" 200 .transfer.status posted
echo "    number: $(echo "$BODY" | jq -r .transfer.number)"
N1=$(echo "$BODY" | jq -r .transfer.number); case "$N1" in ST/*/00001) PASS=$((PASS+1)); echo "PASS  number shape ST/<fy>/00001";; *) echo "INFO  number is $N1 (a previous run consumed earlier numbers)";; esac
echo "    movements: $(sql "select count(*) from stock_movements where source_id='$T1' and voided_at is null") live; item1 godown1=$(qty $I1 $G1) godown2=$(qty $I1 $G2) (expect 15 / 5)"
[ "$(sql "select count(*) from stock_movements where source_id='$T1' and unit_cost is null")" = 2 ] && { PASS=$((PASS+1)); echo "PASS  two movements, no cost"; } || { FAIL=$((FAIL+1)); echo "FAIL  movement shape"; }
[ "$(qty $I1 $G1)" = "15.0000" ] && [ "$(qty $I1 $G2)" = "5.0000" ] && { PASS=$((PASS+1)); echo "PASS  godown quantities moved"; } || { FAIL=$((FAIL+1)); echo "FAIL  godown quantities"; }

echo "--- AC3 negative stock is a warning"
call "$OWNER" "$A" POST /inventory/adjustments "{\"date\":\"$TODAY\",\"post\":true,\"lines\":[{\"itemId\":\"$I2\",\"godownId\":\"$G1\",\"direction\":\"out\",\"quantity\":\"3\",\"reason\":\"shortage\"}]}"
check "out larger than stock posts" 201 .warnings[0].code STOCK_GOES_NEGATIVE
echo "$BODY" | jq -c .warnings
AOUT=$(echo "$BODY" | jq -r .adjustment.id); AOUT_V=$(echo "$BODY" | jq -r .adjustment.version)

echo "--- AC4 value fields"
adj() { echo "{\"date\":\"$TODAY\",\"narration\":\"$1\",\"lines\":[{\"itemId\":\"$I2\",\"godownId\":\"$G1\",\"direction\":\"in\",\"quantity\":\"4\"${2:+,\"unitCost\":\"$2\"},\"reason\":\"physical_count\"}]}"; }
call "$STORE" "$A" POST /inventory/adjustments "$(adj x 5.5)"; check "store user sends unitCost -> 403" 403 .error.reason INVENTORY_VALUE_FIELD_FORBIDDEN
call "$ACCT" "$A" POST /inventory/adjustments "$(adj acct 5.5)"; check "accountant creates draft with unitCost" 201 .adjustment.lines[0].unitCost 5.5000
AD=$(echo "$BODY" | jq -r .adjustment.id); ADV=$(echo "$BODY" | jq -r .adjustment.version)
call "$STORE" "$A" GET "/inventory/adjustments/$AD"; check "store user reads: unitCost hidden" 200 .lines[0].unitCost null
call "$STORE" "$A" PUT "/inventory/adjustments/$AD" "$(adj 'edited by store' | jq -c ". + {expectedVersion:$ADV}")"; check "store user edits narration, same lines, no cost" 200 .adjustment.narration 'edited by store'
echo "    stored cost: $(sql "select unit_cost from stock_adjustment_lines where adjustment_id='$AD'") (expect 5.5000)"
[ "$(sql "select unit_cost from stock_adjustment_lines where adjustment_id='$AD'")" = "5.5000" ] && { PASS=$((PASS+1)); echo "PASS  stored cost kept"; } || { FAIL=$((FAIL+1)); echo "FAIL  stored cost lost"; }
call "$OWNER" "$A" POST /inventory/adjustments "{\"date\":\"$TODAY\",\"lines\":[{\"itemId\":\"$I2\",\"godownId\":\"$G1\",\"direction\":\"out\",\"quantity\":\"1\",\"unitCost\":\"2\",\"reason\":\"damage\"}]}"; check "unitCost on an out line -> 400 field NOT_ALLOWED" 400 '.error.fieldIssues["lines.0.unitCost"][0].code' NOT_ALLOWED

echo "--- AC7 versions and states"
ADV=$(sql "select version from stock_adjustments where id='$AD'")
call "$OWNER" "$A" PUT "/inventory/adjustments/$AD" "$(adj stale | jq -c ". + {expectedVersion:1}")"; check "stale expectedVersion -> 409" 409 .error.reason INVENTORY_VERSION_CONFLICT
call "$OWNER" "$A" PUT "/inventory/transfers/$T1" "$(tbody "\"expectedVersion\":2")"; check "PUT on a posted transfer -> 409" 409 .error.reason INVENTORY_DOCUMENT_STATE_INVALID

echo "--- AC5 locked period: nothing written, number not consumed"
call "$OWNER" "$A" POST /inventory/adjustments "$(adj lockme)"; check "draft for lock test" 201
AL=$(echo "$BODY" | jq -r .adjustment.id); ALV=$(echo "$BODY" | jq -r .adjustment.version)
SEQ0=$(sql "select coalesce(max(next_value),0) from number_series where company_id='$A' and series_key='inventory.stock_adjustment'" 2>/dev/null)
sql "update accounting_settings set locked_through='$TODAY' where company_id='$A'"
call "$OWNER" "$A" POST "/inventory/adjustments/$AL/post" "{\"expectedVersion\":$ALV}"; check "post into locked period -> 409" 409 .error.reason ACCOUNTING_PERIOD_LOCKED
SEQ1=$(sql "select coalesce(max(next_value),0) from number_series where company_id='$A' and series_key='inventory.stock_adjustment'" 2>/dev/null)
echo "    series next_value before=$SEQ0 after=$SEQ1; movements for that draft: $(sql "select count(*) from stock_movements where source_id='$AL'")"
[ "$SEQ0" = "$SEQ1" ] && [ "$(sql "select count(*) from stock_movements where source_id='$AL'")" = 0 ] && { PASS=$((PASS+1)); echo "PASS  rolled back"; } || { FAIL=$((FAIL+1)); echo "FAIL  not rolled back"; }
if [ -n "$LOCK0" ]; then sql "update accounting_settings set locked_through='$LOCK0' where company_id='$A'"; else sql "update accounting_settings set locked_through=NULL where company_id='$A'"; fi
call "$OWNER" "$A" POST "/inventory/adjustments/$AL/post" "{\"expectedVersion\":$ALV}"; check "post after unlock" 200 .adjustment.status posted
echo "    number: $(echo "$BODY" | jq -r .adjustment.number)"

echo "--- AC6 void"
VER=$(sql "select version from stock_adjustments where id='$AL'")
call "$STORE" "$A" POST "/inventory/adjustments/$AL/void" "{\"expectedVersion\":$VER,\"reason\":\"x\"}"; check "store user void -> 403" 403
call "$OWNER" "$A" POST "/inventory/adjustments/$AL/void" "{\"expectedVersion\":$VER,\"reason\":\"entered twice\"}"; check "owner voids" 200 .adjustment.status voided
echo "    voided movements: $(sql "select count(*) from stock_movements where source_id='$AL' and voided_at is not null") live: $(sql "select count(*) from stock_movements where source_id='$AL' and voided_at is null")"
VER=$(sql "select version from stock_adjustments where id='$AL'")
call "$OWNER" "$A" POST "/inventory/adjustments/$AL/void" "{\"expectedVersion\":$VER,\"reason\":\"again\"}"; check "void again -> 409" 409 .error.reason INVENTORY_DOCUMENT_STATE_INVALID

echo "--- discard"
call "$OWNER" "$A" POST /inventory/transfers "$(tbody '"post":false')"; TD=$(echo "$BODY" | jq -r .transfer.id)
call "$OWNER" "$A" POST "/inventory/transfers/$TD/discard" '{"expectedVersion":1}'; check "discard draft" 200 .transfer.status discarded
call "$OWNER" "$A" POST "/inventory/transfers/$TD/post" '{"expectedVersion":2}'; check "post a discarded draft -> 409" 409 .error.reason INVENTORY_DOCUMENT_STATE_INVALID

echo "--- AC8 review policy internal for stock_transfer"
sql "insert into company_review_policy_overrides (company_id,document_type,policy,updated_by) values ('$A','stock_transfer','internal','$UID_OWNER') on conflict (company_id,document_type) do update set policy='internal'"
call "$OWNER" "$A" POST /inventory/transfers "$(tbody '"post":true')"; check "direct post:true under internal -> 403" 403 .error.reason REVIEW_SUBMISSION_REQUIRED
call "$OWNER" "$A" POST /inventory/transfers "$(tbody '"post":false')"; TR=$(echo "$BODY" | jq -r .transfer.id); TRV=$(echo "$BODY" | jq -r .transfer.version)
call "$OWNER" "$A" POST "/inventory/transfers/$TR/post" "{\"expectedVersion\":$TRV}"; check "direct post route under internal -> 403" 403 .error.reason REVIEW_SUBMISSION_REQUIRED
sql "delete from company_review_policy_overrides where company_id='$A' and document_type='stock_transfer'"

echo "--- AC9 cross-company"
call "$OWNER" "$A" POST /inventory/transfers "{\"date\":\"$TODAY\",\"fromGodownId\":\"$G1\",\"toGodownId\":\"$GB\",\"lines\":[{\"itemId\":\"$I1\",\"quantity\":\"1\"}]}"; check "godown of company B -> 404" 404 .error.reason INVENTORY_GODOWN_NOT_FOUND
call "$OWNER" "$B" POST /inventory/adjustments "{\"date\":\"$TODAY\",\"lines\":[{\"itemId\":\"$I1\",\"godownId\":\"$GB\",\"direction\":\"in\",\"quantity\":\"1\",\"reason\":\"excess\"}]}"; echo "    owner has no access to B: [$CODE] $(echo "$BODY" | jq -r .error.reason)"
call "$OWNER" "$A" GET "/inventory/transfers/$T1"; check "own transfer readable in A" 200
call "$OWNER" "$B" GET "/inventory/transfers/$T1"; echo "    A's transfer asked under company B header: [$CODE] $(echo "$BODY" | jq -r .error.reason)"
call "$OWNER" "$A" GET "/inventory/transfers?pageSize=100"; echo "    list under A: $(echo "$BODY" | jq '.data|length') rows, total $(echo "$BODY" | jq .total)"
echo "    rows of other companies in A's list: $(sql "select count(*) from stock_transfers where company_id<>'$A'")  (table total outside A, for scale)"

echo "--- list and filters"
call "$OWNER" "$A" GET "/inventory/transfers?status=posted&godownId=$G2&itemId=$I1&sort=number&order=asc"; check "list filters" 200 '.data|length' 1
call "$OWNER" "$A" GET "/inventory/adjustments?search=t1204&from=$TODAY&to=$TODAY"; check "adjustment list" 200
call "$OWNER" "$A" GET "/inventory/adjustments?pageSize=0"; check "bad query -> 400" 400

# ---------------------------------------------------------------- cleanup of toggles
sql "delete from company_feature_toggles where company_id='$A' and feature_key='multi_godown'"
echo; echo "passed $PASS, failed $FAIL"; [ $FAIL = 0 ]
