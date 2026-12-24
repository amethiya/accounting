#!/usr/bin/env bash
# T-1303 live check, acceptance criteria 1-11 (not a test suite, not shipped).
#   API=http://127.0.0.1:53713/api/v1 DB=postgresql://books:books@127.0.0.1:55713/bookserp bash scripts/dev/sales-review.sh
# Needs a migrated and seeded scratch stack (seed-sales ran), plus curl, jq, psql. Run it ONCE per fresh seed:
# it approves the two seeded submitted invoices (AC8) and locks and unlocks Company A's books (AC6, AC7).
set -uo pipefail
API=${API:?set API}; DB=${DB:?set DB}
PW='Demo@12345'; PASS=0; FAIL=0
sql() { psql "$DB" -Atq -c "$1"; }
A=$(sql "select id from companies where name='Demo Company A'")
D=$(sql "select id from companies where name='Demo Company D'")
FIRM=$(sql "select id from ca_firms where name='Demo CA Firm'")
TODAY=$(sql "select ((now() at time zone 'Asia/Kolkata')::date)::text")
login() { curl -s -X POST "$API/auth/login" -H 'content-type: application/json' -d "{\"email\":\"demo-$1@demo.booksERP.test\",\"password\":\"$PW\"}" | jq -r .accessToken; }
SALES=$(login sales-user); MGR=$(login ca-manager); OWNER=$(login business-owner); DACC=$(login d-accountant); DOWN=$(login d-owner)
call() { local out; out=$(curl -s -w '\n%{http_code}' -X "$3" "$API$4" -H "authorization: Bearer $1" -H "x-company-id: $2" -H 'content-type: application/json' -H "idempotency-key: k-$RANDOM$RANDOM$RANDOM" ${5:+-d "$5"}); CODE=${out##*$'\n'}; BODY=${out%$'\n'*}; }
check() { local ok=1; [ "$CODE" = "$2" ] || ok=0
  if [ -n "${3:-}" ]; then [ "$(echo "$BODY" | jq -r "$3")" = "$4" ] || ok=0; fi
  if [ $ok = 1 ]; then PASS=$((PASS+1)); echo "PASS  $1  [$CODE]"; else FAIL=$((FAIL+1)); echo "FAIL  $1  [$CODE] ${3:-} expected ${4:-} :: $(echo "$BODY" | head -c 500)"; fi; }
ok() { if [ "$2" = 1 ]; then PASS=$((PASS+1)); echo "PASS  $1"; else FAIL=$((FAIL+1)); echo "FAIL  $1"; fi; }
b2i() { [ "$1" = true ] && echo 1 || { [ "$1" = t ] && echo 1 || echo 0; }; }

CUST=$(sql "select id from parties where company_id='$A' and name='Sharma Traders'")
BLR=$(sql "select id from parties where company_id='$A' and name='Bengaluru Retail Pvt Ltd'")
WIDGET=$(sql "select id from items where company_id='$A' and name='Demo Widget'")
R18=$(sql "select id from tax_rates where company_id='$A' and rate=18 limit 1")
LOCK0=$(sql "select coalesce(locked_through::text,'') from accounting_settings where company_id='$A'")
restore() { if [ -n "$LOCK0" ]; then sql "update accounting_settings set locked_through='$LOCK0' where company_id='$A'"; else sql "update accounting_settings set locked_through=NULL where company_id='$A'"; fi; }
trap restore EXIT
inv() { echo "{\"date\":\"${3:-$TODAY}\",\"customerId\":\"$1\",\"notes\":\"t1303 $RANDOM\",\"lines\":[{\"itemId\":\"$WIDGET\",\"quantity\":\"${2:-2}\",\"rate\":\"100.00\",\"taxRateId\":\"$R18\"}]}"; }
seq_next() { sql "select next_value from number_series where company_id='$A' and series_key='sales.invoice' order by 1 desc limit 1"; }
submit() { call "$1" "$A" POST /review/submissions "{\"documentType\":\"sales_invoice\",\"documentId\":\"$2\",\"documentVersion\":$3}"; }

echo "--- AC1 submit numbers the invoice"
call "$SALES" "$A" POST /sales/invoices "$(inv "$CUST" 3)"; check "sales user creates a draft" 201 .document.status draft
I1=$(echo "$BODY" | jq -r .document.id); V1=$(echo "$BODY" | jq -r .document.version); GT1=$(echo "$BODY" | jq -r .document.totals.grandTotal)
check "draft has no number" 201 .document.number null
submit "$SALES" "$I1" "$V1"; check "submit" 201 .item.state submitted
check "route practice" 201 .item.route practice
check "number INV/<fy>/..." 201 '.item.documentNumber|test("^INV/[0-9-]+/[0-9]+$")' true
check "amount = grand total" 201 .item.amount "$GT1"
N1=$(echo "$BODY" | jq -r .item.documentNumber); R1=$(echo "$BODY" | jq -r .item.id); RV1=$(echo "$BODY" | jq -r .item.version)
call "$SALES" "$A" GET "/sales/invoices/$I1"; check "invoice shows the number" 200 .number "$N1"
check "review.state submitted" 200 .review.state submitted
check "status still draft" 200 .status draft
out=$(curl -s "$API/practice/review-queue?pageSize=100" -H "authorization: Bearer $MGR" -H "x-scope: ca_firm:$FIRM")
ok "firm queue lists it as sales_invoice" "$(echo "$out" | jq --arg id "$R1" '[.. | objects | select(.id? == $id and .documentType? == "sales_invoice")] | length > 0' | sed 's/true/1/;s/false/0/')"

echo "--- AC2 locked, withdraw keeps the number, resubmit keeps it"
call "$SALES" "$A" GET "/sales/invoices/$I1"; VV=$(echo "$BODY" | jq -r .version)
call "$SALES" "$A" PUT "/sales/invoices/$I1" "$(inv "$CUST" 3 | jq -c ". + {expectedVersion:$VV}")"; check "PUT while submitted -> 409 locked" 409 .error.reason REVIEW_DOCUMENT_LOCKED
call "$SALES" "$A" POST "/sales/invoices/$I1/post" "{\"expectedVersion\":$VV,\"confirmed\":true}"; echo "      direct post by sales user: [$CODE] $(echo "$BODY" | jq -r .error.reason)"
call "$MGR" "$A" POST "/sales/invoices/$I1/post" "{\"expectedVersion\":$VV,\"confirmed\":true}"; check "direct post of an item under review -> 409" 409 .error.reason REVIEW_USE_REVIEW_ACTION
call "$SALES" "$A" POST "/sales/invoices/$I1/discard" "{\"expectedVersion\":$VV}"; check "discard route of an item under review -> 409" 409 .error.reason REVIEW_USE_REVIEW_ACTION
call "$SALES" "$A" POST "/review/items/$R1/withdraw" "{\"expectedVersion\":$RV1}"; check "withdraw" 200 .item.state draft
call "$SALES" "$A" GET "/sales/invoices/$I1"; check "number kept after withdraw" 200 .number "$N1"
VV=$(echo "$BODY" | jq -r .version)
submit "$SALES" "$I1" "$VV"; check "resubmit" 200 .item.state submitted
check "same number" 200 .item.documentNumber "$N1"
RV1=$(echo "$BODY" | jq -r .item.version)

echo "--- AC3 open and approve"
call "$MGR" "$A" GET "/review/items/$R1"; check "manager opens" 200
echo "      preview: $(echo "$BODY" | jq -c '[.voucherPreview.lines[]|{l:.ledgerName,d:.debit,c:.credit}]')"
ok "preview balanced" "$(echo "$BODY" | jq '.voucherPreview.balanced' | sed 's/true/1/;s/false/0/')"
call "$MGR" "$A" POST "/review/items/$R1/open" '{}'
call "$MGR" "$A" GET "/review/items/$R1"; RV1=$(echo "$BODY" | jq -r .item.version)
call "$MGR" "$A" POST "/review/items/$R1/approve" "{\"expectedVersion\":$RV1}"; check "approve without confirmed -> refused" 400 .error.reason REVIEW_NOT_CONFIRMED
call "$MGR" "$A" POST "/review/items/$R1/approve" "{\"expectedVersion\":$RV1,\"confirmed\":true}"; check "approve" 200 .item.state posted
check "voucher number = invoice number" 200 .voucher.number "$N1"
call "$SALES" "$A" GET "/sales/invoices/$I1"; check "invoice posted" 200 .status posted
check "invoice number unchanged" 200 .number "$N1"
ok "voucher created_by = sales user, approved_by = manager" "$(sql "select (v.created_by=(select id from users where email='demo-sales-user@demo.booksERP.test') and v.approved_by=(select id from users where email='demo-ca-manager@demo.booksERP.test'))::int from vouchers v join sales_documents d on d.voucher_id=v.id where d.id='$I1'")"
echo "      movements: $(sql "select kind, direction, quantity from stock_movements where source_id='$I1' and voided_at is null")"
ok "stock moved" "$(sql "select (count(*)=1)::int from stock_movements where source_id='$I1' and kind='sale_out'")"
ok "voucher balanced" "$(sql "select (sum(l.debit)=sum(l.credit))::int from voucher_lines l join sales_documents d on d.voucher_id=l.voucher_id where d.id='$I1'")"

echo "--- AC4 reviewer edit"
call "$SALES" "$A" POST /sales/invoices "$(inv "$CUST" 2)"; I4=$(echo "$BODY" | jq -r .document.id); V4=$(echo "$BODY" | jq -r .document.version)
submit "$SALES" "$I4" "$V4"; R4=$(echo "$BODY" | jq -r .item.id)
call "$MGR" "$A" POST "/review/items/$R4/open" '{}'
call "$MGR" "$A" GET "/sales/invoices/$I4"; V4=$(echo "$BODY" | jq -r .version)
call "$MGR" "$A" PUT "/sales/invoices/$I4" "$(inv "$CUST" 5 | jq -c ". + {expectedVersion:$V4}")"; check "reviewer edits quantity 2 -> 5" 200
call "$MGR" "$A" GET "/review/items/$R4/events"
echo "      events: $(echo "$BODY" | jq -c '[.. | objects | select(has("kind")) | .kind]' | head -c 200)"
ok "reviewer_edited event with before and after snapshots" "$(sql "select (count(*)=1)::int from review_events where review_item_id='$R4' and kind='reviewer_edited' and snapshot is not null and before_snapshot is not null")"
echo "      changed cells: $(sql "select jsonb_path_query_array(before_snapshot, '\$.tables[0].rows[0].cells') ->> 0 is not null from review_events where review_item_id='$R4' and kind='reviewer_edited'")"
sql "select (b.k||': '||(b.v->>'value')||' -> '||(a.v->>'value')) from review_events e, jsonb_each(e.before_snapshot->'tables'->0->'rows'->0->'cells') b(k,v), jsonb_each(e.snapshot->'tables'->0->'rows'->0->'cells') a(k,v) where e.review_item_id='$R4' and e.kind='reviewer_edited' and a.k=b.k and a.v is distinct from b.v" | sed 's/^/      /'
call "$MGR" "$A" GET "/review/items/$R4"; RV4=$(echo "$BODY" | jq -r .item.version)
call "$MGR" "$A" POST "/review/items/$R4/approve" "{\"expectedVersion\":$RV4,\"confirmed\":true}"; check "approve posts the edited figures" 200 .item.state posted
ok "voucher total = edited total (590.00)" "$(sql "select (v.total_debit=590.00)::int from (select sum(l.debit) total_debit from voucher_lines l join sales_documents d on d.voucher_id=l.voucher_id where d.id='$I4') v")"
ok "movement quantity 5" "$(sql "select (quantity=5)::int from stock_movements where source_id='$I4' and voided_at is null")"

echo "--- AC5 reject, author edit, resubmit, discard of a returned numbered invoice"
call "$SALES" "$A" POST /sales/invoices "$(inv "$CUST" 1)"; I5=$(echo "$BODY" | jq -r .document.id); V5=$(echo "$BODY" | jq -r .document.version)
submit "$SALES" "$I5" "$V5"; R5=$(echo "$BODY" | jq -r .item.id); N5=$(echo "$BODY" | jq -r .item.documentNumber)
call "$MGR" "$A" POST "/review/items/$R5/open" '{}'
call "$MGR" "$A" GET "/review/items/$R5"; RV5=$(echo "$BODY" | jq -r .item.version)
call "$MGR" "$A" POST "/review/items/$R5/reject" "{\"expectedVersion\":$RV5,\"comment\":\"Check the quantity\"}"; check "reject with a comment" 200 .item.state returned
call "$SALES" "$A" GET "/sales/invoices/$I5"; V5=$(echo "$BODY" | jq -r .version)
call "$SALES" "$A" PUT "/sales/invoices/$I5" "$(inv "$CUST" 4 | jq -c ". + {expectedVersion:$V5}")"; check "author edit while returned" 200
call "$SALES" "$A" GET "/sales/invoices/$I5"; V5=$(echo "$BODY" | jq -r .version)
submit "$SALES" "$I5" "$V5"; check "resubmit" 200 .item.submissionCount 2
check "same number" 200 .item.documentNumber "$N5"
# return again so it can be discarded
call "$MGR" "$A" POST "/review/items/$R5/open" '{}'
call "$MGR" "$A" GET "/review/items/$R5"; RV5=$(echo "$BODY" | jq -r .item.version)
call "$MGR" "$A" POST "/review/items/$R5/reject" "{\"expectedVersion\":$RV5,\"comment\":\"Customer cancelled\"}"; RV5=$(echo "$BODY" | jq -r .item.version)
call "$SALES" "$A" POST "/review/items/$R5/discard" "{\"expectedVersion\":$RV5}"; check "sales user discard -> 403" 403 .error.reason RBAC_PERMISSION_MISSING
check "permission is sales.delete" 403 .error.params.permission sales.delete
call "$OWNER" "$A" POST "/review/items/$R5/discard" "{\"expectedVersion\":$RV5,\"reason\":\"Customer cancelled the order\"}"; check "business owner cancels" 200 .item.state voided
ok "document voided, reason kept, number kept, no voucher" "$(sql "select (status='voided' and void_reason='Customer cancelled the order' and number='$N5' and voucher_id is null)::int from sales_documents where id='$I5'")"
ok "no movement for the cancelled invoice" "$(sql "select (count(*)=0)::int from stock_movements where source_id='$I5'")"

echo "--- AC6 approve after the date was locked"
call "$SALES" "$A" POST /sales/invoices "$(inv "$CUST" 1)"; I6=$(echo "$BODY" | jq -r .document.id); V6=$(echo "$BODY" | jq -r .document.version)
submit "$SALES" "$I6" "$V6"; R6=$(echo "$BODY" | jq -r .item.id)
call "$MGR" "$A" POST "/review/items/$R6/open" '{}'
call "$MGR" "$A" GET "/review/items/$R6"; RV6=$(echo "$BODY" | jq -r .item.version)
sql "update accounting_settings set locked_through='$TODAY' where company_id='$A'"
call "$MGR" "$A" POST "/review/items/$R6/approve" "{\"expectedVersion\":$RV6,\"confirmed\":true}"; check "approval blocked" 409 .error.reason REVIEW_APPROVAL_BLOCKED
check "wrapping ACCOUNTING_PERIOD_LOCKED" 409 .error.params.reason ACCOUNTING_PERIOD_LOCKED
ok "item submitted, invoice draft, no voucher, no movement" "$(sql "select (i.state='submitted' and d.status='draft' and d.voucher_id is null and (select count(*) from stock_movements where source_id=d.id)=0)::int from review_items i, sales_documents d where i.id='$R6' and d.id='$I6'")"

echo "--- AC7 submit in a locked period consumes no number"
SEQ0=$(seq_next)
call "$SALES" "$A" POST /sales/invoices "$(inv "$CUST" 1)"; I7=$(echo "$BODY" | jq -r .document.id); V7=$(echo "$BODY" | jq -r .document.version)
submit "$SALES" "$I7" "$V7"; check "submit blocked" 409 .error.reason REVIEW_SUBMIT_BLOCKED
check "wrapping the period reason" 409 .error.params.reason ACCOUNTING_PERIOD_LOCKED
ok "next_value unchanged ($SEQ0 -> $(seq_next)), document unnumbered" "$([ "$(seq_next)" = "$SEQ0" ] && [ "$(sql "select number is null from sales_documents where id='$I7'")" = t ] && echo 1 || echo 0)"
restore

echo "--- AC8 bulk approve the two seeded submitted invoices"
CLEAN=$(sql "select r.id||' '||r.version from review_items r join sales_documents d on d.id=r.document_id where r.company_id='$A' and r.document_type='sales_invoice' and r.state='submitted' and r.description='Monthly supply' limit 1")
OVER=$(sql "select r.id||' '||r.version from review_items r where r.company_id='$A' and r.document_type='sales_invoice' and r.state='submitted' and 'SALES_CREDIT_LIMIT_EXCEEDED'=any(r.warning_codes) limit 1")
CI=${CLEAN% *}; CV=${CLEAN#* }; OI=${OVER% *}; OV=${OVER#* }
echo "      clean=$CI over-limit=$OI"
TOT=$(sql "select sum(amount) from review_items where id in ('$CI','$OI')")
call "$MGR" "$A" POST /review/items/bulk-approve "{\"items\":[{\"id\":\"$CI\",\"expectedVersion\":$CV},{\"id\":\"$OI\",\"expectedVersion\":$OV}],\"confirmed\":true,\"expected\":{\"count\":2,\"totalAmount\":\"$TOT\"}}"
echo "      [$CODE] $(echo "$BODY" | head -c 500)"
ok "clean approved, over-limit skipped with REVIEW_BULK_HAS_WARNINGS" "$(echo "$BODY" | jq '(.results|map(.outcome)|sort)==["approved","skipped"] and ([.results[]|select(.outcome=="skipped")][0].reason=="REVIEW_BULK_HAS_WARNINGS")' | sed 's/true/1/;s/false/0/')"
ok "over-limit item still submitted" "$(sql "select (state='submitted')::int from review_items where id='$OI'")"

echo "--- AC9 Company D"
DI=$(sql "select r.id||' '||r.version from review_items r where r.company_id='$D' and r.document_type='sales_invoice' and r.state='submitted' limit 1")
DR=${DI% *}; DRV=${DI#* }
call "$DACC" "$D" POST "/review/items/$DR/approve" "{\"expectedVersion\":$DRV,\"confirmed\":true}"; check "accountant approving own -> 403" 403 .error.reason REVIEW_SELF_APPROVAL_FORBIDDEN
call "$DOWN" "$D" POST "/review/items/$DR/approve" "{\"expectedVersion\":$DRV,\"confirmed\":true}"; check "owner approves" 200 .item.state posted

echo "--- AC10 approve and withdraw together"
call "$SALES" "$A" POST /sales/invoices "$(inv "$CUST" 1)"; I10=$(echo "$BODY" | jq -r .document.id); V10=$(echo "$BODY" | jq -r .document.version)
submit "$SALES" "$I10" "$V10"; R10=$(echo "$BODY" | jq -r .item.id); RV10=$(echo "$BODY" | jq -r .item.version)
call "$MGR" "$A" POST "/review/items/$R10/open" '{}'
call "$MGR" "$A" GET "/review/items/$R10"; RV10=$(echo "$BODY" | jq -r .item.version)
curl -s -o /tmp/t1303/c1 -w '%{http_code}' -X POST "$API/review/items/$R10/approve" -H "authorization: Bearer $MGR" -H "x-company-id: $A" -H 'content-type: application/json' -d "{\"expectedVersion\":$RV10,\"confirmed\":true}" > /tmp/t1303/c1.code &
curl -s -o /tmp/t1303/c2 -w '%{http_code}' -X POST "$API/review/items/$R10/withdraw" -H "authorization: Bearer $SALES" -H "x-company-id: $A" -H 'content-type: application/json' -d "{\"expectedVersion\":$RV10}" > /tmp/t1303/c2.code &
wait
echo "      approve=$(cat /tmp/t1303/c1.code) withdraw=$(cat /tmp/t1303/c2.code)"
ok "exactly one succeeds" "$([ "$(printf '%s\n%s\n' "$(cat /tmp/t1303/c1.code)" "$(cat /tmp/t1303/c2.code)" | grep -c '^200$')" = 1 ] && echo 1 || echo 0)"
ok "at most one live voucher for the invoice" "$(sql "select (count(*)<=1)::int from vouchers where source_id='$I10' and status<>'voided'")"
echo "      outcome: $(sql "select r.state||' / '||d.status from review_items r join sales_documents d on d.id=r.document_id where r.id='$R10'")"

echo "--- AC11 settings"
call "$OWNER" "$A" GET /settings
echo "      $(echo "$BODY" | jq -c '.review.effective' | head -c 600)"
echo; echo "passed $PASS, failed $FAIL"; [ $FAIL = 0 ]
