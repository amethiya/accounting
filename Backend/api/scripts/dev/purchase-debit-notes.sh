#!/usr/bin/env bash
# T-1405 live check, acceptance criteria 1-8 (not a test suite, not shipped).
#
#   API=http://127.0.0.1:53405/api/v1 DB=postgresql://books:books@127.0.0.1:55405/bookserp \
#     bash scripts/dev/purchase-debit-notes.sh
#
# Needs a scratch stack that is migrated and seeded, plus curl, jq, psql. Uses Demo Company A: it switches the
# company's review policy to `none` (self-managed) for AC1-4, 6-7 and `auto` for AC5, and restores `auto` at the end.
# Everything it creates has a T1405 name.
set -uo pipefail
API=${API:?set API}; DB=${DB:?set DB}
PW='Demo@12345'; PASS=0; FAIL=0
sql() { psql "$DB" -Atq -c "$1"; }
A=$(sql "select id from companies where name='Demo Company A'")
D=$(sql "select id from companies where name='Demo Company D'")
login() { curl -s -X POST "$API/auth/login" -H 'content-type: application/json' -d "{\"email\":\"demo-$1@demo.booksERP.test\",\"password\":\"$PW\"}" | jq -r .accessToken; }
OWNER=$(login business-owner); CAMGR=$(login ca-manager); DEO=$(login data-entry-operator); SALES=$(login sales-user); DOWNER=$(login d-owner)
call() { local out; out=$(curl -s -w '\n%{http_code}' -X "$3" "$API$4" -H "authorization: Bearer $1" -H "x-company-id: $2" -H 'content-type: application/json' ${5:+-d "$5"}); CODE=${out##*$'\n'}; BODY=${out%$'\n'*}; }
check() { local ok=1; [ "$CODE" = "$2" ] || ok=0
  if [ -n "${3:-}" ]; then [ "$(echo "$BODY" | jq -r "$3")" = "$4" ] || ok=0; fi
  if [ $ok = 1 ]; then PASS=$((PASS+1)); echo "PASS  $1  [$CODE]"; else FAIL=$((FAIL+1)); echo "FAIL  $1  [$CODE] ${3:-} expected ${4:-} :: $(echo "$BODY" | head -c 700)"; fi; }
checkv() { if [ "$2" = "$3" ]; then PASS=$((PASS+1)); echo "PASS  $1  ($2)"; else FAIL=$((FAIL+1)); echo "FAIL  $1  got '$2' expected '$3'"; fi; }
restore() { sql "update company_settings set review_policy='auto' where company_id='$A'"; }
trap restore EXIT
TODAY=$(sql "select ((now() at time zone 'Asia/Kolkata')::date)::text")
YESTERDAY=$(sql "select ('$TODAY'::date - 1)::text")
sql "update company_settings set review_policy='none' where company_id='$A'"

vamt() { sql "select coalesce(sum($2),0) from voucher_lines l join ledgers g on g.id=l.ledger_id where l.voucher_id='$1' and $3"; }
vlines() { sql "select g.name, l.debit, l.credit from voucher_lines l join ledgers g on g.id=l.ledger_id where l.voucher_id='$1' order by l.line_no" | tr '\n' ';'; }
onhand() { sql "select coalesce(sum(case when direction='in' then quantity else -quantity end),0) from stock_movements where company_id='$A' and item_id='$1' and voided_at is null"; }

# --- fixtures: the P1 bill of T-1401 (supplier 27 registered, POS 27, exclusive, round-off on)
R18=$(sql "select id from tax_rates where company_id='$A' and rate=18 and cess_rate=0 limit 1")
item() { call "$OWNER" "$A" POST /masters/items "$1"; echo "$BODY" | jq -r .id; }
G18=$(item "{\"name\":\"T1405 Goods18 $RANDOM\",\"itemType\":\"goods\",\"unit\":\"NOS\",\"hsnCode\":\"8501\",\"taxRateId\":\"$R18\"}")
S18=$(item "{\"name\":\"T1405 Service18 $RANDOM\",\"itemType\":\"service\",\"unit\":\"HRS\",\"taxRateId\":\"$R18\"}")
call "$OWNER" "$A" POST /masters/parties "{\"name\":\"T1405 Supplier27 $RANDOM\",\"partyType\":\"supplier\",\"stateCode\":\"27\",\"gstin\":\"27AAPFU0939F1ZV\"}"; SUP=$(echo "$BODY" | jq -r .id)
L_P1="[{\"itemId\":\"$G18\",\"quantity\":\"10\",\"rate\":\"450.00\"},{\"itemId\":\"$S18\",\"quantity\":\"1\",\"rate\":\"2000.00\",\"itcEligibility\":\"ineligible\"},{\"itemId\":\"$S18\",\"quantity\":\"1\",\"rate\":\"1000.00\",\"reverseCharge\":true}]"
mkbill() { call "$OWNER" "$A" POST /purchase/bills "{\"date\":\"$TODAY\",\"supplierId\":\"$SUP\",\"supplierBillNumber\":\"$1\",\"lines\":$L_P1}"; local id v; id=$(echo "$BODY" | jq -r .document.id); v=$(echo "$BODY" | jq -r .document.version)
  call "$OWNER" "$A" POST "/purchase/bills/$id/post" "{\"expectedVersion\":$v,\"confirmed\":true}"; BILL=$id; }
mkbill "T1405-B1"; check "bill P1 posted" 200 .document.status posted
BILL1=$BILL
echo "      bill: $(echo "$BODY" | jq -r '.document.number, .document.totals.grandTotal' | tr '\n' ' ')"
LA=$(echo "$BODY" | jq -r '.document.lines[0].id'); LB=$(echo "$BODY" | jq -r '.document.lines[1].id'); LC=$(echo "$BODY" | jq -r '.document.lines[2].id')
ONHAND0=$(onhand "$G18"); checkv "on hand after bill" "$ONHAND0" "10.0000"

put() { call "$OWNER" "$A" PUT "/purchase/debit-notes/$1" "$2"; }
postdn() { call "$OWNER" "$A" POST "/purchase/debit-notes/$1/post" "{\"expectedVersion\":$2,\"confirmed\":true}"; }

echo "--- AC1 prefill and locked fields"
call "$OWNER" "$A" POST "/purchase/bills/$BILL1/debit-note" '{"kind":"return"}'
check "prefill 201 draft" 201 .document.status draft
check "kind return" 201 .document.kind return
check "three lines at full remaining" 201 '[.document.lines[].quantity]|join(",")' "10.0000,1.0000,1.0000"
check "supplier copied" 201 .document.supplier.id "$SUP"
check "POS copied" 201 .document.placeOfSupply 27
check "original bill" 201 .document.originalBill.id "$BILL1"
check "ledger copied" 201 .document.purchaseLedger.name Purchase
check "RCM flag copied on line c" 201 '.document.lines[2].reverseCharge' true
check "ineligible copied on line b" 201 '.document.lines[1].itcEligibility' ineligible
check "no number yet" 201 .document.number null
DN1=$(echo "$BODY" | jq -r .document.id); V=$(echo "$BODY" | jq -r .document.version)
put "$DN1" "{\"expectedVersion\":$V,\"date\":\"$TODAY\",\"kind\":\"return\",\"placeOfSupply\":\"29\",\"lines\":[{\"sourceLineId\":\"$LA\",\"quantity\":\"4\"}]}"; check "PUT placeOfSupply -> 400" 400
put "$DN1" "{\"expectedVersion\":$V,\"date\":\"$TODAY\",\"kind\":\"return\",\"lines\":[{\"sourceLineId\":\"$LA\",\"quantity\":\"4\",\"itcEligibility\":\"ineligible\"}]}"; check "PUT line itcEligibility -> 400" 400
call "$OWNER" "$A" POST "/purchase/bills/$BILL1/debit-note" '{"kind":"return","extra":1}'; check "create body strict -> 400" 400
call "$SALES" "$A" POST "/purchase/bills/$BILL1/debit-note" '{"kind":"return"}'; check "sales-user cannot create -> 403" 403

echo "--- AC2 return 4 of 10 of line (a)"
put "$DN1" "{\"expectedVersion\":$V,\"date\":\"$TODAY\",\"kind\":\"return\",\"reason\":\"Damaged in transit\",\"lines\":[{\"sourceLineId\":\"$LA\",\"quantity\":\"4\"}]}"
check "PUT ok" 200 .document.status draft
check "taxable 1800.00" 200 .document.totals.taxableTotal 1800.00
check "CGST 162.00" 200 .document.totals.cgstTotal 162.00
check "SGST 162.00" 200 .document.totals.sgstTotal 162.00
check "itc 324.00" 200 .document.totals.itcTotal 324.00
check "grand 2124.00" 200 .document.totals.grandTotal 2124.00
check "preview balanced" 200 .document.voucherPreview.balanced true
V=$(echo "$BODY" | jq -r .document.version)
call "$OWNER" "$A" POST "/purchase/debit-notes/$DN1/post" "{\"expectedVersion\":$V}"; check "post without confirmed -> 400" 400
postdn "$DN1" "$V"
check "posted" 200 .document.status posted
check "number DN/<fy>/00001-style" 200 '.document.number|test("^DN/[0-9-]+/[0-9]{5}$")' true
VID=$(echo "$BODY" | jq -r .document.voucher.id); DNNUM=$(echo "$BODY" | jq -r .document.number)
echo "      voucher: $(vlines "$VID")"
checkv "Dr supplier 2124.00" "$(vamt "$VID" debit "g.name like 'T1405 Supplier27%'")" 2124.00
checkv "Cr Purchase 1800.00" "$(vamt "$VID" credit "g.name='Purchase'")" 1800.00
checkv "Cr Input CGST 162.00" "$(vamt "$VID" credit "g.name='Input CGST'")" 162.00
checkv "Cr Input SGST 162.00" "$(vamt "$VID" credit "g.name='Input SGST'")" 162.00
checkv "voucher type debit_note, reference = supplier bill number" "$(sql "select voucher_type||'/'||reference||'/'||source_type from vouchers where id='$VID'")" "debit_note/T1405-B1/debit_note"
checkv "one purchase_return_out of 4, unit_cost null" "$(sql "select count(*)||'/'||sum(quantity)||'/'||count(unit_cost) from stock_movements where source_type='debit_note' and source_id='$DN1' and kind='purchase_return_out'")" "1/4.0000/0"
checkv "on hand 10 - 4" "$(onhand "$G18")" "6.0000"
call "$OWNER" "$A" POST "/accounting/vouchers/$VID/void" '{"expectedVersion":1,"reason":"try"}'; check "voucher not voidable through accounting" 409 .error.reason ACCOUNTING_VOUCHER_OWNED_BY_SOURCE
call "$OWNER" "$A" PUT "/purchase/debit-notes/$DN1" "{\"expectedVersion\":99,\"date\":\"$TODAY\",\"kind\":\"return\",\"lines\":[{\"sourceLineId\":\"$LA\",\"quantity\":\"1\"}]}"; check "posted note not editable -> 409" 409

echo "--- AC8 bill detail"
call "$OWNER" "$A" GET "/purchase/bills/$BILL1"
check "returnedQuantity line a = 4" 200 '.lines[0].returnedQuantity' 4.0000
check "debitedTaxable line a = 1800" 200 '.lines[0].debitedTaxable' 1800.00
check "returnedQuantity line b = 0" 200 '.lines[1].returnedQuantity' 0.0000
check "links.targets lists the debit note" 200 '[.links.targets[]|select(.docType=="debit_note")|.number]|join(",")' "$DNNUM"

echo "--- AC3 return the remaining 6, then one more"
call "$OWNER" "$A" POST "/purchase/bills/$BILL1/debit-note" '{"kind":"return"}'
check "prefill a=6" 201 '.document.lines[0].quantity' 6.0000
DN2=$(echo "$BODY" | jq -r .document.id); V=$(echo "$BODY" | jq -r .document.version)
put "$DN2" "{\"expectedVersion\":$V,\"date\":\"$TODAY\",\"kind\":\"return\",\"reason\":\"Rest of the goods\",\"lines\":[{\"sourceLineId\":\"$LA\",\"quantity\":\"6\"}]}"
check "taxable 2700.00 (= 4500 - 1800 exactly)" 200 .document.totals.taxableTotal 2700.00
check "cgst 243.00" 200 .document.totals.cgstTotal 243.00
V=$(echo "$BODY" | jq -r .document.version)
call "$OWNER" "$A" POST "/purchase/bills/$BILL1/debit-note" '{"kind":"return"}'; DN3=$(echo "$BODY" | jq -r .document.id); V3=$(echo "$BODY" | jq -r .document.version)
echo "      a competing draft with a=6 exists (DN3 prefilled while DN2 is a draft)"
postdn "$DN2" "$V"; check "post remaining 6" 200 .document.status posted
checkv "on hand 0" "$(onhand "$G18")" "0.0000"
put "$DN3" "{\"expectedVersion\":$V3,\"date\":\"$TODAY\",\"kind\":\"return\",\"reason\":\"One more\",\"lines\":[{\"sourceLineId\":\"$LA\",\"quantity\":\"1\"}]}"
check "over-return saves with a warning" 200 '[.warnings[].code]|index("PURCHASE_DEBIT_NOTE_EXCEEDS_BILL")!=null' true
V3=$(echo "$BODY" | jq -r .document.version)
postdn "$DN3" "$V3"; check "further return -> 422 remaining 0" 422 .error.reason PURCHASE_DEBIT_NOTE_EXCEEDS_BILL
check "remaining param is 0" 422 .error.params.remaining 0
call "$OWNER" "$A" POST "/purchase/debit-notes/$DN3/discard" "{\"expectedVersion\":$V3}"; check "discard unnumbered draft" 200 .document.status discarded
echo "      bill remaining on line a: $(sql "select quantity - coalesce((select sum(c.quantity) from purchase_document_lines c join purchase_documents d on d.id=c.document_id where c.source_line_id='$LA' and d.status='posted'),0) from purchase_document_lines where id='$LA'")"
checkv "debits sum exactly to the bill line" "$(sql "select sum(taxable_amount)||'/'||sum(cgst_amount) from purchase_document_lines c join purchase_documents d on d.id=c.document_id where c.source_line_id='$LA' and d.status='posted'")" "4500.00/405.00"

echo "--- AC4 adjustments: RCM line (c) and ineligible line (b)"
call "$OWNER" "$A" POST "/purchase/bills/$BILL1/debit-note" '{"kind":"adjustment"}'
check "adjustment prefill has no lines" 201 '.document.lines|length' 0
DN4=$(echo "$BODY" | jq -r .document.id); V=$(echo "$BODY" | jq -r .document.version)
put "$DN4" "{\"expectedVersion\":$V,\"date\":\"$TODAY\",\"kind\":\"adjustment\",\"reason\":\"Price reduction\",\"lines\":[{\"sourceLineId\":\"$LC\",\"amount\":\"500.00\"}]}"
check "taxable 500" 200 .document.totals.taxableTotal 500.00
check "CGST 45" 200 .document.totals.cgstTotal 45.00
check "SGST 45" 200 .document.totals.sgstTotal 45.00
check "rcm tax 90" 200 .document.totals.rcmTaxTotal 90.00
check "itc 90" 200 .document.totals.itcTotal 90.00
check "grand 500 (rcm excluded)" 200 .document.totals.grandTotal 500.00
check "value line has no quantity" 200 '.document.lines[0].quantity' null
V=$(echo "$BODY" | jq -r .document.version)
postdn "$DN4" "$V"; check "post RCM adjustment" 200 .document.status posted
VID=$(echo "$BODY" | jq -r .document.voucher.id); echo "      voucher: $(vlines "$VID")"
checkv "Dr supplier 500.00" "$(vamt "$VID" debit "g.name like 'T1405 Supplier27%'")" 500.00
checkv "Cr Purchase 500.00" "$(vamt "$VID" credit "g.name='Purchase'")" 500.00
checkv "Cr Input CGST 45.00" "$(vamt "$VID" credit "g.name='Input CGST'")" 45.00
checkv "Cr Input SGST 45.00" "$(vamt "$VID" credit "g.name='Input SGST'")" 45.00
checkv "Dr RCM CGST Payable 45.00" "$(vamt "$VID" debit "g.name='RCM CGST Payable'")" 45.00
checkv "Dr RCM SGST Payable 45.00" "$(vamt "$VID" debit "g.name='RCM SGST Payable'")" 45.00
checkv "no stock movement for an adjustment" "$(sql "select count(*) from stock_movements where source_id='$DN4'")" 0
call "$OWNER" "$A" POST "/purchase/bills/$BILL1/debit-note" '{"kind":"adjustment"}'; DN5=$(echo "$BODY" | jq -r .document.id); V=$(echo "$BODY" | jq -r .document.version)
put "$DN5" "{\"expectedVersion\":$V,\"date\":\"$TODAY\",\"kind\":\"adjustment\",\"reason\":\"Ineligible service reduction\",\"lines\":[{\"sourceLineId\":\"$LB\",\"amount\":\"1000.00\"}]}"
check "ineligible: costTax 180" 200 .document.totals.costTaxTotal 180.00
check "ineligible: itc 0" 200 .document.totals.itcTotal 0.00
check "ineligible: grand 1180" 200 .document.totals.grandTotal 1180.00
V=$(echo "$BODY" | jq -r .document.version)
postdn "$DN5" "$V"; check "post ineligible adjustment" 200 .document.status posted
VID5=$(echo "$BODY" | jq -r .document.voucher.id); echo "      voucher: $(vlines "$VID5")"
checkv "Cr Purchase 1180.00 (taxable + cost tax)" "$(vamt "$VID5" credit "g.name='Purchase'")" 1180.00
checkv "no Input lines" "$(sql "select count(*) from voucher_lines l join ledgers g on g.id=l.ledger_id where l.voucher_id='$VID5' and g.name like 'Input%'")" 0
call "$OWNER" "$A" POST "/purchase/bills/$BILL1/debit-note" '{"kind":"adjustment"}'; DN6=$(echo "$BODY" | jq -r .document.id); V=$(echo "$BODY" | jq -r .document.version)
put "$DN6" "{\"expectedVersion\":$V,\"date\":\"$TODAY\",\"kind\":\"adjustment\",\"reason\":\"Too much\",\"lines\":[{\"sourceLineId\":\"$LB\",\"amount\":\"1500.00\"}]}"
V=$(echo "$BODY" | jq -r .document.version)
postdn "$DN6" "$V"; check "adjustment above what is left -> 422" 422 .error.reason PURCHASE_DEBIT_NOTE_EXCEEDS_BILL
check "remaining taxable 1000.00" 422 .error.params.remaining 1000.00
put "$DN6" "{\"expectedVersion\":$V,\"date\":\"$TODAY\",\"kind\":\"adjustment\",\"reason\":\"qty on value\",\"lines\":[{\"sourceLineId\":\"$LB\",\"quantity\":\"1\"}]}"; check "adjustment with quantity -> 400/422" 400
call "$OWNER" "$A" POST "/purchase/debit-notes/$DN6/discard" "{\"expectedVersion\":$V}"

echo "--- AC7 date before the bill"
mkbill "T1405-B2"; BILL2=$BILL; LA2=$(echo "$BODY" | jq -r '.document.lines[0].id')
call "$OWNER" "$A" POST "/purchase/bills/$BILL2/debit-note" '{"kind":"return"}'; DN7=$(echo "$BODY" | jq -r .document.id); V=$(echo "$BODY" | jq -r .document.version)
V=$(sql "select version from purchase_documents where id='$DN7'")
put "$DN7" "{\"expectedVersion\":$V,\"date\":\"$YESTERDAY\",\"kind\":\"return\",\"reason\":\"x\",\"lines\":[{\"sourceLineId\":\"$LA2\",\"quantity\":\"1\"}]}"; check "date before bill -> 422" 422 .error.reason PURCHASE_DEBIT_NOTE_DATE_BEFORE_BILL
echo "--- reason required"
put "$DN7" "{\"expectedVersion\":$V,\"date\":\"$TODAY\",\"kind\":\"return\",\"lines\":[{\"sourceLineId\":\"$LA2\",\"quantity\":\"1\"}]}"; V=$(sql "select version from purchase_documents where id='$DN7'")
postdn "$DN7" "$V"; check "post without reason -> 422" 422 .error.reason PURCHASE_DEBIT_NOTE_REASON_REQUIRED
echo "--- line of another bill / mismatch"
put "$DN7" "{\"expectedVersion\":$V,\"date\":\"$TODAY\",\"kind\":\"return\",\"reason\":\"x\",\"lines\":[{\"sourceLineId\":\"$LA\",\"quantity\":\"1\"}]}"; check "line of a different bill -> 422" 422 .error.reason PURCHASE_DEBIT_NOTE_LINE_MISMATCH
echo "--- not a posted bill / cross company"
call "$OWNER" "$A" POST /purchase/bills "{\"date\":\"$TODAY\",\"supplierId\":\"$SUP\",\"supplierBillNumber\":\"T1405-DRAFT\",\"lines\":$L_P1}"; DRAFTBILL=$(echo "$BODY" | jq -r .document.id)
call "$OWNER" "$A" POST "/purchase/bills/$DRAFTBILL/debit-note" '{"kind":"return"}'; check "draft bill -> 422" 422 .error.reason PURCHASE_DEBIT_NOTE_BILL_INVALID
call "$OWNER" "$A" POST "/purchase/bills/00000000-0000-4000-8000-000000000000/debit-note" '{"kind":"return"}'; check "unknown bill -> 404" 404
call "$DOWNER" "$D" POST "/purchase/bills/$BILL1/debit-note" '{"kind":"return"}'; check "other company's bill -> 404" 404
call "$DOWNER" "$D" GET "/purchase/debit-notes/$DN1"; check "other company's debit note -> 404" 404
call "$OWNER" "$A" GET "/purchase/debit-notes?billId=$BILL1&kind=adjustment&status=posted"; check "list filter billId+kind+status" 200 '.data|length' 2
call "$OWNER" "$A" GET "/purchase/debit-notes?kind=return"; check "list kind=return" 200 '[.data[].docType]|unique|join(",")' debit_note

echo "--- AC6 void"
call "$OWNER" "$A" POST "/purchase/bills/$BILL1/void" "{\"expectedVersion\":$(sql "select version from purchase_documents where id='$BILL1'"),\"reason\":\"try\"}"
check "void bill with live debit note -> 409" 409 .error.reason PURCHASE_DOCUMENT_HAS_DEPENDENTS
check "documentType debit_note" 409 .error.params.documentType debit_note
call "$OWNER" "$A" POST "/purchase/debit-notes/$DN1/void" "{\"expectedVersion\":$(sql "select version from purchase_documents where id='$DN1'")}"; check "void without reason -> 400" 400
call "$OWNER" "$A" POST "/purchase/debit-notes/$DN1/void" "{\"expectedVersion\":$(sql "select version from purchase_documents where id='$DN1'"),\"reason\":\"Goods taken back\"}"
check "void debit note 1" 200 .document.status voided
checkv "movements voided" "$(sql "select count(*) from stock_movements where source_id='$DN1' and voided_at is not null")" 1
checkv "on hand back by 4 (14 = 10 from bill 2 + 4 restored)" "$(onhand "$G18")" "14.0000"
checkv "voucher voided" "$(sql "select status from vouchers where id=(select voucher_id from purchase_documents where id='$DN1')")" voided
call "$OWNER" "$A" GET "/purchase/bills/$BILL1"
check "returnedQuantity restored to 6" 200 '.lines[0].returnedQuantity' 6.0000
check "number stays on the voided note" 200 "[.links.targets[]|select(.status==\"voided\")|.number]|join(\",\")" "$DNNUM"
call "$OWNER" "$A" POST "/purchase/bills/$BILL1/debit-note" '{"kind":"return"}'; check "prefill after void: a=4 again" 201 '.document.lines[0].quantity' 4.0000
DNX=$(echo "$BODY" | jq -r .document.id); VX=$(echo "$BODY" | jq -r .document.version)
call "$OWNER" "$A" POST "/purchase/debit-notes/$DNX/discard" "{\"expectedVersion\":$VX}"
echo "      void remaining debit notes, then the bill voids"
for dn in $DN2 $DN4 $DN5; do call "$OWNER" "$A" POST "/purchase/debit-notes/$dn/void" "{\"expectedVersion\":$(sql "select version from purchase_documents where id='$dn'"),\"reason\":\"cleanup\"}"; done
call "$OWNER" "$A" POST "/purchase/bills/$BILL1/void" "{\"expectedVersion\":$(sql "select version from purchase_documents where id='$BILL1'"),\"reason\":\"cleanup\"}"; check "bill voids once its notes are void" 200 .document.status voided

echo "--- AC5 review: numbered on submit, routed to the firm, approved"
mkbill "T1405-B3"; BILL3=$BILL
call "$OWNER" "$A" GET "/purchase/bills/$BILL3"; check "bill B3 posted (policy none)" 200 .status posted; LA3=$(echo "$BODY" | jq -r '.lines[0].id')
sql "update company_settings set review_policy='auto' where company_id='$A'"
call "$DEO" "$A" POST "/purchase/bills/$BILL3/debit-note" '{"kind":"adjustment"}'; check "operator creates adjustment draft" 201 .document.status draft
DN8=$(echo "$BODY" | jq -r .document.id); V=$(echo "$BODY" | jq -r .document.version)
call "$DEO" "$A" PUT "/purchase/debit-notes/$DN8" "{\"expectedVersion\":$V,\"date\":\"$TODAY\",\"kind\":\"adjustment\",\"reason\":\"Review flow\",\"lines\":[{\"sourceLineId\":\"$LA3\",\"amount\":\"100.00\"}]}"; check "operator saves" 200 .document.totals.grandTotal 118.00
V=$(echo "$BODY" | jq -r .document.version)
call "$DEO" "$A" POST "/purchase/debit-notes/$DN8/post" "{\"expectedVersion\":$V,\"confirmed\":true}"; check "operator direct post -> 403" 403
call "$DEO" "$A" POST /review/submissions "{\"documentType\":\"debit_note\",\"documentId\":\"$DN8\",\"documentVersion\":$V}"; check "submit for review" 201 .item.state submitted
ITEM=$(echo "$BODY" | jq -r .item.id)
checkv "numbered on submit, still draft" "$(sql "select (number ~ '^DN/[0-9-]+/[0-9]{5}$')::text||'/'||status from purchase_documents where id='$DN8'")" "true/draft"
echo "      number on submit: $(sql "select number from purchase_documents where id='$DN8'")"
call "$OWNER" "$A" POST "/purchase/debit-notes/$DN8/post" "{\"expectedVersion\":$V,\"confirmed\":true}"; check "owner direct post while under review -> 409" 409 .error.reason REVIEW_USE_REVIEW_ACTION
call "$CAMGR" "$A" POST "/review/items/$ITEM/open" '{}'; call "$CAMGR" "$A" GET "/review/items/$ITEM"; RV=$(echo "$BODY" | jq -r .item.version)
echo "      review snapshot fields: $(echo "$BODY" | jq -c '[.snapshot.fields[]?.key]' 2>/dev/null)"
call "$CAMGR" "$A" POST "/review/items/$ITEM/approve" "{\"expectedVersion\":$RV,\"confirmed\":true}"; check "ca-manager approves" 200 .item.state posted
call "$CAMGR" "$A" GET "/purchase/debit-notes/$DN8"
check "posted" 200 .status posted
checkv "voucher number = debit-note number" "$(echo "$BODY" | jq -r .voucher.number)" "$(echo "$BODY" | jq -r .number)"
sql "update company_settings set review_policy='none' where company_id='$A'"

echo "--- AC9 trial balance"
call "$OWNER" "$A" GET "/accounting/trial-balance?dateFrom=$TODAY&dateTo=$TODAY"; check "trial balance balanced" 200 .balanced true
checkv "every posted voucher balances" "$(sql "select count(*) from (select voucher_id from voucher_lines group by 1 having sum(debit)<>sum(credit)) x")" 0

echo; echo "RESULT: $PASS passed, $FAIL failed"; [ $FAIL = 0 ]
