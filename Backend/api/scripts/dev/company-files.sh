#!/usr/bin/env bash
# T-2601 live check, acceptance criteria 1-9 (not a test suite, not shipped).
#
#   API=http://127.0.0.1:3917/api/v1 DB=postgresql://books:books@127.0.0.1:55917/bookserp STORAGE=/tmp/x/storage bash scripts/dev/company-files.sh
#
# Needs a migrated, seeded scratch stack plus curl, jq, psql. Never point STORAGE at the repo's own storage folder.
# It clears the file store of Demo Company A and B in that database first, so it can be run again.
set -uo pipefail
API=${API:?set API}; DB=${DB:?set DB}; STORAGE=${STORAGE:?set STORAGE}
PW='Demo@12345'; PASS=0; FAIL=0; W=$(mktemp -d); trap 'rm -rf "$W"' EXIT
sql() { psql "$DB" -Atq -c "$1"; }
A=$(sql "select id from companies where name='Demo Company A'"); B=$(sql "select id from companies where name='Demo Company B'")
sql "delete from document_files where company_id in ('$A','$B')"
login() { curl -s -X POST "$API/auth/login" -H 'content-type: application/json' -d "{\"email\":\"demo-$1@demo.booksERP.test\",\"password\":\"$PW\"}" | jq -r .accessToken; }
OWNER=$(login business-owner); CAMGR=$(login ca-manager); CASTAFF=$(login ca-staff); OPER=$(login data-entry-operator); SALES=$(login sales-user); STORE=$(login store-user); AUD=$(login auditor); BOP=$(login b-operator)
call() { local out; out=$(curl -s -w '\n%{http_code}' -X "$3" "$API$4" -H "authorization: Bearer $1" -H "x-company-id: $2" ${5:+-H 'content-type: application/json' -d "$5"}); CODE=${out##*$'\n'}; BODY=${out%$'\n'*}; }
up() { local tok=$1 co=$2 path=$3; shift 3; local out; out=$(curl -s -w '\n%{http_code}' -X POST "$API$path" -H "authorization: Bearer $tok" -H "x-company-id: $co" "$@"); CODE=${out##*$'\n'}; BODY=${out%$'\n'*}; }
check() { local ok=1; [ "$CODE" = "$2" ] || ok=0
  if [ -n "${3:-}" ]; then [ "$(echo "$BODY" | jq -r "$3")" = "$4" ] || ok=0; fi
  if [ $ok = 1 ]; then PASS=$((PASS+1)); echo "PASS  $1  [$CODE]"; else FAIL=$((FAIL+1)); echo "FAIL  $1  [$CODE] ${3:-} expected ${4:-} :: $(echo "$BODY" | head -c 400)"; fi; }
ok() { if [ "$2" = "$3" ]; then PASS=$((PASS+1)); echo "PASS  $1"; else FAIL=$((FAIL+1)); echo "FAIL  $1: got $2, expected $3"; fi; }
pdf() { { printf '%%PDF-1.4\n%s-' "$1"; head -c 2000 /dev/urandom; } > "$W/$1.pdf"; }
disk() { find "$STORAGE/documents/$A" -type f 2>/dev/null | wc -l | tr -d ' '; }
for n in gst itr lease req note bill oper dup; do pdf $n; done
printf 'MZ this is an exe' > $W/fake.pdf; : > $W/empty.pdf; { printf '%%PDF-1.4\n'; head -c 11000000 /dev/zero; } > $W/big.pdf

echo "--- AC1 add and list"; D0=$(disk)
up "$OWNER" "$A" /files -F folder=registration -F 'note=GST certificate' -F "file=@$W/gst.pdf;type=application/pdf" -F "file=@$W/lease.pdf;type=application/pdf"
check "owner adds 2 files" 201 '.files|length' 2; GST=$(echo "$BODY" | jq -r '.files[]|select(.fileName=="gst.pdf").id')
ok "2 more files on disk" $(( $(disk) - D0 )) 2
up "$OWNER" "$A" /files -F folder=tax_returns -F "file=@$W/itr.pdf;type=application/pdf"; check "owner adds a tax return" 201 '.files[0].folder' tax_returns; ITR=$(echo "$BODY" | jq -r '.files[0].id')
call "$OWNER" "$A" GET "/files?search=certificate"; check "search finds the note" 200 .total 2
call "$OWNER" "$A" GET "/files?folder=tax_returns"; check "folder filter" 200 '.data[0].fileName' itr.pdf
call "$OWNER" "$A" GET "/files?pageSize=1&page=2&sort=fileName:asc"; check "paging" 200 '.data|length' 1

echo "--- AC2 refused uploads leave nothing behind"; D0=$(disk)
up "$OWNER" "$A" /files -F folder=other -F "file=@$W/fake.pdf;type=application/pdf"; check "exe named pdf" 415
up "$OWNER" "$A" /files -F folder=other -F "file=@$W/empty.pdf;type=application/pdf"; check "empty" 422
up "$OWNER" "$A" /files -F folder=other -F "file=@$W/big.pdf;type=application/pdf"; check "11 MB" 413
up "$OWNER" "$A" /files -F folder=other -F "file=@$W/dup.pdf;type=application/pdf" -F "file=@$W/gst.pdf;type=application/pdf"; check "duplicate refuses the whole upload" 409 .error.reason DOCUMENT_FILE_DUPLICATE
up "$OWNER" "$A" /files -F folder=nope -F "file=@$W/dup.pdf;type=application/pdf"; check "unknown folder" 400
up "$OWNER" "$A" /files -F folder=purchase_papers -F "file=@$W/dup.pdf;type=application/pdf"; check "cannot add to an automatic folder" 400
up "$OWNER" "$A" /files -F folder=other; check "no file" 400
ok "nothing left on disk" $(( $(disk) - D0 )) 0; ok "no .part left" "$(find "$STORAGE" -name '*.part' | wc -l | tr -d ' ')" 0

echo "--- AC3 download"
curl -s -D $W/hdr -o $W/back "$API/files/store/$GST/content?inline=1" -H "authorization: Bearer $CAMGR" -H "x-company-id: $A"
ok "same bytes" "$(sha256sum < $W/back)" "$(sha256sum < $W/gst.pdf)"
for h in 'content-disposition: inline' 'nosniff' 'no-store' "sandbox"; do ok "header $h" "$(grep -ci "$h" $W/hdr | head -1 | sed 's/[1-9]/1/')" 1; done

echo "--- AC4 files from elsewhere"
BILL=$(sql "select id from purchase_documents where company_id='$A' and doc_type='purchase_bill' and status='draft' limit 1")
[ -n "$BILL" ] || BILL=$(sql "select id from purchase_documents where company_id='$A' and doc_type='purchase_bill' and status='posted' limit 1")
up "$OWNER" "$A" /purchase/documents/$BILL/attachments -F "file=@$W/bill.pdf;type=application/pdf"; check "attach to a bill" 201
call "$OWNER" "$A" GET "/files?folder=purchase_papers"; check "bill paper is listed" 200 '.data[0].parent.id' "$BILL"
check "it is read-only here" 200 '.data[0]|[.canEdit,.canRemove,.canOpen]|join(",")' false,false,true
PID=$(echo "$BODY" | jq -r '.data[0].id')
call "$OWNER" "$A" DELETE /files/$PID; check "cannot remove it here" 404
call "$OWNER" "$A" PUT /files/$PID '{"note":"x"}'; check "cannot edit it here" 404
curl -s -o $W/back "$API/files/purchase/$PID/content" -H "authorization: Bearer $OWNER" -H "x-company-id: $A"; ok "bill paper opens" "$(sha256sum < $W/back)" "$(sha256sum < $W/bill.pdf)"

echo "--- AC5 request files and internal notes"
call "$CAMGR" "$A" POST /client-requests '{"kind":"document","title":"T2601 lease papers","body":"Please upload"}'; RID=$(echo "$BODY" | jq -r .request.id)
up "$OWNER" "$A" /client-requests/$RID/files -F "file=@$W/req.pdf;type=application/pdf"; check "client answers" 201
up "$CAMGR" "$A" /client-requests/$RID/files -F visibility=internal -F "file=@$W/note.pdf;type=application/pdf"; check "firm adds an internal file" 201
call "$OWNER" "$A" GET "/files?folder=request_files&search=T2601"; check "client sees no internal file" 200 '[.data[]|select(.fileName=="note.pdf" or .internal)]|length' 0
call "$CAMGR" "$A" GET "/files?folder=request_files&search=T2601"; check "firm sees it" 200 '[.data[]|select(.internal)]|length>0' true
NID=$(echo "$BODY" | jq -r '[.data[]|select(.internal)][0].id'); call "$OWNER" "$A" GET /files/request/$NID/content; check "client cannot open it by id" 404

echo "--- AC6 roles"
call "$OPER" "$A" GET /files; check "operator sees no tax return" 200 '[.data[]|select(.folder=="tax_returns")]|length' 0
call "$OPER" "$A" GET "/files?folder=tax_returns"; check "operator, asked directly" 200 .total 0
call "$OPER" "$A" GET /files/folders; check "operator has no profit folders" 200 '[.folders[]|select(.folder=="tax_returns" or .folder=="financials" or .folder=="gst_2b")]|length' 0
call "$OPER" "$A" GET /files/store/$ITR/content; check "operator cannot open it" 404
up "$OPER" "$A" /files -F folder=financials -F "file=@$W/oper.pdf;type=application/pdf"; check "operator cannot add to it" 403 .error.reason DOCUMENT_FILE_FOLDER_NOT_ALLOWED
up "$OPER" "$A" /files -F folder=other -F "file=@$W/oper.pdf;type=application/pdf"; check "operator adds to Other" 201; OID=$(echo "$BODY" | jq -r '.files[0].id')
call "$OPER" "$A" PUT /files/$OID '{"folder":"financials"}'; check "operator cannot move it to Financials" 403
call "$OPER" "$A" DELETE /files/$GST; check "operator cannot remove the owner's file" 403 .error.reason DOCUMENT_FILE_REMOVE_NOT_ALLOWED
SID=$(sql "select id from statement_uploads where company_id='$A' and status<>'discarded' limit 1")
call "$OPER" "$A" GET /files/statement/$SID/content; check "operator cannot download a statement" 403 .error.reason DOCUMENT_FILE_OPEN_NOT_ALLOWED
for r in SALES STORE; do call "${!r}" "$A" GET /files; check "$r user has no access" 403; done
call "$AUD" "$A" GET /files/folders; check "auditor reads" 200 '[.folders[]|select(.canAdd)]|length' 0
up "$AUD" "$A" /files -F folder=other -F "file=@$W/dup.pdf;type=application/pdf"; check "auditor cannot add" 403

echo "--- AC7 change and remove"
call "$CASTAFF" "$A" PUT /files/$GST '{"fileName":"../GST certificate 2026","folder":"other","note":""}'; check "rename, move, clear note" 200 '[.fileName,.folder,(.note|tostring)]|join("|")' "GST certificate 2026.pdf|other|null"
call "$OWNER" "$A" PUT /files/$GST '{}'; check "nothing to change" 400
call "$CASTAFF" "$A" DELETE /files/$GST; check "staff without delete cannot remove another's file" 403
D0=$(disk); call "$OWNER" "$A" DELETE /files/$GST; check "owner removes" 204
call "$OWNER" "$A" GET /files/store/$GST/content; check "gone for everyone" 404
ok "bytes kept" "$(disk)" "$D0"
up "$OWNER" "$A" /files -F folder=registration -F "file=@$W/gst.pdf;type=application/pdf"; check "can be added again" 201

echo "--- AC8 other companies"
call "$BOP" "$B" GET /files/store/$ITR/content; check "company B, A's file" 404
call "$BOP" "$B" GET /files; check "company B sees none of A's" 200 '[.data[]|select(.fileName=="itr.pdf" or .fileName=="bill.pdf")]|length' 0
call "$BOP" "$A" GET /files; ok "B user is not admitted to A" "$([ "$CODE" = 403 ] || [ "$CODE" = 404 ] && echo refused || echo "$CODE")" refused

ok "no company in the session: the database returns nothing" "$(psql "${DB/books:books@/books_app:books_app@}" -Atqc 'select count(*) from company_files_index')" 0

echo "--- AC9 audit"
ok "added, updated, removed are audited" "$(sql "select count(distinct action) from audit_log where company_id='$A' and action like 'documents.file_%'")" 3
echo; echo "PASS $PASS  FAIL $FAIL"; [ "$FAIL" = 0 ]
