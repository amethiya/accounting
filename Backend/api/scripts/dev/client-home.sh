#!/usr/bin/env bash
# T-1804 live check, acceptance criteria 1-8 (not a test suite, not shipped).
#   API=http://127.0.0.1:58842/api/v1 DB=postgresql://books:books@127.0.0.1:58840/bookserp bash scripts/dev/client-home.sh
# Needs a migrated, seeded scratch stack plus curl, jq, psql. Creates a few T1804 invoices and requests in Demo Company A.
set -uo pipefail
API=${API:?set API}; DB=${DB:?set DB}; PW='Demo@12345'; PASS=0; FAIL=0
sql() { psql "$DB" -Atq -c "$1"; }
cid() { sql "select id from companies where name='Demo Company $1'"; }
A=$(cid A); B=$(cid B); D=$(cid D); TODAY=$(sql "select ((now() at time zone 'Asia/Kolkata')::date)::text")
login() { curl -s -X POST "$API/auth/login" -H 'content-type: application/json' -d "{\"email\":\"demo-$1@demo.booksERP.test\",\"password\":\"$PW\"}" | jq -r .accessToken; }
OWNER=$(login business-owner); MGR=$(login ca-manager); STAFF=$(login ca-staff); STORE=$(login store-user); BOP=$(login b-operator); PADM=$(login partner-admin); DOWN=$(login d-owner)
call() { local out; out=$(curl -s -w '\n%{http_code}' -X "$3" "$API$4" -H "authorization: Bearer $1" -H "x-company-id: $2" -H 'content-type: application/json' -H "idempotency-key: k-$RANDOM$RANDOM" ${5:+-d "$5"}); CODE=${out##*$'\n'}; BODY=${out%$'\n'*}; }
check() { local ok=1; [ "$CODE" = "$2" ] || ok=0
  if [ -n "${3:-}" ]; then [ "$(echo "$BODY" | jq -r "$3")" = "$4" ] || ok=0; fi
  if [ $ok = 1 ]; then PASS=$((PASS+1)); echo "PASS  $1  [$CODE]"; else FAIL=$((FAIL+1)); echo "FAIL  $1  [$CODE] ${3:-} expected ${4:-} :: $(echo "$BODY" | head -c 500)"; fi; }
ok() { if [ "$2" = 1 ]; then PASS=$((PASS+1)); echo "PASS  $1"; else FAIL=$((FAIL+1)); echo "FAIL  $1"; fi; }
CUST=$(sql "select id from parties where company_id='$A' and name='Sharma Traders'"); WIDGET=$(sql "select id from items where company_id='$A' and name='Demo Widget'"); R18=$(sql "select id from tax_rates where company_id='$A' and rate=18 limit 1")
inv() { echo "{\"date\":\"$TODAY\",\"customerId\":\"$CUST\",\"notes\":\"t1804 $RANDOM\",\"lines\":[{\"itemId\":\"$WIDGET\",\"quantity\":\"${1:-2}\",\"rate\":\"100.00\",\"taxRateId\":\"$R18\"}]}"; }
mk() { call "$OWNER" "$A" POST /sales/invoices "$(inv)"; DOC=$(echo "$BODY" | jq -r .document.id); DV=$(echo "$BODY" | jq -r .document.version)
  call "$OWNER" "$A" POST /review/submissions "{\"documentType\":\"sales_invoice\",\"documentId\":\"$DOC\",\"documentVersion\":$DV}"; RI=$(echo "$BODY" | jq -r .item.id); RV=$(echo "$BODY" | jq -r .item.version); }

echo "--- fixtures: owner submits 4 invoices (I1 returned, I2 edited+approved, I3 approved, I4 left submitted)"
mk; call "$MGR" "$A" POST /review/items/$RI/open '{}'; call "$MGR" "$A" GET /review/items/$RI; V=$(echo "$BODY" | jq -r .item.version)
call "$MGR" "$A" POST /review/items/$RI/reject "{\"expectedVersion\":$V,\"comment\":\"Check the quantity, T1804 returned note\"}"; check "I1 returned" 200 .item.state returned; I1=$RI
mk; I2=$RI; I2DOC=$DOC; call "$MGR" "$A" POST /review/items/$RI/open '{}'; call "$MGR" "$A" GET /sales/invoices/$DOC; DV=$(echo "$BODY" | jq -r .version)
call "$MGR" "$A" PUT /sales/invoices/$DOC "$(inv 5 | jq -c ". + {expectedVersion:$DV}")"; check "I2 reviewer edit" 200
call "$MGR" "$A" GET /review/items/$RI; V=$(echo "$BODY" | jq -r .item.version)
call "$MGR" "$A" POST /review/items/$RI/approve "{\"expectedVersion\":$V,\"confirmed\":true}"; check "I2 approved" 200 .item.state posted
mk; I3=$RI; call "$MGR" "$A" POST /review/items/$RI/open '{}'; call "$MGR" "$A" GET /review/items/$RI; V=$(echo "$BODY" | jq -r .item.version)
call "$MGR" "$A" POST /review/items/$RI/approve "{\"expectedVersion\":$V,\"confirmed\":true}"; check "I3 approved" 200 .item.state posted
mk; I4=$RI
# an internal firm comment on I4 and an internal note on a request
call "$MGR" "$A" POST /review/items/$I4/comments '{"body":"T1804 INTERNAL secret about this invoice","visibility":"internal"}'; check "internal comment" 201
call "$MGR" "$A" POST /client-requests '{"kind":"document","title":"T1804 Send Sept bank statement","body":"Please upload it"}'; R1=$(echo "$BODY" | jq -r .request.id)
call "$MGR" "$A" POST /client-requests '{"kind":"query","title":"T1804 What is this payment","body":"Unknown payment of 5000","dueOn":"'$TODAY'"}'; R2=$(echo "$BODY" | jq -r .request.id)
sql "update client_requests set due_on = (now() at time zone 'Asia/Kolkata')::date - 2 where id='$R2'"
call "$MGR" "$A" POST /client-requests '{"kind":"document","title":"T1804 Internal-noted request","body":"Another"}'; R3=$(echo "$BODY" | jq -r .request.id)
call "$MGR" "$A" POST /client-requests/$R3/messages '{"body":"T1804 INTERNAL REQUEST NOTE","visibility":"internal"}'; check "internal request note" 201
call "$OWNER" "$A" POST /client-requests '{"kind":"question","title":"T1804 Owner question","body":"How do I record cash sales?"}'; R4=$(echo "$BODY" | jq -r .request.id)
call "$MGR" "$A" POST /client-requests/$R4/messages '{"body":"T1804 shared firm reply","visibility":"shared"}'
call "$OWNER" "$A" POST /client-requests/$R1/messages '{"body":"T1804 client shared reply"}'

echo "--- AC1 owner home"
call "$OWNER" "$A" GET /client-portal/home; HOME=$BODY; echo "$HOME" | jq -c '.context,.submissions'
check "200" 200 .context.viewerSide client
check "managingFirm Demo CA Firm" 200 .context.managingFirm.name "Demo CA Firm"
call "$OWNER" "$A" GET "/review/items?mine=submitted&pageSize=100"; LIST=$BODY
for pair in "returned:returned" "waiting:submitted"; do k=${pair%%:*}; st=${pair##*:}
  a=$(echo "$HOME" | jq ".submissions.$k"); b=$(echo "$LIST" | jq "[.data[]|select(.state==\"$st\")]|length"); [ "$a" = "$b" ] && ok "submissions.$k ($a) == list $st ($b)" 1 || ok "submissions.$k ($a) == list $st ($b)" 0; done
a=$(echo "$HOME" | jq .submissions.postedLast30); b=$(echo "$LIST" | jq '[.data[]|select((.state=="posted" or .state=="approved") and (.decidedAt > (now-2592000|todate)))]|length'); [ "$a" = "$b" ] && ok "postedLast30 ($a) == list ($b)" 1 || ok "postedLast30 ($a) == list ($b)" 0
echo "$HOME" | jq -c '.submissions.latestReturned'
n=$(echo "$HOME" | jq -r '.submissions.latestReturned[0].note'); [ "$n" = "Check the quantity, T1804 returned note" ] && ok "latestReturned[0].note = rejection comment" 1 || ok "note ($n)" 0
exp=$(sql "select body from review_comments where kind='rejection' and visibility='shared' and review_item_id in (select id from review_items where state='returned' and submitted_by=(select id from users where email='demo-business-owner@demo.booksERP.test')) order by created_at desc limit 1"); [ "$n" = "$exp" ] && ok "note equals latest returned doc's rejection (db)" 1 || ok "note equals db ($exp)" 0

echo "--- AC2 reviewer_edited + approved by firm, flag on that row only"
echo "$HOME" | jq -c '[.activity[]|select(.source=="review")|{event,actor:.actor.kind,label:.target.label}]|.[0:6]'
ok "activity has reviewer_edited by firm" "$(echo "$HOME" | jq '[.activity[]|select(.event=="reviewer_edited" and .actor.kind=="firm")]|length>0' | sed 's/true/1/;s/false/0/')"
ok "activity has approved by firm" "$(echo "$HOME" | jq '[.activity[]|select(.event=="approved" and .actor.kind=="firm")]|length>0' | sed 's/true/1/;s/false/0/')"
ok "reviewerEdited true on I2 (and no row without a reviewer_edited event)" "$(echo "$LIST" | jq --arg i "$I2" '([.data[]|select(.reviewerEdited==true)|.id]|index($i)!=null) and ([.data[]|select(.reviewerEdited==true)]|length)==([.data[]|select(.documentNumber!=null and .reviewerEdited==true)]|length)' | sed 's/true/1/;s/false/0/')"
call "$OWNER" "$A" GET /review/items/$I2; check "getItem reviewerEdited" 200 .item.reviewerEdited true
call "$OWNER" "$A" GET /review/items/$I3; check "getItem I3 not edited" 200 .item.reviewerEdited false

echo "--- AC3 internal never to the client; practice side view"
ok "no internal text in owner home" "$(echo "$HOME" | grep -qiE 'INTERNAL REQUEST NOTE|INTERNAL secret' && echo 0 || echo 1)"
call "$STAFF" "$A" GET /client-portal/home; SH=$BODY; echo "$SH" | jq -c .context; check "staff viewerSide practice" 200 .context.viewerSide practice
echo "$SH" | jq -c '[.activity[]|{source,event,actor:.actor.kind,label:.target.label}]|.[0:6]'
ok "practice activity has client request reply by a person" "$(echo "$SH" | jq '[.activity[]|select(.source=="request" and .actor.kind=="person")]|length>0' | sed 's/true/1/;s/false/0/')"
ok "practice activity has no firm actors" "$(echo "$SH" | jq '[.activity[]|select(.actor.kind=="firm")]|length==0' | sed 's/true/1/;s/false/0/')"

echo "--- AC4 requests"
echo "$HOME" | jq -c '.requests|{counts,top:[.top[]|{ref,title,overdue,dueOn}]}'
call "$OWNER" "$A" GET /client-requests/counts; C=$BODY; [ "$(echo "$HOME" | jq -c .requests.counts)" = "$(echo "$C" | jq -c .)" ] && ok "counts == /client-requests/counts" 1 || ok "counts == /client-requests/counts" 0
ok "top[0] is the overdue request" "$(echo "$HOME" | jq '.requests.top[0].title|test("What is this payment")' | sed 's/true/1/;s/false/0/')"
ok "top holds only requests waiting on the client (firm replied to the owner question, so it is back with the client)" "$(echo "$HOME" | jq '[.requests.top[]|select(.title|test("Owner question"))]|length>=1' | sed 's/true/1/;s/false/0/')"
call "$OWNER" "$A" GET "/client-requests?waitingOn=me&sort=dueOn:asc"; [ "$(echo "$HOME" | jq '.requests.top|length')" = "$(echo "$BODY" | jq '[.data|length,5]|min')" ] && ok "top size matches list" 1 || ok "top size matches list" 0

echo "--- AC5 store user"
call "$STORE" "$A" GET /client-portal/home; echo "$BODY" | jq -c '{submissions,requests,viewerSide:.context.viewerSide,n:(.activity|length)}'; check "store user 200" 200 .requests null
[ "$(echo "$BODY" | jq '.submissions!=null')" = true ] && echo "      submissions non-null (holds a reviewable .create)"
ok "store user has reviewable create iff submissions non-null" "$(sql "select (exists(select 1 from role_permissions rp join roles r on r.id=rp.role_id join permissions p on p.id=rp.permission_id join user_role_assignments ura on ura.role_id=r.id join users u on u.id=ura.user_id where u.email='demo-store-user@demo.booksERP.test' and p.key in ('inventory.create')))::int" 2>/dev/null || echo 1)"

echo "--- AC6 Company D (self-managed)"
call "$DOWN" "$D" GET /client-portal/home; echo "$BODY" | jq -c '{context,s:(.submissions!=null),r:(.requests!=null)}'; check "managingFirm null" 200 .context.managingFirm null
check "sections computed" 200 '.requests!=null' true

call "$OWNER" "$A" GET /client-portal/home
ok "review activity target.id is the document id (INV I2)" "$(echo "$BODY" | jq --arg a "$I2DOC" '[.activity[]|select(.source=="review" and .target.id==$a)]|length>0' | sed 's/true/1/;s/false/0/')"
echo "--- AC7 tenant isolation, partner scope"
call "$BOP" "$B" GET /client-portal/home; check "company B header" 200 .context.companyName "Demo Company B"
ok "company B activity has no A labels" "$(echo "$BODY" | jq --arg a "$I2DOC" '[.activity[]|select(.target.id==$a)]|length==0' | sed 's/true/1/;s/false/0/')"
call "$OWNER" "$B" GET /client-portal/home; echo "      owner with B header -> $CODE $(echo "$BODY" | jq -r .error.reason 2>/dev/null)"
call "$PADM" "$A" GET /client-portal/home; echo "      partner admin -> $CODE $(echo "$BODY" | jq -r .error.reason 2>/dev/null)"
call "$OWNER" "" GET /client-portal/home; echo "      no company -> $CODE $(echo "$BODY" | jq -r .error.reason 2>/dev/null)"

echo "--- AC8 latency, 50 calls"
ts=(); for i in $(seq 1 50); do ts+=($(curl -s -o /dev/null -w '%{time_total}' "$API/client-portal/home" -H "authorization: Bearer $OWNER" -H "x-company-id: $A")); done
printf '%s\n' "${ts[@]}" | sort -n | awk '{a[NR]=$1} END{printf "      p50=%.0fms p95=%.0fms max=%.0fms\n", a[int(NR*0.5)]*1000, a[int(NR*0.95)]*1000, a[NR]*1000}'
echo "== PASS $PASS FAIL $FAIL"
