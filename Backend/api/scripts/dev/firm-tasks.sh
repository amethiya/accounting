#!/usr/bin/env bash
# T-2601 / T-2602 / T-2603 live check (not a test suite, not shipped).
#   API=http://127.0.0.1:3000/api/v1 DB=postgresql://books@127.0.0.1:5433/bookserp bash scripts/dev/firm-tasks.sh
# Needs a migrated, seeded scratch stack plus curl, jq, psql. Clears the demo firm's tasks and rules first, and leaves its own behind.
set -uo pipefail
API=${API:?set API}; DB=${DB:?set DB}; PW='Demo@12345'; PASS=0; FAIL=0
sql() { psql "$DB" -Atq -c "$1"; }
cid() { sql "select id from companies where name='Demo Company $1'"; }
uid() { sql "select id from users where email ilike 'demo-$1@demo.booksERP.test'"; }
login() { curl -s -X POST "$API/auth/login" -H 'content-type: application/json' -d "{\"email\":\"demo-$1@demo.booksERP.test\",\"password\":\"$PW\"}" | jq -r .accessToken; }
FIRM=$(sql "select scope_id from user_role_assignments where user_id='$(uid ca-manager)' and scope_type='ca_firm'")
FIRM2=$(sql "select scope_id from user_role_assignments where user_id='$(uid ca2-owner)' and scope_type='ca_firm'")
A=$(cid A); B=$(cid B); E=$(cid E)
day() { sql "select ((now() at time zone 'Asia/Kolkata')::date + ($1))::text"; }
TODAY=$(day 0)
sql "delete from firm_tasks; delete from firm_task_rule_clients; delete from firm_task_rules"
OWNER=$(login ca-owner); MGR=$(login ca-manager); STAFF=$(login ca-staff); ART=$(login article-intern); OTHER=$(login ca2-owner); CLIENT=$(login business-owner)
call() { local out; out=$(curl -s -w '\n%{http_code}' -X "$2" "$API/practice/tasks$3" -H "authorization: Bearer $1" -H "${HDR:-x-scope: ca_firm:$FIRM}" ${4:+-H 'content-type: application/json' -d "$4"}); CODE=${out##*$'\n'}; BODY=${out%$'\n'*}; }
j() { echo "$BODY" | jq -r "$1"; }
check() { local ok=1; [ "$CODE" = "$2" ] || ok=0
  if [ -n "${3:-}" ]; then [ "$(j "$3")" = "$4" ] || ok=0; fi
  if [ $ok = 1 ]; then PASS=$((PASS+1)); echo "PASS  $1  [$CODE]"; else FAIL=$((FAIL+1)); echo "FAIL  $1  [$CODE] ${3:-} expected ${4:-} :: $(echo "$BODY" | head -c 400)"; fi; }
eq() { if [ "$2" = "$3" ]; then PASS=$((PASS+1)); echo "PASS  $1"; else FAIL=$((FAIL+1)); echo "FAIL  $1: got $2, expected $3"; fi; }
R='.error.reason // .error.details.reason'

echo "--- tasks: create, assign, status"
call "$MGR" POST "" "{\"title\":\"Collect bank papers\",\"companyId\":\"$A\",\"dueOn\":\"$(day 3)\",\"assigneeId\":\"$(uid ca-staff)\",\"priority\":\"high\"}"; check "manager gives work to staff" 201 .assignee.id "$(uid ca-staff)"; T1=$(j .id)
check "first task number" 201 .ref T-1
call "$MGR" POST "" "{\"title\":\"For B\",\"companyId\":\"$B\",\"assigneeId\":\"$(uid ca-staff)\"}"; check "staff not on client B refused" 422 "$R" TASK_ASSIGNEE_INVALID
call "$MGR" POST "" "{\"title\":\"Client left\",\"companyId\":\"$E\"}"; check "client that revoked access refused" 422 "$R" TASK_CLIENT_INVALID
call "$MGR" POST "" "{\"title\":\"Late already\",\"dueOn\":\"$(day -1)\"}"; check "past due date refused" 422 "$R" TASK_DUE_DATE_PAST
call "$MGR" POST "" "{\"title\":\"Bad date\",\"dueOn\":\"2026-02-31\"}"; check "impossible date refused" 400
call "$MGR" POST "" "{\"title\":\"B papers\",\"companyId\":\"$B\"}"; check "unassigned task for B" 201 .assignee null; TB=$(j .id)
call "$STAFF" POST "" "{\"title\":\"Push to manager\",\"companyId\":\"$A\",\"assigneeId\":\"$(uid ca-manager)\"}"; check "staff cannot give work to others" 403 "$R" TASK_ASSIGN_NOT_ALLOWED
call "$STAFF" GET "/$TB"; check "staff cannot see client B's task" 404 "$R" TASK_NOT_FOUND
call "$STAFF" PUT "/$T1" '{"status":"in_progress","expectedVersion":1}'; check "staff starts own task" 200 .status in_progress
call "$STAFF" PUT "/$T1" '{"title":"Renamed","expectedVersion":2}'; check "staff cannot rename manager's task" 403 "$R" TASK_NOT_ALLOWED
call "$ART" PUT "/$T1" '{"status":"done","expectedVersion":2}'; check "colleague cannot finish it" 403 "$R" TASK_NOT_ALLOWED
call "$MGR" PUT "/$T1" '{"status":"done","expectedVersion":1}'; check "stale version refused" 409 "$R" TASK_VERSION_CONFLICT
call "$STAFF" PUT "/$T1" '{"status":"done","expectedVersion":2}'; check "staff finishes" 200 '.completedAt != null' true
call "$STAFF" PUT "/$T1" '{"status":"pending","expectedVersion":3}'; check "reopen clears finish time" 200 .completedAt null
call "$STAFF" DELETE "/$T1"; check "staff cannot delete" 403
call "$MGR" POST "" "{\"title\":\"Open to anyone\",\"companyId\":\"$A\"}"; T3=$(j .id)
call "$STAFF" PUT "/$T3" "{\"assigneeId\":\"$(uid ca-staff)\",\"status\":\"in_progress\",\"expectedVersion\":1}"; check "staff takes an unassigned task" 200 .assignee.id "$(uid ca-staff)"
call "$ART" PUT "/$T3" "{\"assigneeId\":\"$(uid article-intern)\",\"expectedVersion\":2}"; check "cannot take a colleague's task" 403 "$R" TASK_ASSIGN_NOT_ALLOWED
call "$OWNER" POST "" '{"title":"Renew firm licence"}'; check "firm's own work" 201 .company null; TF=$(j .id)
call "$MGR" GET "/$TF"; check "firm's own work hidden from others" 404
call "$OWNER" GET "?search=licence"; check "search" 200 .total 1
call "$OWNER" GET "?assignee=none"; check "unassigned filter" 200 .total 2
call "$OWNER" GET "?due=soon"; check "due soon filter" 200 .total 1

echo "--- isolation"
call "$CLIENT" GET ""; check "client user refused in firm scope" 403
HDR="x-company-id: $A" call "$CLIENT" GET ""; check "client company scope refused" 403
HDR="x-scope: ca_firm:$FIRM2" call "$OTHER" GET ""; check "other firm sees nothing" 200 .total 0
HDR="x-scope: ca_firm:$FIRM2" call "$OTHER" GET "/$T1"; check "other firm cannot open a task" 404
HDR="x-scope: ca_firm:$FIRM2" call "$OTHER" POST "" "{\"title\":\"Not mine\",\"companyId\":\"$B\"}"; check "other firm cannot use our client" 422
eq "RLS: a company session reads no tasks" "$(psql "${DB/books@/books_app:books_app@}" -Atq -c "begin; select set_config('app.scope_type','company',true), set_config('app.company_id','$A',true); select count(*) from firm_tasks; commit" | tail -1)" 0

echo "--- repeating work"
rule() { echo "{\"title\":\"$1\",\"priority\":\"normal\",\"frequency\":\"monthly\",\"dueDay\":$2,\"dueMonthOffset\":1,\"leadDays\":$3,\"appliesTo\":\"$4\",\"assignTo\":\"$5\"${6:-}}"; }
ACTIVE=$(sql "select count(*) from ca_firm_clients where ca_firm_id='$FIRM' and status='active'")
GST=$(sql "select count(*) from ca_firm_clients e join companies c on c.id=e.company_id where e.ca_firm_id='$FIRM' and e.status='active' and c.gstin is not null")
call "$OWNER" GET /rules; check "suggested due day from GST rules" 200 '.suggestions[]|select(.key=="gstr1_monthly")|.dueDay' 11
call "$MGR" GET /rules; check "manager cannot manage repeating work" 403 "$R" TASK_RULE_NOT_ALLOWED
call "$STAFF" POST /rules "$(rule X 11 30 all none)"; check "staff cannot either" 403
call "$OWNER" POST /rules "$(rule GSTR-1 11 30 all client_staff)"; check "rule for every client" 201 .created "$ACTIVE"; RID=$(j .rule.id)
eq "due on the 11th" "$(sql "select distinct extract(day from due_on) from firm_tasks where rule_id='$RID'")" 11
eq "client with one manager is assigned" "$(sql "select u.email from firm_tasks t join users u on u.id=t.assignee_id where rule_id='$RID' and company_id='$B'" | tr A-Z a-z)" "demo-ca-manager@demo.bookserp.test"
eq "client with several staff is unassigned" "$(sql "select count(*) from firm_tasks where rule_id='$RID' and company_id='$A' and assignee_id is null")" 1
call "$OWNER" PUT "/rules/$RID" "$(rule GSTR-1 11 30 all client_staff ',"expectedVersion":1')"; check "saving again creates no duplicates" 200 .created 0
call "$OWNER" PUT "/rules/$RID" "$(rule GSTR-1 11 30 all client_staff ',"expectedVersion":1')"; check "stale rule refused" 409
GT=$(sql "select id from firm_tasks where rule_id='$RID' and company_id='$B'"); call "$OWNER" DELETE "/$GT"; check "delete a generated task" 204
call "$OWNER" PUT "/rules/$RID" "$(rule GSTR-1 11 30 all client_staff ',"expectedVersion":2')"; check "deleted task does not come back" 200 .created 0
call "$OWNER" POST /rules "$(rule 'GST only' 20 30 gst none)"; check "GST clients only" 201 .created "$GST"
call "$OWNER" POST /rules "$(rule Chosen 25 60 selected none ",\"companyIds\":[\"$B\"]")"; check "chosen clients" 201 .rule.clientCount 1; RC=$(j .rule.id)
call "$OWNER" POST /rules "$(rule Chosen 25 60 selected none ",\"companyIds\":[\"$E\"]")"; check "former client refused" 422 "$R" TASK_CLIENT_INVALID
call "$OWNER" POST /rules "$(rule Nobody 25 60 selected none)"; check "chosen without clients refused" 400
call "$OWNER" POST /rules "$(rule Person 28 60 all person ",\"assigneeId\":\"$(uid ca-staff)\"")"; check "named person" 201; RP=$(j .rule.id)
eq "named person gets only clients they can reach" "$(sql "select count(distinct company_id) from firm_tasks where rule_id='$RP' and assignee_id is not null")" 1
call "$OWNER" DELETE "/rules/$RC"; check "stop a rule" 204
eq "its tasks stay" "$(sql "select count(*) > 0 from firm_tasks where rule_id='$RC' and deleted_at is null")" t

