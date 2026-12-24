#!/usr/bin/env bash
# T-1402 live check, acceptance criteria 1-13 (not a test suite, not shipped).
#
#   API=http://127.0.0.1:56144/api/v1 DB=postgresql://books:books@127.0.0.1:56142/bookserp \
#     bash scripts/dev/purchase-bills.sh
#
# Needs a scratch stack that is migrated and seeded, plus curl, jq, psql. Uses Demo Company A: it switches the
# company's review policy to `none` for AC1-9 (self-managed) and restores `auto` for AC11; it also nulls the
# company GSTIN for AC6 and restores it. Everything it creates has a T1402 name.
set -uo pipefail
API=${API:?set API}; DB=${DB:?set DB}
PW='Demo@12345'; PASS=0; FAIL=0
sql() { psql "$DB" -Atq -c "$1"; }
A=$(sql "select id from companies where name='Demo Company A'")
GSTIN=$(sql "select gstin from companies where id='$A'")
login() { curl -s -X POST "$API/auth/login" -H 'content-type: application/json' -d "{\"email\":\"demo-$1@demo.booksERP.test\",\"password\":\"$PW\"}" | jq -r .accessToken; }
OWNER=$(login business-owner); SALES=$(login sales-user); CAMGR=$(login ca-manager); DEO=$(login data-entry-operator)
call() { local out; out=$(curl -s -w '\n%{http_code}' -X "$3" "$API$4" -H "authorization: Bearer $1" -H "x-company-id: $2" -H 'content-type: application/json' ${6:+-H "$6"} ${5:+-d "$5"}); CODE=${out##*$'\n'}; BODY=${out%$'\n'*}; }
check() { local ok=1; [ "$CODE" = "$2" ] || ok=0
  if [ -n "${3:-}" ]; then [ "$(echo "$BODY" | jq -r "$3")" = "$4" ] || ok=0; fi
  if [ $ok = 1 ]; then PASS=$((PASS+1)); echo "PASS  $1  [$CODE]"; else FAIL=$((FAIL+1)); echo "FAIL  $1  [$CODE] ${3:-} expected ${4:-} :: $(echo "$BODY" | head -c 600)"; fi; }
restore() { sql "update company_settings set review_policy='auto' where company_id='$A'"; sql "update companies set gstin='$GSTIN' where id='$A'"; sql "update accounting_settings set locked_through=null where company_id='$A'"; }
trap restore EXIT

TODAY=$(sql "select ((now() at time zone 'Asia/Kolkata')::date)::text")
sql "update company_settings set review_policy='none' where company_id='$A'"

# --- fixtures
R18=$(sql "select id from tax_rates where company_id='$A' and rate=18 and cess_rate=0 limit 1"); R12=$(sql "select id from tax_rates where company_id='$A' and rate=12 and cess_rate=0 limit 1"); R5=$(sql "select id from tax_rates where company_id='$A' and rate=5 and cess_rate=0 limit 1")
item() { call "$OWNER" "$A" POST /masters/items "$1"; echo "$BODY" | jq -r .id; }
G18=$(item "{\"name\":\"T1402 Goods18 $RANDOM\",\"itemType\":\"goods\",\"unit\":\"NOS\",\"hsnCode\":\"8501\",\"taxRateId\":\"$R18\"}")
G12=$(item "{\"name\":\"T1402 Goods12 $RANDOM\",\"itemType\":\"goods\",\"unit\":\"NOS\",\"hsnCode\":\"8502\",\"taxRateId\":\"$R12\"}")
S18=$(item "{\"name\":\"T1402 Service18 $RANDOM\",\"itemType\":\"service\",\"unit\":\"HRS\",\"taxRateId\":\"$R18\"}")
S5=$(item "{\"name\":\"T1402 Service5 $RANDOM\",\"itemType\":\"service\",\"unit\":\"HRS\",\"taxRateId\":\"$R5\"}")
NORATE=$(item "{\"name\":\"T1402 NoRate $RANDOM\",\"itemType\":\"goods\",\"unit\":\"NOS\",\"hsnCode\":\"8501\"}")
party() { call "$OWNER" "$A" POST /masters/parties "$1"; echo "$BODY" | jq -r .id; }
SUP27=$(party "{\"name\":\"T1402 Supplier27 $RANDOM\",\"partyType\":\"supplier\",\"stateCode\":\"27\",\"gstin\":\"27AAPFU0939F1ZV\",\"creditDays\":20}")
SUP29=$(party "{\"name\":\"T1402 Supplier29 $RANDOM\",\"partyType\":\"supplier\",\"stateCode\":\"29\",\"gstin\":\"29AAGCB7383J1Z4\"}")
SUPUN=$(party "{\"name\":\"T1402 Unregistered $RANDOM\",\"partyType\":\"supplier\",\"stateCode\":\"27\"}")
SUPDUP=$(party "{\"name\":\"T1402 DupSupplier $RANDOM\",\"partyType\":\"supplier\",\"stateCode\":\"27\",\"gstin\":\"27AAPFU0939F1ZV\"}")
SUPDUP2=$(party "{\"name\":\"T1402 DupSupplier2 $RANDOM\",\"partyType\":\"supplier\",\"stateCode\":\"27\",\"gstin\":\"27AAPFU0939F1ZV\"}")
CUSTONLY=$(party "{\"name\":\"T1402 CustomerOnly $RANDOM\",\"partyType\":\"customer\",\"stateCode\":\"27\"}")

L_P1="[{\"itemId\":\"$G18\",\"quantity\":\"10\",\"rate\":\"450.00\"},{\"itemId\":\"$S18\",\"quantity\":\"1\",\"rate\":\"2000.00\",\"itcEligibility\":\"ineligible\"},{\"itemId\":\"$S18\",\"quantity\":\"1\",\"rate\":\"1000.00\",\"reverseCharge\":true}]"
body() { echo "{\"date\":\"$TODAY\",\"supplierId\":\"$1\",${2:+$2,}\"lines\":${3:-$L_P1}}"; }
vlines() { sql "select g.name, l.debit, l.credit from voucher_lines l join ledgers g on g.id=l.ledger_id where l.voucher_id='$1' order by l.line_no" | tr '\n' ';'; }

echo "--- defaults"
call "$OWNER" "$A" GET /purchase/defaults; check "defaults" 200 .recipient.stateCode 27
echo "      $(echo "$BODY" | jq -c .)"

echo "--- AC1 draft (P1)"
call "$OWNER" "$A" POST /purchase/bills "$(body "$SUP27")"
check "create draft 201" 201 .document.status draft
check "no number" 201 .document.number null
check "taxable P1" 201 .document.totals.taxableTotal 7500.00
check "cgst P1" 201 .document.totals.cgstTotal 675.00
check "sgst P1" 201 .document.totals.sgstTotal 675.00
check "rcm tax P1" 201 .document.totals.rcmTaxTotal 180.00
check "itc P1" 201 .document.totals.itcTotal 990.00
check "itc cgst P1" 201 .document.totals.itcCgst 495.00
check "cost tax P1" 201 .document.totals.costTaxTotal 360.00
check "round-off P1" 201 .document.totals.roundOff 0.00
check "grand P1" 201 .document.totals.grandTotal 8670.00
check "line a unit cost" 201 '.document.lines[0].stockUnitCost' 450.0000
check "only blocking = supplier bill number" 201 '[.document.issues.blocking[].code]|join(",")' PURCHASE_SUPPLIER_BILL_NUMBER_REQUIRED
check "due = bill date + 20" 201 .document.dueDate "$(sql "select ('$TODAY'::date + 20)::text")"
check "approver sees voucherPreview" 201 .document.voucherPreview.balanced true
B1=$(echo "$BODY" | jq -r .document.id); V1=$(echo "$BODY" | jq -r .document.version)
call "$OWNER" "$A" PUT "/purchase/bills/$B1" "$(body "$SUP27" '"supplierBillNumber":"INV-001"' | jq -c ". + {expectedVersion:$V1}")"
check "PUT with bill number clears the blocking issue" 200 '.document.issues.blocking|length' 0
V1=$(echo "$BODY" | jq -r .document.version)
call "$OWNER" "$A" PUT "/purchase/bills/$B1" "$(body "$SUP27" '"supplierBillNumber":"INV-001"' | jq -c ". + {expectedVersion:1}")"; check "stale version -> 409" 409 .error.reason PURCHASE_VERSION_CONFLICT

echo "--- AC2 post"
call "$OWNER" "$A" POST "/purchase/bills/$B1/post" "{\"expectedVersion\":$V1}"; check "post without confirmed -> 400" 400
call "$OWNER" "$A" POST "/purchase/bills/$B1/post" "{\"expectedVersion\":$V1,\"confirmed\":true}"
check "posted" 200 .document.status posted
NUM=$(echo "$BODY" | jq -r .document.number); echo "      number=$NUM"
check "number format PB/<fy>/00001" 200 '.document.number|test("^PB/[0-9-]+/[0-9]{5}$")' true
VID=$(echo "$BODY" | jq -r .document.voucher.id)
echo "      voucher: $(vlines "$VID")"
[ "$(sql "select debit from voucher_lines l join ledgers g on g.id=l.ledger_id where l.voucher_id='$VID' and g.name='Purchase'")" = "7860.00" ] && { PASS=$((PASS+1)); echo "PASS  Dr Purchase 7860.00"; } || { FAIL=$((FAIL+1)); echo "FAIL  Dr Purchase"; }
[ "$(sql "select debit from voucher_lines l join ledgers g on g.id=l.ledger_id where l.voucher_id='$VID' and g.name='Input CGST'")" = "495.00" ] && { PASS=$((PASS+1)); echo "PASS  Dr Input CGST 495.00"; } || { FAIL=$((FAIL+1)); echo "FAIL  Input CGST"; }
[ "$(sql "select debit from voucher_lines l join ledgers g on g.id=l.ledger_id where l.voucher_id='$VID' and g.name='Input SGST'")" = "495.00" ] && { PASS=$((PASS+1)); echo "PASS  Dr Input SGST 495.00"; } || { FAIL=$((FAIL+1)); echo "FAIL  Input SGST"; }
[ "$(sql "select credit from voucher_lines l join ledgers g on g.id=l.ledger_id where l.voucher_id='$VID' and g.name='RCM CGST Payable'")" = "90.00" ] && { PASS=$((PASS+1)); echo "PASS  Cr RCM CGST Payable 90.00"; } || { FAIL=$((FAIL+1)); echo "FAIL  RCM CGST"; }
[ "$(sql "select credit from voucher_lines l join ledgers g on g.id=l.ledger_id where l.voucher_id='$VID' and g.name='RCM SGST Payable'")" = "90.00" ] && { PASS=$((PASS+1)); echo "PASS  Cr RCM SGST Payable 90.00"; } || { FAIL=$((FAIL+1)); echo "FAIL  RCM SGST"; }
[ "$(sql "select credit from voucher_lines l join ledgers g on g.id=l.ledger_id where l.voucher_id='$VID' and g.name like 'T1402 Supplier27%'")" = "8670.00" ] && { PASS=$((PASS+1)); echo "PASS  Cr supplier 8670.00"; } || { FAIL=$((FAIL+1)); echo "FAIL  supplier"; }
echo "      voucher row: $(sql "select voucher_type, status, number, reference, to_char(reference_date,'YYYY-MM-DD'), source_module, source_type from vouchers where id='$VID'")"
echo "      sums: $(sql "select sum(debit), sum(credit) from voucher_lines where voucher_id='$VID'")"
[ "$(sql "select reference from vouchers where id='$VID'")" = "INV-001" ] && { PASS=$((PASS+1)); echo "PASS  voucher reference = supplier bill number"; } || { FAIL=$((FAIL+1)); echo "FAIL  reference"; }
echo "      maker/approver: $(sql "select (select email from users where id=created_by), (select email from users where id=approved_by) from vouchers where id='$VID'")"
echo "      doc created_by/approved_by: $(sql "select (select email from users where id=created_by), (select email from users where id=approved_by) from purchase_documents where id='$B1'")"
call "$OWNER" "$A" POST "/accounting/vouchers/$VID/void" '{"expectedVersion":1,"reason":"try"}'; check "voucher not voidable through accounting" 409 .error.reason ACCOUNTING_VOUCHER_OWNED_BY_SOURCE
call "$OWNER" "$A" GET "/accounting/trial-balance?dateFrom=$TODAY&dateTo=$TODAY"; check "trial balance still balances" 200 .balanced true

echo "--- AC3 stock and P4"
echo "      movements: $(sql "select kind, direction, quantity, unit_cost, (godown_id = (select id from godowns where company_id='$A' and is_default limit 1)) from stock_movements where source_id='$B1'")"
[ "$(sql "select count(*) from stock_movements where source_id='$B1' and kind='purchase_in' and quantity=10 and unit_cost=450")" = "1" ] && { PASS=$((PASS+1)); echo "PASS  one purchase_in 10 @ 450.0000, services none ($(sql "select count(*) from stock_movements where source_id='$B1'") movement)"; } || { FAIL=$((FAIL+1)); echo "FAIL  stock"; }
call "$OWNER" "$A" POST /purchase/bills "$(body "$SUP27" '"pricesIncludeTax":true,"supplierBillNumber":"P4-1"' "[{\"itemId\":\"$G18\",\"quantity\":\"1\",\"rate\":\"118.00\",\"itcEligibility\":\"ineligible\"}]")"
check "P4 grand" 201 .document.totals.grandTotal 118.00
check "P4 unit cost 118" 201 '.document.lines[0].stockUnitCost' 118.0000
P4=$(echo "$BODY" | jq -r .document.id); P4V=$(echo "$BODY" | jq -r .document.version)
call "$OWNER" "$A" POST "/purchase/bills/$P4/post" "{\"expectedVersion\":$P4V,\"confirmed\":true}"; check "P4 posts" 200 .document.status posted
echo "      P4 voucher: $(vlines "$(echo "$BODY" | jq -r .document.voucher.id)")"
echo "      P4 movement: $(sql "select quantity, unit_cost from stock_movements where source_id='$P4'")"

echo "--- AC4 P2 (IGST, round-off) and POS 99"
call "$OWNER" "$A" POST /purchase/bills "$(body "$SUP29" '"supplierBillNumber":"P2-1"' "[{\"itemId\":\"$G12\",\"quantity\":\"3\",\"rate\":\"333.33\"}]")"
check "P2 igst" 201 .document.totals.igstTotal 120.00
check "P2 round-off" 201 .document.totals.roundOff 0.01
check "P2 grand" 201 .document.totals.grandTotal 1120.00
check "P2 regime inter" 201 .document.taxRegime inter
P2=$(echo "$BODY" | jq -r .document.id); P2V=$(echo "$BODY" | jq -r .document.version)
call "$OWNER" "$A" POST "/purchase/bills/$P2/post" "{\"expectedVersion\":$P2V,\"confirmed\":true}"; check "P2 posts" 200 .document.status posted
echo "      P2 voucher: $(vlines "$(echo "$BODY" | jq -r .document.voucher.id)")"
call "$OWNER" "$A" POST /purchase/bills "$(body "$SUP27" '"placeOfSupply":"99"')"; check "POS 99 -> 422" 422 .error.reason PURCHASE_PLACE_OF_SUPPLY_INVALID

echo "--- AC5 unregistered supplier (P3)"
L_P3="[{\"itemId\":\"$G18\",\"quantity\":\"2\",\"rate\":\"500.00\"},{\"itemId\":\"$S5\",\"quantity\":\"1\",\"rate\":\"300.00\",\"reverseCharge\":true}]"
call "$OWNER" "$A" POST /purchase/bills "$(body "$SUPUN" '"supplierBillNumber":"P3-1"' "$L_P3")"
check "P3 (a) applied rate 0" 201 '.document.lines[0].taxRate.appliedRate' 0.00
check "P3 (a) no tax" 201 '.document.lines[0].cgstAmount' 0.00
check "P3 (b) cgst 7.50" 201 '.document.lines[1].cgstAmount' 7.50
check "P3 rcm total 15.00" 201 .document.totals.rcmTaxTotal 15.00
check "P3 itc 15.00" 201 .document.totals.itcTotal 15.00
check "P3 grand 1300" 201 .document.totals.grandTotal 1300.00
check "P3 unit cost 500" 201 '.document.lines[0].stockUnitCost' 500.0000
P3=$(echo "$BODY" | jq -r .document.id); P3V=$(echo "$BODY" | jq -r .document.version)
call "$OWNER" "$A" POST "/purchase/bills/$P3/post" "{\"expectedVersion\":$P3V,\"confirmed\":true}"; check "P3 posts" 200 .document.status posted
echo "      P3 voucher: $(vlines "$(echo "$BODY" | jq -r .document.voucher.id)")"

echo "--- AC6 company without GSTIN"
sql "update companies set gstin=null where id='$A'"
call "$OWNER" "$A" POST /purchase/bills "$(body "$SUP27" '"supplierBillNumber":"NG-RCM"')"; NG=$(echo "$BODY" | jq -r .document.id); NGV=$(echo "$BODY" | jq -r .document.version)
check "save works without company GSTIN" 201 .document.status draft
check "draft carries RCM blocking issue" 201 '[.document.issues.blocking[].code]|index("PURCHASE_RCM_REQUIRES_GSTIN")!=null' true
call "$OWNER" "$A" POST "/purchase/bills/$NG/post" "{\"expectedVersion\":$NGV,\"confirmed\":true}"; check "RCM post refused" 409 .error.reason PURCHASE_RCM_REQUIRES_GSTIN
call "$OWNER" "$A" POST /purchase/bills "$(body "$SUP27" '"supplierBillNumber":"NG-OK"' "[{\"itemId\":\"$G18\",\"quantity\":\"1\",\"rate\":\"1000.00\"}]")"
check "no ITC without recipient GSTIN" 201 .document.totals.itcTotal 0.00
check "cost tax 180" 201 .document.totals.costTaxTotal 180.00
NGOK=$(echo "$BODY" | jq -r .document.id); NGOKV=$(echo "$BODY" | jq -r .document.version)
call "$OWNER" "$A" POST "/purchase/bills/$NGOK/post" "{\"expectedVersion\":$NGOKV,\"confirmed\":true}"; check "non-RCM eligible posts" 200 .document.status posted
echo "      voucher: $(vlines "$(echo "$BODY" | jq -r .document.voucher.id)")"
check "no Input lines" 200 '.document.voucherPreview' null
[ "$(sql "select count(*) from voucher_lines l join ledgers g on g.id=l.ledger_id where l.voucher_id='$(echo "$BODY" | jq -r .document.voucher.id)' and g.name like 'Input%'")" = "0" ] && { PASS=$((PASS+1)); echo "PASS  no Input lines in the voucher"; } || { FAIL=$((FAIL+1)); echo "FAIL  Input lines present"; }
sql "update companies set gstin='$GSTIN' where id='$A'"
call "$OWNER" "$A" POST "/purchase/bills/$NG/discard" "{\"expectedVersion\":$NGV}"; check "discard the RCM draft" 200 .document.status discarded

echo "--- AC7 duplicate supplier bill"
L1="[{\"itemId\":\"$G18\",\"quantity\":\"1\",\"rate\":\"100.00\"}]"
call "$OWNER" "$A" POST /purchase/bills "$(body "$SUPDUP" '"supplierBillNumber":"INV-001"' "$L1")"; D1=$(echo "$BODY" | jq -r .document.id); D1V=$(echo "$BODY" | jq -r .document.version)
call "$OWNER" "$A" POST "/purchase/bills/$D1/post" "{\"expectedVersion\":$D1V,\"confirmed\":true}"; check "first INV-001 posts" 200 .document.status posted; D1NUM=$(echo "$BODY" | jq -r .document.number)
call "$OWNER" "$A" POST /purchase/bills "$(body "$SUPDUP" '"supplierBillNumber":" inv-001 "' "$L1")"
check "draft warns duplicate" 201 '[.document.issues.warnings[].code]|index("PURCHASE_SUPPLIER_BILL_DUPLICATE")!=null' true
check "warning params number" 201 '.document.issues.warnings[]|select(.code=="PURCHASE_SUPPLIER_BILL_DUPLICATE")|.params.number' "$D1NUM"
D2=$(echo "$BODY" | jq -r .document.id); D2V=$(echo "$BODY" | jq -r .document.version)
call "$OWNER" "$A" POST "/purchase/bills/$D2/post" "{\"expectedVersion\":$D2V,\"confirmed\":true}"; check "second INV-001 -> 409" 409 .error.reason PURCHASE_SUPPLIER_BILL_DUPLICATE
check "409 params carry the number" 409 .error.params.number "$D1NUM"
call "$OWNER" "$A" POST /purchase/bills "$(body "$SUPDUP2" '"supplierBillNumber":"INV-001"' "$L1")"; D3=$(echo "$BODY" | jq -r .document.id); D3V=$(echo "$BODY" | jq -r .document.version)
check "other supplier: no duplicate warning" 201 '[.document.issues.warnings[].code]|index("PURCHASE_SUPPLIER_BILL_DUPLICATE")' null
call "$OWNER" "$A" POST "/purchase/bills/$D3/post" "{\"expectedVersion\":$D3V,\"confirmed\":true}"; check "same number for another supplier posts" 200 .document.status posted
call "$OWNER" "$A" POST "/purchase/bills/$D1/void" "{\"expectedVersion\":$(echo "$(call "$OWNER" "$A" GET "/purchase/bills/$D1"; echo "$BODY")" | jq -r .version),\"reason\":\"duplicate entry\"}"; check "void the first" 200 .document.status voided
call "$OWNER" "$A" GET "/purchase/bills/$D2"; D2V=$(echo "$BODY" | jq -r .version)
call "$OWNER" "$A" POST "/purchase/bills/$D2/post" "{\"expectedVersion\":$D2V,\"confirmed\":true}"; check "after the void the second posts" 200 .document.status posted

echo "--- AC7 race: two concurrent posts of the same supplier bill"
SUPRACE=$(party "{\"name\":\"T1402 RaceSupplier $RANDOM\",\"partyType\":\"supplier\",\"stateCode\":\"27\",\"gstin\":\"27AAPFU0939F1ZV\"}")
call "$OWNER" "$A" POST /purchase/bills "$(body "$SUPRACE" '"supplierBillNumber":"RACE-1"' "$L1")"; R1=$(echo "$BODY" | jq -r .document.id)
call "$OWNER" "$A" POST /purchase/bills "$(body "$SUPRACE" '"supplierBillNumber":"race-1"' "$L1")"; R2=$(echo "$BODY" | jq -r .document.id)
NB=$(sql "select next_value from number_series where company_id='$A' and series_key='purchase.bill' limit 1")
for r in $R1 $R2; do curl -s -o /tmp/t1402/race-$r.json -w "%{http_code}\n" -X POST "$API/purchase/bills/$r/post" -H "authorization: Bearer $OWNER" -H "x-company-id: $A" -H 'content-type: application/json' -d '{"expectedVersion":1,"confirmed":true}' > /tmp/t1402/race-$r.code & done; wait
CODES=$(cat /tmp/t1402/race-$R1.code /tmp/t1402/race-$R2.code | sort | tr '\n' ' '); echo "      codes: $CODES"
[ "$CODES" = "200 409 " ] && { PASS=$((PASS+1)); echo "PASS  one 200, one 409"; } || { FAIL=$((FAIL+1)); echo "FAIL  race codes $CODES"; }
echo "      loser: $(cat /tmp/t1402/race-$R1.json /tmp/t1402/race-$R2.json | jq -c 'select(.error)|.error|{reason,params}')"
echo "      posted for supplier: $(sql "select count(*) from purchase_documents where supplier_id='$SUPRACE' and status='posted'"); series next_value $NB -> $(sql "select next_value from number_series where company_id='$A' and series_key='purchase.bill' limit 1")"

echo "--- AC8 total mismatch"
call "$OWNER" "$A" POST /purchase/bills "$(body "$SUP27" '"supplierBillNumber":"MM-1","supplierBillTotal":"8671.00"')"
check "mismatch warning" 201 '.document.issues.warnings[]|select(.code=="PURCHASE_TOTAL_MISMATCH")|.params.expected' 8671.00
check "mismatch computed" 201 '.document.issues.warnings[]|select(.code=="PURCHASE_TOTAL_MISMATCH")|.params.computed' 8670.00
MM=$(echo "$BODY" | jq -r .document.id); MMV=$(echo "$BODY" | jq -r .document.version)
call "$OWNER" "$A" POST "/purchase/bills/$MM/post" "{\"expectedVersion\":$MMV,\"confirmed\":true}"; check "posting still succeeds" 200 .document.status posted
check "post response carries the warning" 200 '[.warnings[].code]|index("PURCHASE_TOTAL_MISMATCH")!=null' true

echo "--- AC9 locked period"
call "$OWNER" "$A" POST /purchase/bills "$(body "$SUP27" '"supplierBillNumber":"LK-1"' "$L1")"; LK=$(echo "$BODY" | jq -r .document.id); LKV=$(echo "$BODY" | jq -r .document.version)
sql "update accounting_settings set locked_through='$TODAY' where company_id='$A'"
BV=$(sql "select count(*) from vouchers where company_id='$A'"); BM=$(sql "select count(*) from stock_movements where company_id='$A'"); BN=$(sql "select next_value from number_series where company_id='$A' and series_key='purchase.bill' limit 1")
call "$OWNER" "$A" POST "/purchase/bills/$LK/post" "{\"expectedVersion\":$LKV,\"confirmed\":true}"; check "locked period -> ACCOUNTING_PERIOD_LOCKED" 409 .error.reason ACCOUNTING_PERIOD_LOCKED
echo "      vouchers $BV -> $(sql "select count(*) from vouchers where company_id='$A'"); movements $BM -> $(sql "select count(*) from stock_movements where company_id='$A'"); next_value $BN -> $(sql "select next_value from number_series where company_id='$A' and series_key='purchase.bill' limit 1")"
[ "$BV $BM $BN" = "$(sql "select count(*) from vouchers where company_id='$A'") $(sql "select count(*) from stock_movements where company_id='$A'") $(sql "select next_value from number_series where company_id='$A' and series_key='purchase.bill' limit 1")" ] && { PASS=$((PASS+1)); echo "PASS  nothing written"; } || { FAIL=$((FAIL+1)); echo "FAIL  something was written"; }
sql "update accounting_settings set locked_through=null where company_id='$A'"
call "$OWNER" "$A" POST "/purchase/bills/$LK/discard" "{\"expectedVersion\":$LKV}"; check "discard the draft" 200 .document.status discarded

echo "--- AC10 void"
call "$OWNER" "$A" POST "/purchase/bills/$B1/void" '{"expectedVersion":99,"reason":"x"}'; check "stale version -> 409" 409 .error.reason PURCHASE_VERSION_CONFLICT
call "$OWNER" "$A" GET "/purchase/bills/$B1"; PV=$(echo "$BODY" | jq -r .version)
QOH_BEFORE=$(sql "select coalesce(sum(case direction when 'out' then -quantity else quantity end),0) from stock_movements where company_id='$A' and item_id='$G18' and voided_at is null")
call "$OWNER" "$A" POST "/purchase/bills/$B1/void" "{\"expectedVersion\":$PV,\"reason\":\"Supplier cancelled\"}"
check "void" 200 .document.status voided
check "number kept" 200 .document.number "$NUM"
check "void reason kept" 200 .document.voidReason "Supplier cancelled"
echo "      voucher: $(sql "select status from vouchers where id='$VID'"); live movements of bill: $(sql "select count(*) from stock_movements where source_id='$B1' and voided_at is null"); on hand $QOH_BEFORE -> $(sql "select coalesce(sum(case direction when 'out' then -quantity else quantity end),0) from stock_movements where company_id='$A' and item_id='$G18' and voided_at is null")"
call "$OWNER" "$A" POST "/purchase/bills/$B1/void" "{\"expectedVersion\":$PV,\"reason\":\"again\"}"; check "void again -> 409" 409 .error.reason PURCHASE_DOCUMENT_STATE_INVALID
call "$OWNER" "$A" PUT "/purchase/bills/$B1" "$(body "$SUP27" '"supplierBillNumber":"INV-001"' | jq -c ". + {expectedVersion:$PV}")"; check "a posted/voided bill is not editable" 409 .error.reason PURCHASE_DOCUMENT_STATE_INVALID

echo "--- AC11 RBAC and practice"
call "$SALES" "$A" GET /purchase/defaults; check "sales user: defaults 403" 403 .error.reason RBAC_PERMISSION_MISSING
call "$SALES" "$A" GET /purchase/bills; check "sales user: list 403" 403
call "$SALES" "$A" GET "/purchase/bills/$B1"; check "sales user: detail 403" 403
call "$SALES" "$A" POST /purchase/bills "$(body "$SUP27")"; check "sales user: create 403" 403
call "$SALES" "$A" PUT "/purchase/bills/$B1" '{}'; check "sales user: update 403" 403
call "$SALES" "$A" POST "/purchase/bills/$B1/post" '{"expectedVersion":1,"confirmed":true}'; check "sales user: post 403" 403
call "$SALES" "$A" POST "/purchase/bills/$B1/discard" '{"expectedVersion":1}'; check "sales user: discard 403" 403
call "$SALES" "$A" POST "/purchase/bills/$B1/void" '{"expectedVersion":1,"reason":"x"}'; check "sales user: void 403" 403
call "$DEO" "$A" POST /purchase/bills "$(body "$SUP27" '"supplierBillNumber":"DEO-1"' "$L1")"; check "data-entry creates a draft" 201 .document.status draft
check "voucherPreview null for the operator" 201 .document.voucherPreview null
DE=$(echo "$BODY" | jq -r .document.id); DEV=$(echo "$BODY" | jq -r .document.version)
call "$DEO" "$A" PUT "/purchase/bills/$DE" "$(body "$SUP27" '"supplierBillNumber":"DEO-1","notes":"edited"' "$L1" | jq -c ". + {expectedVersion:$DEV}")"; check "data-entry edits" 200 .document.notes edited
call "$DEO" "$A" POST /purchase/bills "$(body "$SUP27" '"post":true,"confirmed":true' "$L1")"; check "post:true -> 403 purchase.approve" 403 .error.params.permission purchase.approve
call "$OWNER" "$A" GET "/purchase/bills/$P4"; echo "      sale-side leak check: $(echo "$BODY" | jq -c '[paths(scalars)|map(tostring)|join(".")|select(test("margin|valuation|salePrice|saleRate";"i"))]')"
check "no margin/valuation/sale rate in detail" 200 '[paths(scalars)|map(tostring)|join(".")|select(test("margin|valuation|salePrice|saleRate";"i"))]|length' 0
sql "update company_settings set review_policy='auto' where company_id='$A'"
call "$OWNER" "$A" POST /purchase/bills "$(body "$SUP27" '"post":true,"confirmed":true,"supplierBillNumber":"PR-1"' "$L1")"; check "owner direct post -> 403 practice" 403 .error.reason REVIEW_SUBMISSION_REQUIRED
check "policy practice" 403 .error.params.policy practice
call "$OWNER" "$A" POST /purchase/bills "$(body "$SUP27" '"supplierBillNumber":"PR-2"' "$L1")"; PR=$(echo "$BODY" | jq -r .document.id); PRV=$(echo "$BODY" | jq -r .document.version)
call "$OWNER" "$A" POST "/purchase/bills/$PR/post" "{\"expectedVersion\":$PRV,\"confirmed\":true}"; check "owner post endpoint -> 403 practice" 403 .error.reason REVIEW_SUBMISSION_REQUIRED
call "$CAMGR" "$A" POST "/purchase/bills/$PR/post" "{\"expectedVersion\":$PRV,\"confirmed\":true}"; check "ca-manager (via the firm) posts directly" 200 .document.status posted
echo "      voucher maker/approver: $(sql "select (select email from users where id=created_by), (select email from users where id=approved_by) from vouchers where source_id='$PR'")"
call "$OWNER" "$A" POST "/purchase/bills/$PR/void" '{"expectedVersion":99,"reason":"x"}'; check "owner void in practice company -> 403" 403 .error.reason REVIEW_PRACTICE_CONTROLLED
sql "update company_settings set review_policy='none' where company_id='$A'"

echo "--- AC12 idempotency"
KEY="t1402-$RANDOM-$RANDOM-key"
call "$OWNER" "$A" POST /purchase/bills "$(body "$SUP27" '"supplierBillNumber":"IDEM-1"' "$L1")" "Idempotency-Key: $KEY"; check "first call 201" 201 .document.status draft; ID1=$(echo "$BODY" | jq -r .document.id)
call "$OWNER" "$A" POST /purchase/bills "$(body "$SUP27" '"supplierBillNumber":"IDEM-1"' "$L1")" "Idempotency-Key: $KEY"; check "replay 200" 200 .document.id "$ID1"
call "$OWNER" "$A" POST /purchase/bills "$(body "$SUP27" '"supplierBillNumber":"IDEM-1","notes":"different"' "$L1")" "Idempotency-Key: $KEY"; check "same key other body -> 409" 409 .error.reason PURCHASE_IDEMPOTENCY_MISMATCH

echo "--- AC13 party guard"
call "$OWNER" "$A" PATCH "/masters/parties/$SUP27" '{"partyType":"customer"}'; check "supplier with bills -> customer refused" 409 .error.reason PURCHASE_PARTY_HAS_DOCUMENTS
call "$OWNER" "$A" PATCH "/masters/parties/$SUP27" '{"partyType":"both"}'; check "-> both is fine" 200

echo "--- validations, list and filters"
call "$OWNER" "$A" POST /purchase/bills "$(body "$CUSTONLY" '' "$L1")"; check "customer-only party -> 422" 422 .error.reason PURCHASE_SUPPLIER_INVALID
call "$OWNER" "$A" POST /purchase/bills "$(body "$SUP27" '' "[{\"itemId\":\"$NORATE\",\"quantity\":\"1\",\"rate\":\"10\"}]")"; check "item without rate -> 422" 422 .error.reason PURCHASE_TAX_RATE_REQUIRED
call "$OWNER" "$A" POST /purchase/bills "$(body "$SUP27" '"supplierBillDate":"2999-01-01"' "$L1")"; check "supplier bill date after bill date -> 422" 422 .error.reason PURCHASE_SUPPLIER_BILL_DATE_INVALID
call "$OWNER" "$A" POST /purchase/bills "$(body "$SUP27" '"company_id":"x"' "$L1")"; check "unknown body key -> 400" 400
call "$OWNER" "$A" GET "/purchase/bills?status=posted&sort=grandTotal&order=asc&pageSize=5"; check "list posted" 200 '[.data[].status]|unique|join(",")' posted
call "$OWNER" "$A" GET "/purchase/bills?search=INV-001&pageSize=5"; check "search by supplier bill number" 200 '(.data|length) > 0' true
call "$OWNER" "$A" GET "/purchase/bills?search=T1402&pageSize=2"; check "search by supplier name" 200 '.data|length' 2
call "$OWNER" "$A" GET "/purchase/bills?reviewState=submitted"; check "review state filter" 200 '.data|length' 0
call "$OWNER" "$A" GET "/purchase/bills?overdue=true"; check "overdue filter ok" 200
call "$OWNER" "$A" GET "/purchase/bills?supplierId=$SUP29"; check "supplier filter" 200 '.data|length' 1
CB=$(sql "select id from companies where id<>'$A' and name<>'Demo CA Firm' limit 1")
[ -n "$CB" ] && { call "$OWNER" "$CB" GET "/purchase/bills/$B1"; echo "      other company: [$CODE] $(echo "$BODY" | jq -c .error.reason)"; }
call "$OWNER" "$A" GET "/purchase/bills/00000000-0000-0000-0000-000000000000"; check "unknown id -> 404" 404 .error.reason PURCHASE_DOCUMENT_NOT_FOUND
echo "      audit: $(sql "select action, count(*) from audit_log where entity_type='purchase_document' group by 1 order by 1" | tr '\n' ';')"
echo "      trial balance: $(curl -s "$API/accounting/trial-balance?dateFrom=$TODAY&dateTo=$TODAY" -H "authorization: Bearer $OWNER" -H "x-company-id: $A" | jq -c '{balanced}')"

echo; echo "passed=$PASS failed=$FAIL"; [ $FAIL = 0 ]
