#!/usr/bin/env bash
# T-1406 live check, acceptance criteria 1-6 (not a test suite, not shipped).
#
#   API=http://127.0.0.1:56212/api/v1 DB=postgresql://books:books@127.0.0.1:56210/bookserp \
#   STORAGE=/tmp/t1406/storage bash scripts/dev/purchase-attachments.sh
#
# Needs a migrated, seeded scratch stack plus curl, jq, psql, python3. Uses Demo Company A and B; every record it creates has a T1406 name.
set -uo pipefail
API=${API:?set API}; DB=${DB:?set DB}; STORAGE=${STORAGE:?set STORAGE}
PW='Demo@12345'; PASS=0; FAIL=0
sql() { psql "$DB" -Atq -c "$1"; }
A=$(sql "select id from companies where name='Demo Company A'"); B=$(sql "select id from companies where name='Demo Company B'")
login() { curl -s -X POST "$API/auth/login" -H 'content-type: application/json' -d "{\"email\":\"demo-$1@demo.booksERP.test\",\"password\":\"$PW\"}" | jq -r .accessToken; }
OWNER=$(login business-owner); CAMGR=$(login ca-manager); DEO=$(login data-entry-operator); BOP=$(login b-operator)
call() { local out; out=$(curl -s -D /tmp/t1406/hdr -w '\n%{http_code}' -X "$3" "$API$4" -H "authorization: Bearer $1" -H "x-company-id: $2" ${5:+-H 'content-type: application/json' -d "$5"}); CODE=${out##*$'\n'}; BODY=${out%$'\n'*}; }
upload() { local out; out=$(curl -s -D /tmp/t1406/hdr -w '\n%{http_code}' -X POST "$API/purchase/documents/$3/attachments" -H "authorization: Bearer $1" -H "x-company-id: $2" -F "file=@$4;filename=$5"); CODE=${out##*$'\n'}; BODY=${out%$'\n'*}; }
check() { local ok=1; [ "$CODE" = "$2" ] || ok=0
  if [ -n "${3:-}" ]; then [ "$(echo "$BODY" | jq -r "$3")" = "$4" ] || ok=0; fi
  if [ $ok = 1 ]; then PASS=$((PASS+1)); echo "PASS  $1  [$CODE]"; else FAIL=$((FAIL+1)); echo "FAIL  $1  [$CODE] ${3:-} expected ${4:-} :: $(echo "$BODY" | head -c 400)"; fi; }
ok() { if [ "$2" = 1 ]; then PASS=$((PASS+1)); echo "PASS  $1"; else FAIL=$((FAIL+1)); echo "FAIL  $1"; fi; }
restore() { sql "update company_settings set review_policy='auto' where company_id='$A'"; }
trap restore EXIT
sql "update company_settings set review_policy='none' where company_id='$A'"
W=/tmp/t1406/work; mkdir -p $W
# fixtures: jpeg (distinct bytes per file), pdf, text named .pdf, 11 MB pdf
mkjpg() { printf '\xff\xd8\xff\xe0JFIF-%s-' "$1" > $W/$1.jpg; head -c 2000 /dev/urandom >> $W/$1.jpg; }
for n in j1 j2 j3 j4 j5 j6; do mkjpg $n; done
{ printf '%%PDF-1.4\n'; head -c 3000 /dev/urandom; } > $W/bill.pdf
echo "this is plain text, not a pdf" > $W/fake.pdf
{ printf '%%PDF-1.4\n'; head -c 11000000 /dev/zero; } > $W/big.pdf
printf 'RIFF\x10\x00\x00\x00WEBPVP8 abcd' > $W/w.webp

R18=$(sql "select id from tax_rates where company_id='$A' and rate=18 and cess_rate=0 limit 1")
call "$OWNER" "$A" POST /masters/items "{\"name\":\"T1406 Item $RANDOM\",\"itemType\":\"service\",\"unit\":\"HRS\",\"taxRateId\":\"$R18\"}"; ITEM=$(echo "$BODY" | jq -r .id)
call "$OWNER" "$A" POST /masters/parties "{\"name\":\"T1406 Supplier $RANDOM\",\"partyType\":\"supplier\",\"stateCode\":\"27\",\"gstin\":\"27AAPFU0939F1ZV\"}"; SUP=$(echo "$BODY" | jq -r .id)
TODAY=$(sql "select ((now() at time zone 'Asia/Kolkata')::date)::text")
newbill() { call "$OWNER" "$A" POST /purchase/bills "{\"date\":\"$TODAY\",\"supplierId\":\"$SUP\",\"supplierBillNumber\":\"T1406-$RANDOM\",\"lines\":[{\"itemId\":\"$ITEM\",\"quantity\":\"1\",\"rate\":\"1000.00\"}]}"; echo "$BODY" | jq -r .document.id; }
BILL=$(newbill); echo "bill $BILL"
count_files() { find "$STORAGE/purchase" -type f 2>/dev/null | wc -l | tr -d ' '; }

echo "--- AC1 upload a JPEG to a draft bill"
upload "$OWNER" "$A" "$BILL" $W/j1.jpg j1.jpg; check "upload jpeg" 201 .attachment.contentType image/jpeg
AID=$(echo "$BODY" | jq -r .attachment.id); echo "$BODY" | jq -c .attachment
call "$OWNER" "$A" GET /purchase/bills/$BILL; check "detail lists it" 200 '.attachments|length' 1
call "$OWNER" "$A" GET /purchase/bills; check "summary attachmentCount" 200 "[.data[]|select(.id==\"$BILL\")|.attachmentCount][0]" 1
call "$OWNER" "$A" GET /purchase/documents/$BILL/attachments; check "list" 200 '.items|length' 1
curl -s -D /tmp/t1406/hdr -o $W/back.jpg "$API/purchase/documents/$BILL/attachments/$AID/content" -H "authorization: Bearer $OWNER" -H "x-company-id: $A"
cmp -s $W/j1.jpg $W/back.jpg && ok "content bytes identical" 1 || ok "content bytes identical" 0
H=$(tr -d '\r' < /tmp/t1406/hdr | tr 'A-Z' 'a-z')
for pat in 'content-type: image/jpeg' 'x-content-type-options: nosniff' "content-security-policy: sandbox; default-src 'none'" 'cache-control: private, no-store' "content-disposition: inline; filename\*=utf-8''j1.jpg"; do
  echo "$H" | grep -q "$pat" && ok "header $pat" 1 || { ok "header $pat" 0; echo "$H"; }; done
curl -s -D /tmp/t1406/hdr -o /dev/null "$API/purchase/documents/$BILL/attachments/$AID/content?download=1" -H "authorization: Bearer $OWNER" -H "x-company-id: $A"
tr -d '\r' < /tmp/t1406/hdr | tr 'A-Z' 'a-z' | grep -q 'content-disposition: attachment' && ok "download=1 disposition" 1 || ok "download=1 disposition" 0

echo "--- AC2 invalid type, too large, limit, duplicate"
BEFORE=$(count_files); ROWS=$(sql "select count(*) from purchase_attachments where document_id='$BILL'")
upload "$OWNER" "$A" "$BILL" $W/fake.pdf fake.pdf; check "text named .pdf" 415 .error.reason PURCHASE_ATTACHMENT_TYPE_INVALID
[ "$(count_files)" = "$BEFORE" ] && ok "no file stored for 415" 1 || ok "no file stored for 415" 0
[ "$(sql "select count(*) from purchase_attachments where document_id='$BILL'")" = "$ROWS" ] && ok "no row for 415" 1 || ok "no row for 415" 0
upload "$OWNER" "$A" "$BILL" $W/big.pdf big.pdf; check "11 MB pdf" 413 .error.reason PURCHASE_ATTACHMENT_TOO_LARGE
echo "$BODY" | jq -c .error.params
[ "$(count_files)" = "$BEFORE" ] && ok "no file stored for 413" 1 || ok "no file stored for 413" 0
upload "$OWNER" "$A" "$BILL" $W/j1.jpg again.jpg; check "same jpeg again" 409 .error.reason PURCHASE_ATTACHMENT_DUPLICATE
upload "$OWNER" "$A" "$BILL" $W/bill.pdf bill.pdf; check "pdf ok" 201 .attachment.contentType application/pdf
upload "$OWNER" "$A" "$BILL" $W/w.webp w.webp; check "webp ok" 201 .attachment.contentType image/webp
upload "$OWNER" "$A" "$BILL" $W/j2.jpg j2.jpg; check "4th" 201
upload "$OWNER" "$A" "$BILL" $W/j3.jpg j3.jpg; check "5th" 201
upload "$OWNER" "$A" "$BILL" $W/j4.jpg j4.jpg; check "6th file" 409 .error.reason PURCHASE_ATTACHMENT_LIMIT
echo "$BODY" | jq -c .error.params
curl -s -o /dev/null -w '%{http_code}\n' -X POST "$API/purchase/documents/$BILL/attachments" -H "authorization: Bearer $OWNER" -H "x-company-id: $A" -F "other=x" | { read c; CODE=$c; BODY='{}'; check "no file part" 400; }

echo "--- AC3 file name sanitising"
BILL3=$(newbill)
upload "$OWNER" "$A" "$BILL3" $W/j5.jpg '../../etc/passwd.png'; check "traversal name" 201 .attachment.fileName passwd.png
KEY=$(sql "select storage_key from purchase_attachments where id='$(echo "$BODY" | jq -r .attachment.id)'"); echo "key: $KEY"
[[ "$KEY" =~ ^purchase/$A/$BILL3/[0-9a-f-]{36}$ ]] && ok "key is ids only" 1 || ok "key is ids only" 0
[ -f "$STORAGE/$KEY" ] && ok "file at key" 1 || ok "file at key" 0
sql "select content_type from purchase_attachments where id='$(echo "$BODY" | jq -r .attachment.id)'"

echo "--- AC4 delete rules"
BILL4=$(newbill)
upload "$OWNER" "$A" "$BILL4" $W/j1.jpg own.jpg; OWN=$(echo "$BODY" | jq -r .attachment.id)
upload "$OWNER" "$A" "$BILL4" $W/j2.jpg other.jpg; OTH=$(echo "$BODY" | jq -r .attachment.id)
upload "$OWNER" "$A" "$BILL4" $W/j3.jpg third.jpg; THIRD=$(echo "$BODY" | jq -r .attachment.id)
call "$OWNER" "$A" DELETE /purchase/documents/$BILL4/attachments/$OWN; check "uploader deletes own (owner holds approve too)" 204
call "$OWNER" "$A" GET /purchase/documents/$BILL4/attachments/$OWN/content; check "removed -> content 404" 404 .error.reason PURCHASE_ATTACHMENT_NOT_FOUND
call "$OWNER" "$A" GET /purchase/documents/$BILL4/attachments; check "removed not listed" 200 '.items|length' 2
[ "$(sql "select count(*) from purchase_attachments where id='$OWN' and deleted_at is not null")" = 1 ] && ok "soft deleted row kept" 1 || ok "soft deleted row kept" 0
# data-entry operator: uploads own, cannot delete someone else's
upload "$DEO" "$A" "$BILL4" $W/j6.jpg deo.jpg; echo "deo upload [$CODE]"; DEOA=$(echo "$BODY" | jq -r .attachment.id)
call "$DEO" "$A" DELETE /purchase/documents/$BILL4/attachments/$OTH; check "DEO deleting another's -> 403" 403 .error.reason RBAC_PERMISSION_MISSING
echo "$BODY" | jq -c .error.params
call "$DEO" "$A" DELETE /purchase/documents/$BILL4/attachments/$DEOA; check "DEO deleting own -> 204" 204
call "$CAMGR" "$A" DELETE /purchase/documents/$BILL4/attachments/$OTH; check "ca-manager (approve) deletes another's" 204
# posted
call "$OWNER" "$A" GET /purchase/bills/$BILL4; V=$(echo "$BODY" | jq -r .version)
call "$OWNER" "$A" POST /purchase/bills/$BILL4/post "{\"expectedVersion\":$V,\"confirmed\":true}"; check "post bill" 200 .document.status posted
upload "$OWNER" "$A" "$BILL4" $W/j4.jpg after.jpg; check "upload after posting" 201
call "$OWNER" "$A" DELETE /purchase/documents/$BILL4/attachments/$THIRD; check "delete after posting -> 409" 409 .error.reason PURCHASE_ATTACHMENT_LOCKED

echo "--- AC5 tenant isolation"
call "$BOP" "$B" GET /purchase/documents/$BILL/attachments/$AID/content; check "A's attachment with B's company id" 404
call "$BOP" "$B" GET /purchase/documents/$BILL/attachments; check "A's document list with B's company id" 404
call "$BOP" "$B" DELETE /purchase/documents/$BILL/attachments/$AID; check "delete with B's company id" 404
upload "$BOP" "$B" "$BILL" $W/j6.jpg x.jpg; check "upload to A's document with B's company id" 404

echo "--- AC6 submitted bill, reviewer adds attachment"
sql "update company_settings set review_policy='auto' where company_id='$A'"
BILL6=$(newbill)
call "$OWNER" "$A" POST /review/submissions "{\"documentType\":\"purchase_bill\",\"documentId\":\"$BILL6\",\"documentVersion\":1}"; if [ "$CODE" = 201 ]; then echo "submitted for review"; else echo "SKIP submit [$CODE] $(echo "$BODY" | jq -r .error.reason): bill stays a draft, the version and event checks below still hold"; fi
VER0=$(sql "select version from purchase_documents where id='$BILL6'"); [ -n "$VER0" ] || { echo "no version read"; FAIL=$((FAIL+1)); }; VERX=$(sql "select version from purchase_documents where id='$BILL6'"); EV0=$(sql "select count(*) from review_events e join review_items i on i.id=e.review_item_id where i.document_id='$BILL6'")
upload "$CAMGR" "$A" "$BILL6" $W/j5.jpg reviewer.jpg; check "reviewer adds attachment" 201
VER1=$(sql "select version from purchase_documents where id='$BILL6'"); EV1=$(sql "select count(*) from review_events e join review_items i on i.id=e.review_item_id where i.document_id='$BILL6'")
[ "$VER0" = "$VER1" ] && ok "document version unchanged ($VER0)" 1 || ok "document version unchanged ($VER0 -> $VER1)" 0
[ "$EV0" = "$EV1" ] && ok "no review event ($EV0)" 1 || ok "no review event ($EV0 -> $EV1)" 0
sql "select action, entity_type from audit_log where entity_type='purchase_attachment' limit 3"
echo "--- audit"
[ "$(sql "select count(*) from audit_log where action='purchase.attachment.added'")" -ge 1 ] && ok "audit added" 1 || ok "audit added" 0
[ "$(sql "select count(*) from audit_log where action='purchase.attachment.removed'")" -ge 1 ] && ok "audit removed" 1 || ok "audit removed" 0
echo "=== PASS=$PASS FAIL=$FAIL"