echo "--- every client"
call "$OWNER" GET /clients; check "one row per client" 200 .total "$ACTIVE"
check "totals" 200 .totals.clients "$ACTIVE"
sql "update firm_tasks set due_on = '$(day -2)' where id='$TB'"
call "$OWNER" GET /clients; check "overdue client first" 200 '.data[0].company.name' 'Demo Company B'
check "its next deadline is the late one" 200 '.data[0].next.id' "$TB"
call "$OWNER" GET "/clients?show=overdue"; check "overdue filter" 200 .total 1
call "$STAFF" GET /clients; check "staff see only their clients" 200 .total 1
call "$OWNER" GET /summary; check "summary overdue" 200 .overdue 1
check "owner may manage repeating work" 200 .can.manageRepeating true
call "$MGR" GET /summary; check "manager may assign, not repeat" 200 '[.can.assign,.can.manageRepeating]|tostring' '[true,false]'
call "$MGR" GET "/people?companyId=$B"; check "people for client B exclude staff" 200 "[.people[].id]|index(\"$(uid ca-staff)\")" null
call "$STAFF" GET /people; check "staff see only themselves" 200 '.people|length' 1
eq "changes are in the audit log" "$(sql "select count(*) > 10 from audit_log where action like 'firm_task.%' and scope_id='$FIRM'")" t
echo "PASS=$PASS FAIL=$FAIL"; [ $FAIL = 0 ]
