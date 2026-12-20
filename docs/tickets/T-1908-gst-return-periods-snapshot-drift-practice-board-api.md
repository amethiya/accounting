# T-1908: GST return periods: mark prepared / filed with a snapshot, changes after filing (drift), and the practice GST status board

**Module:** M12 GST working data · **Build step:** 19
**Depends on:** **T-1902 merged** (`buildGstr1Working`), **T-1907 merged** (`buildGstr3bWorking`). T-0601 (`via`, engagements), T-1101 (firm guard, staff rule `hasFirmWideReach`), T-1803 (firm-scope list precedent). **Migration number = next free at build time.**
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Files (owned):** `Backend/api/src/db/migrations/00NN_gst_return_periods.sql` + `.down.sql`; `db/schema/gst.ts` (additive); `modules/gst/{gst.periods.routes,gst.periods.controller,gst.periods.service,gst.periods.repository,gst.periods.snapshot,gst.practice.routes,gst.practice.controller,gst.practice.service,gst.practice.repository}.ts`; `gst.routes.ts` and `app.ts` (additive registration of the practice plugin under `/practice/gst`); `packages/shared/src/gst/returns/periods.ts` (+ export). **Shared, additive only:** error reasons, error catalog, audit contract, `errors.json` en + hi both portals.
**Followed by:** T-1909 (stores the set-off voucher on the period row), T-1914 and T-1915 (web).
**PO defaults this ticket builds on:** Q-EXCL-01 A (filing happens on the GST portal; we only record that it happened), Q-ROLE-08 A (Article submits only — holds no `gst.*`), HANDOFF §5.3. **BIG, built on recommendation:** **Q-GST-17** (marking filed stores a snapshot; later changes are shown as drift; the books are not locked automatically; no amendment tables in v1). This ticket adds Q-GST-17 to `docs/big-decisions.md`. Medium: **Q-GST-27 A** (practice status board), **Q-GST-28 A** (marking filed needs `gst.approve`).

> **Tests are paused.** Verification is lint, typecheck, build, `i18n:check`, and the live checks below.

## Goal

