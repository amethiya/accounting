#!/usr/bin/env bash
# T-1802 live check, acceptance criteria 1-7 (not a test suite, not shipped).
#
#   API=http://127.0.0.1:58422/api/v1 DB=postgresql://books:books@127.0.0.1:58420/bookserp \
#   STORAGE=/tmp/t1802/storage bash scripts/dev/client-request-files.sh
#
# Needs a migrated, seeded scratch stack plus curl, jq, psql, python3. Uses Demo Company A and B; every request it creates has a T1802 title.
set -uo pipefail
API=${API:?set API}; DB=${DB:?set DB}; STORAGE=${STORAGE:?set STORAGE}
PW='Demo@12345'; PASS=0; FAIL=0; T=/tmp/t1802; W=$T/work; mkdir -p $W
sql() { psql "$DB" -Atq -c "$1"; }
A=$(sql "select id from companies where name='Demo Company A'"); B=$(sql "select id from companies where name='Demo Company B'")
login() { curl -s -X POST "$API/auth/login" -H 'content-type: application/json' -d "{\"email\":\"demo-$1@demo.booksERP.test\",\"password\":\"$PW\"}" | jq -r .accessToken; }
OWNER=$(login business-owner); CAMGR=$(login ca-manager); BOP=$(login b-operator)
call() { local out; out=$(curl -s -D $T/hdr -w '\n%{http_code}' -X "$3" "$API$4" -H "authorization: Bearer $1" -H "x-company-id: $2" ${5:+-H 'content-type: application/json' -d "$5"}); CODE=${out##*$'\n'}; BODY=${out%$'\n'*}; }
# upload TOKEN COMPANY REQUEST [curl -F args...]
upload() { local tok=$1 co=$2 rid=$3; shift 3; local out; out=$(curl -s -D $T/hdr -w '\n%{http_code}' -X POST "$API/client-requests/$rid/files" -H "authorization: Bearer $tok" -H "x-company-id: $co" "$@"); CODE=${out##*$'\n'}; BODY=${out%$'\n'*}; }
check() { local ok=1; [ "$CODE" = "$2" ] || ok=0
  if [ -n "${3:-}" ]; then [ "$(echo "$BODY" | jq -r "$3")" = "$4" ] || ok=0; fi
  if [ $ok = 1 ]; then PASS=$((PASS+1)); echo "PASS  $1  [$CODE]"; else FAIL=$((FAIL+1)); echo "FAIL  $1  [$CODE] ${3:-} expected ${4:-} :: $(echo "$BODY" | head -c 400)"; fi; }
ok() { if [ "$2" = 1 ]; then PASS=$((PASS+1)); echo "PASS  $1"; else FAIL=$((FAIL+1)); echo "FAIL  $1"; fi; }
newreq() { call "$CAMGR" "$A" POST /client-requests "{\"kind\":\"document\",\"title\":\"T1802 $1 $RANDOM\",\"body\":\"Please upload the September HDFC statement\"}"; echo "$BODY" | jq -r .request.id; }
count_files() { find "$STORAGE/client-requests/$A/$1" -type f 2>/dev/null | wc -l | tr -d ' '; }
parts() { find "$STORAGE/client-requests" -name '*.part' 2>/dev/null | wc -l | tr -d ' '; }

{ printf '%%PDF-1.4\n'; head -c 3000 /dev/urandom; } > $W/stmt.pdf
{ printf 'PK\x03\x04'; printf '[Content_Types].xml xl/workbook.xml'; head -c 3000 /dev/urandom; } > $W/book.xlsx
printf 'date,amount\n2026-09-01,100.00\n' > $W/sep.csv
printf 'MZ\x90\x00 this is an exe' > $W/fake.pdf
{ printf '%%PDF-1.4\n'; head -c 11000000 /dev/zero; } > $W/big.pdf
for n in 1 2 3 4 5 6; do { printf '\xff\xd8\xff\xe0JFIF-%s-' $n; head -c 500 /dev/urandom; } > $W/j$n.jpg; done

echo "--- AC1 owner replies with body + PDF + XLSX"
R1=$(newreq ac1); echo "request $R1"
upload "$OWNER" "$A" $R1 -F 'body=Statement attached' -F "file=@$W/stmt.pdf;type=application/pdf" -F "file=@$W/book.xlsx;filename=book.xlsx;type=application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
check "upload 2 files" 201 '[.messages[]|select((.files|length)>0)]|length' 1
echo "$BODY" | jq -c '{waitingOn:.request.waitingOn, fileCount:.request.fileCount, files:[.messages[].files[]|{fileName,contentType,removed,uploadedBy}]}'
check "waitingOn practice" 201 .request.waitingOn practice
check "fileCount 2" 201 .request.fileCount 2
check "message has 2 files and body" 201 '[.messages[]|select((.files|length)==2)|.body][0]' 'Statement attached'
ok "2 files on disk" $([ "$(count_files $R1)" = 2 ] && echo 1 || echo 0)
ok "no .part left" $([ "$(parts)" = 0 ] && echo 1 || echo 0)
ok "has_files set in DB" $([ "$(sql "select has_files from client_request_messages where request_id='$R1' and has_files")" = t ] && echo 1 || echo 0)

echo "--- AC2 CA staff downloads"
call "$CAMGR" "$A" GET /client-requests/$R1/files; check "list files" 200 'length' 2
for pair in "stmt.pdf:application/pdf" "book.xlsx:application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"; do
  fn=${pair%%:*}; FID=$(echo "$BODY" | jq -r ".[]|select(.fileName==\"$fn\")|.id")
  curl -s -D $T/hdr -o $W/back.$fn "$API/client-requests/$R1/files/$FID/content?inline=1" -H "authorization: Bearer $CAMGR" -H "x-company-id: $A"
  [ "$(sha256sum < $W/$fn | cut -d' ' -f1)" = "$(sha256sum < $W/back.$fn | cut -d' ' -f1)" ] && ok "sha256 identical $fn" 1 || ok "sha256 identical $fn" 0
  H=$(tr -d '\r' < $T/hdr | tr 'A-Z' 'a-z'); echo "$fn -> $(echo "$H" | grep -i 'content-disposition')"
  for pat in 'x-content-type-options: nosniff' 'cache-control: private, no-store'; do echo "$H" | grep -qF "$pat" && ok "$fn header $pat" 1 || ok "$fn header $pat" 0; done
  case $fn in
    stmt.pdf) echo "$H" | grep -q "content-disposition: inline" && ok "pdf inline honoured" 1 || ok "pdf inline honoured" 0;;
    *) echo "$H" | grep -q "content-disposition: attachment" && ok "xlsx inline=1 still attachment" 1 || ok "xlsx inline=1 still attachment" 0;;
  esac
done
curl -s -D $T/hdr -o /dev/null "$API/client-requests/$R1/files/$FID/content" -H "authorization: Bearer $CAMGR" -H "x-company-id: $A"
tr -d '\r' < $T/hdr | grep -i 'content-disposition' | grep -qi attachment && ok "default is attachment" 1 || ok "default is attachment" 0
fl=$(echo "$BODY" | jq -r '.[0].id'); call "$CAMGR" "$A" GET /client-requests/$R1; check "detail shows files for firm" 200 '[.messages[].files[]]|length' 2

echo "--- AC3 limits and sniffing"
R3=$(newreq ac3)
upload "$OWNER" "$A" $R3 -F "file=@$W/fake.pdf;type=application/pdf"; check "exe renamed .pdf" 415 .error.code VALIDATION_FAILED; echo "$BODY" | jq -c .error
upload "$OWNER" "$A" $R3 -F "file=@$W/stmt.pdf;type=image/png"; check "declared type disagrees" 415
upload "$OWNER" "$A" $R3 -F "file=@$W/stmt.pdf;filename=stmt.csv;type=text/csv"; check "extension disagrees" 415
upload "$OWNER" "$A" $R3 -F "file=@$W/big.pdf;type=application/pdf"; check "11 MB" 413; echo "$BODY" | jq -c .error
: > $W/empty.csv; upload "$OWNER" "$A" $R3 -F "file=@$W/empty.csv;type=text/csv"; check "empty file" 422
ok "nothing left after rejects" $([ "$(count_files $R3)" = 0 ] && [ "$(parts)" = 0 ] && echo 1 || echo 0)
upload "$OWNER" "$A" $R3 -F "file=@$W/stmt.pdf;type=application/pdf"; check "pdf ok" 201
upload "$OWNER" "$A" $R3 -F "file=@$W/stmt.pdf;type=application/pdf"; check "same pdf again" 409; echo "$BODY" | jq -c .error
upload "$OWNER" "$A" $R3 -F "file=@$W/sep.csv;type=text/csv" -F "file=@$W/sep.csv;filename=copy.csv;type=text/csv"; check "same content twice in one message" 409
ok "dup rejects left only 1 file" $([ "$(count_files $R3)" = 1 ] && echo 1 || echo 0)
upload "$OWNER" "$A" $R3 -F "file=@$W/j1.jpg" -F "file=@$W/j2.jpg" -F "file=@$W/j3.jpg" -F "file=@$W/j4.jpg" -F "file=@$W/j5.jpg" -F "file=@$W/j6.jpg"; check "six files in one request" 400 .error.message "$(echo "$BODY" | jq -r .error.message)"
ok "six files rejected, none stored" $([ "$(count_files $R3)" = 1 ] && [ "$(parts)" = 0 ] && echo 1 || echo 0)
upload "$OWNER" "$A" $R3 -F "file=@$W/j1.jpg" -F 'body=late text'; check "field after file" 400
upload "$OWNER" "$A" $R3 -H 'content-type: application/json' -d '{}'; check "not multipart" 400
upload "$OWNER" "$A" $R3 -F 'body=just text'; check "no file part" 400
# 26th live file: fill to 25 across messages of 5
n=1; for m in 1 2 3 4; do args=(); for k in 1 2 3 4 5; do f=$W/m$m$k.jpg; { printf '\xff\xd8\xff\xe0JFIF-m%s%s-' $m $k; head -c 300 /dev/urandom; } > $f; args+=(-F "file=@$f"); done; upload "$OWNER" "$A" $R3 "${args[@]}"; done
for j in j1 j2 j3; do upload "$OWNER" "$A" $R3 -F "file=@$W/$j.jpg"; done
echo "live files now: $(sql "select count(*) from client_request_files where request_id='$R3' and deleted_at is null")"
upload "$OWNER" "$A" $R3 -F "file=@$W/j6.jpg"; check "25th live file ok" 201
upload "$OWNER" "$A" $R3 -F "file=@$W/j5.jpg"; check "26th live file" 409; echo "$BODY" | jq -c .error
call "$OWNER" "$A" GET /client-requests/$R3; check "fileCount 25" 200 .request.fileCount 25

echo "--- AC4 internal note with a file"
R4=$(newreq ac4)
upload "$CAMGR" "$A" $R4 -F 'visibility=internal' -F 'body=for us' -F "file=@$W/sep.csv;type=text/csv"; check "practice internal upload" 201 .request.fileCount 0
check "turn not moved" 201 .request.waitingOn client
IFID=$(echo "$BODY" | jq -r '.messages[]|select(.visibility=="internal")|.files[0].id')
call "$OWNER" "$A" GET /client-requests/$R4/files; check "client list has none" 200 length 0
curl -s -o /dev/null -w '%{http_code}\n' "$API/client-requests/$R4/files/$IFID/content" -H "authorization: Bearer $OWNER" -H "x-company-id: $A" | grep -q 404 && ok "client download internal -> 404" 1 || ok "client download internal -> 404" 0
call "$OWNER" "$A" DELETE /client-requests/$R4/files/$IFID; check "client delete internal -> 404" 404
call "$OWNER" "$A" GET /client-requests/$R4; check "client detail hides internal files" 200 '[.messages[].files[]]|length' 0
call "$CAMGR" "$A" GET /client-requests/$R4/files; check "firm list has it" 200 length 1
upload "$OWNER" "$A" $R4 -F 'visibility=internal' -F "file=@$W/j1.jpg"; check "client cannot post internal file" 403

echo "--- AC5 remove"
R5=$(newreq ac5)
upload "$OWNER" "$A" $R5 -F "file=@$W/stmt.pdf;type=application/pdf" -F "file=@$W/sep.csv;type=text/csv"; check "upload" 201 .request.fileCount 2
FID=$(echo "$BODY" | jq -r '.messages[].files[]|select(.fileName=="stmt.pdf")|.id'); FID2=$(echo "$BODY" | jq -r '.messages[].files[]|select(.fileName=="sep.csv")|.id')
KEY=$(sql "select storage_key from client_request_files where id='$FID'")
call "$CAMGR" "$A" DELETE /client-requests/$R5/files/$FID; check "other user remove" 403
call "$OWNER" "$A" DELETE /client-requests/$R5/files/$FID; check "uploader remove" 204
call "$OWNER" "$A" GET /client-requests/$R5; check "view shows removed:true" 200 "[.messages[].files[]|select(.id==\"$FID\")|.removed][0]" true
check "fileCount decremented" 200 .request.fileCount 1
ok "bytes still on disk" $([ -f "$STORAGE/$KEY" ] && echo 1 || echo 0)
curl -s -o /dev/null -w '%{http_code}\n' "$API/client-requests/$R5/files/$FID/content" -H "authorization: Bearer $OWNER" -H "x-company-id: $A" | grep -q 404 && ok "removed bytes -> 404" 1 || ok "removed bytes -> 404" 0
call "$OWNER" "$A" DELETE /client-requests/$R5/files/$FID; check "remove again" 404
sql "update client_request_files set created_at = now() - interval '25 hours' where id='$FID2'"
call "$OWNER" "$A" DELETE /client-requests/$R5/files/$FID2; check "older than 24h" 409
R6=$(newreq ac5b)
upload "$OWNER" "$A" $R6 -F "file=@$W/j1.jpg"; F6=$(echo "$BODY" | jq -r '.messages[].files[0].id|select(.!=null)')
V=$(echo "$BODY" | jq -r .request.version)
call "$CAMGR" "$A" POST /client-requests/$R6/resolve "{\"expectedVersion\":$V}"; check "resolve" 200
call "$OWNER" "$A" DELETE /client-requests/$R6/files/$F6; check "remove after resolved" 409 .error.reason CLIENT_REQUEST_STATE_INVALID
upload "$OWNER" "$A" $R6 -F "file=@$W/j2.jpg"; check "upload after resolved" 409

echo "--- AC6 other company and RLS"
call "$BOP" "$B" GET /client-requests/$R1/files; check "company B list" 404
curl -s -o /dev/null -w '%{http_code}\n' "$API/client-requests/$R1/files/$fl/content" -H "authorization: Bearer $BOP" -H "x-company-id: $B" | grep -q 404 && ok "company B download -> 404" 1 || ok "company B download -> 404" 0
call "$BOP" "$A" GET /client-requests/$R1/files; echo "b-operator with A header -> $CODE"; ok "b-operator refused for A (403/404)" $([ "$CODE" = 403 ] || [ "$CODE" = 404 ] && echo 1 || echo 0)
RLS=$(psql "postgresql://books_app:books_app@127.0.0.1:58420/bookserp" -Atq -c "select count(*) from client_request_files")
ok "books_app with no company context sees 0 rows ($RLS)" $([ "$RLS" = 0 ] && echo 1 || echo 0)
RLS2=$(psql "postgresql://books_app:books_app@127.0.0.1:58420/bookserp" -Atq -c "begin; select set_config('app.current_company','$B',true); select count(*) from client_request_files; rollback;" | tail -1)
echo "books_app scoped to B sees: $RLS2 (A has $(sql "select count(*) from client_request_files where company_id='$A'"))"

echo "--- AC7 audit and logs"
sql "select action, entity_type, summary::text from audit_log where action like 'client_request.file_%' order by occurred_at desc limit 3"
ok "audit rows exist" $([ "$(sql "select count(*) from audit_log where action='client_request.file_added'")" -ge 2 ] && echo 1 || echo 0)
ok "audit has no content/body" $([ "$(sql "select count(*) from audit_log where action like 'client_request.file_%' and (summary::text like '%Statement attached%' or summary::text like '%JFIF%')")" = 0 ] && echo 1 || echo 0)
echo "removed audit: $(sql "select count(*) from audit_log where action='client_request.file_removed'")"
echo; echo "PASS=$PASS FAIL=$FAIL"