Let the firm record where each client's return stands (prepared, filed on the portal, with the ARN), keep exactly what was filed, warn loudly when someone later changes a document in a filed period, and give a firm managing hundreds of clients one board showing whose GSTR-1 and GSTR-3B are pending this month.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Table `gst_return_periods`** (one row per company, return type, period; created on first transition): `status` `open`·`prepared`·`filed` (absence of a row also means `open`), `snapshot` jsonb (D2), `snapshot_hash`, `prepared_at/by`, `filed_at/by`, `filed_on` date, `arn` (optional, 15 upper-case alphanumerics), `note` (≤ 500), `setoff_voucher_id`, `payment_voucher_id` (T-1909), `version`. Period always stored in the canonical form passed (`YYYY-MM` or `YYYY-Qn`); a month and the quarter containing it are different rows. | Minimal state; the snapshot is the record of what was filed. |
| D2 | **Snapshot** (`gst.periods.snapshot.ts`): GSTR-1 → `{ summary: gstr1SummaryView, documents: { type, id, number, date, fingerprint }[] }`; GSTR-3B → `{ view: gstr3bView, documents: […same for outward and inward documents used…], itcRowKeys: string[] }`. `fingerprint` = SHA-256 of the document's date, counterparty GSTIN, POS and per-head totals (not its id). Size cap 5 MB (else `422 GST_SNAPSHOT_TOO_LARGE`; tell `architect`). | Enough to prove what was filed and to diff. |
| D3 | **Transitions**: `prepare` (`gst.edit`): open/prepared → prepared, takes a fresh snapshot; `unprepare` (`gst.edit`): prepared → open (the row is kept with `status = 'open'` and its snapshot cleared; a never-transitioned period simply has no row); `file` (`gst.approve`): open/prepared → filed with `filed_on` (date between the period's first day and today IST), optional `arn`, note; takes a fresh snapshot; `reopen` (`gst.approve`): filed → prepared with a required reason (≥ 10 chars), the filed snapshot is kept in `gst_return_period_events`. All with `expectedVersion`. | CA Staff prepares, a manager or owner records filing (Q-GST-28 A). |
| D4 | **Events** `gst_return_period_events` (append-only): `{ action: 'prepared'|'unprepared'|'filed'|'reopened', snapshot_hash, snapshot (only for 'filed' and 'reopened'), reason, actor, at }`. | History of filings, including what a reopened filing contained. |
| D5 | **Drift** (`GET /gst/returns/:type/:period/drift`): for a `filed` (or `prepared`) period, recompute the working and compare with the snapshot: `added` / `removed` / `changed` documents (by id; `changed` when the fingerprint differs) and per-head total deltas. Drift exists → the summary carries `driftCount > 0`. No amendment tables are produced (Q-GST-17 A); the web tells the user to report the differences in the next return's amendment on the portal and suggests setting the accounting period lock (existing `set-period-lock`). Marking filed does **not** lock the books. | Conservative and non-destructive; the books stay correctable. |
| D6 | **Period list for a company** (`GET /gst/returns`): for a requested FY (default current), each month or quarter (per `return_frequency`, plus any other-form rows that exist) × return type with `{ status, filedOn, arn, driftCount (computed only for filed/prepared periods of the last 18 months, else null), due: { date, overdue } }`. Due dates come from two new rule keys in `GST_RULE_DEFS` added by this ticket's seed (additive to T-1901's list; kind `integer`, `min` 1, `max` 28, meaning "day of the month after the period"): `gstr1_due_day_monthly` = 11, `gstr1_due_day_quarterly` = 13, `gstr3b_due_day_monthly` = 20, `gstr3b_due_day_quarterly` = 22 (from 2017-07-01; note: "state-group variations of the quarterly 3B due date (22/24) not modelled; product default"). | The accountant's calendar; dates are data. |
| D7 | **Practice board** (`GET /practice/gst/status?period`), firm scope only (firm guard as T-1803 D1), Q-GST-27 A: reachable clients (active engagement; staff rule via `hasFirmWideReach` + `ca_firm_client_staff` as the review queue) with `{ company: { id, name, gstin, stateCode }, registered, frequency, gstr1: { status, filedOn, due, overdue }, gstr3b: {…}, lastActivityAt }`; filters `status` (`pending`|`prepared`|`filed`|`overdue`), `search` (name/GSTIN), page ≤ 100; summary counts. Clients without a GSTIN show `registered: false` and no status. Read-only; acting on a client uses the company routes with its `X-Company-Id`. The month form of `period` is mapped to the quarter for quarterly clients. | The firm's monthly GST control sheet for 500–1,000 clients (product vision). |
| D8 | **RLS**: company policy plus a firm SELECT branch on `gst_return_periods` and `gst_company_settings` (own firm's actively engaged clients; copy the `client_requests` firm branch from T-1801). Events: company only. | Firm board reads without entering each client. |
| D9 | **Audit**: `GST_RETURN_PREPARED`, `GST_RETURN_UNPREPARED`, `GST_RETURN_FILED` (`{ returnType, period, filedOn, arn }`), `GST_RETURN_REOPENED` (`{ reason }`). | Statutory events. |

## Scope: in

1. Migration (below), typings, RLS incl. firm branch; seed of the four due-day rules (additive to `seed-gst.ts`; `GST_RULE_DEFS` additive).
2. Endpoints #1–#7; snapshot, drift, transitions, events, audit.
3. Shared `periods.ts`: `GST_RETURN_STATUSES = ['open','prepared','filed']`, `gstReturnPeriodView = { returnType, period, label, status, preparedAt, preparedBy, filedAt, filedBy, filedOn, arn, note, setoffVoucherId, paymentVoucherId, due: { date, overdue }, driftCount: number|null, version }`, `gstReturnListQuery = { fy?: number (start year) }`, `gstReturnListResponse = { fy, frequency, periods: { period, label, gstr1: gstReturnPeriodView, gstr3b: gstReturnPeriodView }[] }`, `transitionGstReturnBody = { expectedVersion, filedOn?, arn?, note?, reason? }`, `gstDriftView = { returnType, period, snapshotAt, added: driftDoc[], removed: driftDoc[], changed: (driftDoc & { before, after })[], totalsDelta: heads & { taxable } }`, `practiceGstStatusQuery`, `practiceGstStatusRow`, `practiceGstStatusResponse = paginated(row) & { summary: { clients, gstr1Filed, gstr3bFiled, pending, overdue, notRegistered } }`.
4. Error reasons (en + hi, both portals): `GST_RETURN_STATE_INVALID` 409 `{ status }`, `GST_RETURN_VERSION_CONFLICT` 409, `GST_RETURN_FILED_ON_INVALID` 422, `GST_RETURN_ARN_INVALID` 422, `GST_RETURN_REASON_REQUIRED` 422, `GST_SNAPSHOT_TOO_LARGE` 422, `GST_RETURN_TYPE_UNKNOWN` 404.
5. `DECISIONS.md` `## T-1908`; `docs/big-decisions.md` Q-GST-17.

## Scope: out

Locking books on filing (Q-GST-17 B). Amendment sections (B2BA, CDNRA…). Reminders/notifications of due dates (M16). Filing (X1). Set-off entries (T-1909).

## Data changes

`00NN_gst_return_periods.sql`:

```
CREATE TABLE gst_return_periods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  return_type text NOT NULL CHECK (return_type IN ('gstr1','gstr3b')),
  period text NOT NULL CHECK (period ~ '^\d{4}-((0[1-9]|1[0-2])|Q[1-4])$'),
  status text NOT NULL CHECK (status IN ('open','prepared','filed')),
  snapshot jsonb, snapshot_hash char(64),
  prepared_at timestamptz, prepared_by uuid REFERENCES users(id),
  filed_at timestamptz, filed_by uuid REFERENCES users(id), filed_on date,
  arn text CHECK (arn IS NULL OR arn ~ '^[A-Z0-9]{15}$'),
  note text CHECK (note IS NULL OR char_length(note) <= 500),
  setoff_voucher_id uuid, payment_voucher_id uuid,
  CHECK (status <> 'filed' OR (filed_on IS NOT NULL AND snapshot IS NOT NULL)),
  version integer NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, return_type, period), UNIQUE (company_id, id)
);
CREATE INDEX gst_return_periods_board_idx ON gst_return_periods (company_id, period, return_type, status);
CREATE TABLE gst_return_period_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL, period_id uuid NOT NULL,
  FOREIGN KEY (company_id, period_id) REFERENCES gst_return_periods (company_id, id) ON DELETE RESTRICT,
  action text NOT NULL CHECK (action IN ('prepared','unprepared','filed','reopened')),
  snapshot_hash char(64), snapshot jsonb, reason text,
  actor_id uuid NOT NULL REFERENCES users(id), at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX gst_return_period_events_idx ON gst_return_period_events (company_id, period_id, at);
```

Append-only trigger on events. RLS forced; D8 policies. `setoff_voucher_id`/`payment_voucher_id` FKs to `vouchers (company_id, id)` if `vouchers` has that composite unique (else a plain uuid, validated in the service). `.down.sql` drops all.

## Endpoints (under `/api/v1`)

| # | Method, path | Declared key | Request | 2xx | Errors |
|---|---|---|---|---|---|
| 1 | `GET /gst/returns` | `gst.view` | `gstReturnListQuery` | 200 `gstReturnListResponse` | 403; 409 `GST_COMPANY_NOT_REGISTERED` |
| 2 | `GET /gst/returns/:type/:period` | `gst.view` | — | 200 `gstReturnPeriodView` | 404 `GST_RETURN_TYPE_UNKNOWN`; 422 |
| 3 | `GET /gst/returns/:type/:period/drift` | `gst.view` | — | 200 `gstDriftView` | 409 `GST_RETURN_STATE_INVALID` (status `open`) |
| 4 | `POST /gst/returns/:type/:period/prepare` | `gst.edit` | `transitionGstReturnBody` | 200 view | 409 state/version; 422 |
| 5 | `POST /gst/returns/:type/:period/unprepare` | `gst.edit` | same | 200 view | 409 |
| 6 | `POST /gst/returns/:type/:period/file` | `gst.approve` | same (`filedOn` required) | 200 view | 409; 422 `GST_RETURN_FILED_ON_INVALID`, `GST_RETURN_ARN_INVALID` |
| 7 | `POST /gst/returns/:type/:period/reopen` | `gst.approve` | same (`reason` required) | 200 view | 409; 422 `GST_RETURN_REASON_REQUIRED` |
| 8 | `GET /practice/gst/status` | firm scope; `company.view` (as the practice clients list) | `practiceGstStatusQuery` | 200 `practiceGstStatusResponse` | 403 (non-firm scope) |

#1–#7 need `X-Company-Id`; #8 needs `X-Scope: ca_firm:<id>`.

## Permission keys

| Key | Scope | Used by |
|---|---|---|
| `gst.view` | company | #1–#3 |
| `gst.edit` | company | #4, #5 (CA Staff can prepare) |
| `gst.approve` | company | #6, #7 (CA Owner, CA Manager, Business Owner, Accountant/Manager) |
| `company.view` | ca_firm (firm assignment) | #8, plus the staff rule |

No key added, no grant changed.

## Acceptance criteria

1. Migration applies/rolls back; events are append-only; forced RLS; a firm-scope `psql` session sees `gst_return_periods` of engaged clients only and no events.
2. As `demo-ca-staff` inside Demo Company A: #4 prepare GSTR-1 `2026-09` → `prepared` with a snapshot; #6 file → 403. As `demo-ca-manager` (or the CA owner): #6 with `filedOn` today and ARN `AA270926123456Z` → `filed`; a `filedOn` before 2026-09-01 → 422.
3. After filing, editing (void or post a new) September invoice → #2 shows `driftCount ≥ 1`; #3 lists it under `changed`/`added` with totals delta.
4. #7 reopen without reason → 422; with reason → `prepared`, and an event `reopened` holding the filed snapshot.
5. #1 for FY 2026 lists April–March months (monthly company) with due dates 11th/20th of the next month and `overdue` for past-due open periods; switching the company to quarterly lists Q1–Q4 with 13th/22nd.
6. As the CA manager in firm scope: #8 `?period=2026-09` lists Demo Company A (`gstr1: filed`) and other engaged clients (`pending`/`overdue`), Demo Company D shows `registered: false` if it has no GSTIN; a CA staff user without firm-wide reach sees only assigned clients; a company-scope call → 403.
7. `demo-auditor` → 200 on #1–#3, 403 on #4–#7; Company B sees none.
8. Audit rows for prepare/file/reopen exist with ARN and filed date; none hold snapshot contents.
9. lint, typecheck, build, `i18n:check` pass; `DECISIONS.md` `## T-1908`; `docs/big-decisions.md` Q-GST-17 `built-on-recommendation`.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; curl + psql on your own scratch stack for AC 1–8; stop only your own processes by PID. `test-engineer` later: transition matrix by role, fingerprint drift, due-date rules, firm board reach.
