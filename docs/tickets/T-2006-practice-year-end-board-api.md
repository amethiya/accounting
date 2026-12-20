# T-2006: Practice year-end board API: every client's year-end status and last ITR pack export, firm-wide

**Module:** M11 + M47 · **Build step:** 20
**Depends on:** **T-2002 merged** (`financial_year_closings`), **T-2005 merged** (`itr_pack_exports`). Outside this module: T-0601 (engagements, `via`), T-1101 (firm guard, `hasFirmWideReach`, `ca_firm_client_staff`), T-1908 D7 / T-1803 (firm-scope list precedent and firm RLS branch). **Migration number = next free at build time.**
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Files (owned):** `Backend/api/src/db/migrations/00NN_year_end_firm_read.sql` + `.down.sql`; `modules/accounting/{accounting.year-end.practice.routes,accounting.year-end.practice.controller,accounting.year-end.practice.service,accounting.year-end.practice.repository}.ts`; `packages/shared/src/practice/year-end.ts` (+ export). **Shared, additive only:** `app.ts` (register the plugin under the practice prefix beside `/practice/gst`), error reasons / catalog, `errors.json` en + hi both portals, `DECISIONS.md`.
**Followed by:** T-2013 (web board).
**PO defaults this ticket builds on:** product vision (one firm, 500–1,000 clients), Q-GST-27 A precedent (firm board, same reach rule). Medium: **Q-YE-08 A** (a firm-wide year-end board).

> **Tests are paused.** Verification is lint, typecheck, build, `i18n:check`, and the live checks below.

## Goal

A practice partner sees, for a chosen financial year, which clients' books are closed, which are still open, who closed them and when, and whether the ITR working papers were exported (final or provisional) — so year-end season can be run like a checklist across hundreds of clients.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Route** `GET /practice/year-end/status?fy=<start year, e.g. 2025>` (firm scope `X-Scope: ca_firm:<id>`, firm guard as T-1803 D1). Clients reachable by the caller (active engagement; staff limited to assigned clients unless `hasFirmWideReach`, exactly as the review queue). | Same reach rule everywhere. |
| D2 | **Row** `{ company: { id, name, entityType, pan }, fyLabel, yearEnded: boolean (company today > that FY's end), status: 'closed'|'open'|'no_books' (no financial_years row for that FY, i.e. books start later or never used), closedAt, closedByName, lastPack: { exportedAt, provisional, byName } | null, lastActivityAt }`. The FY is derived per client from its own `financial_year_start_month` (a Jan–Dec client's "2025" is Jan–Dec 2025). | Status, not figures: the board never shows profit (profit keys are company-scoped). |
| D3 | **Filters**: `status` (`closed`|`open`|`not_exported`|`provisional_only`), `search` (name/PAN), `page`, `pageSize ≤ 100`; summary `{ clients, closed, open, packExported, packProvisionalOnly, noBooks }`. Sorted: open with year ended first, then name. | The partner's work list. |
| D4 | **Firm read path**: firm SELECT branch (own firm's actively engaged clients; copy the T-1801 `client_requests` firm branch) on `financial_year_closings`, `itr_pack_exports` and `financial_years` (the latter holds only dates, label and status). The service selects only the columns of D2 (never `snapshot`, `appropriation` or `net_profit`). | Firm board reads without entering each client; no figures cross the boundary. |
| D5 | **Acting on a client** uses the company routes with that client's `X-Company-Id` (the web links into the client's year-end page). The board is read-only. | No bulk close (scope). |

## Scope: in

D1–D5; shared contracts `practiceYearEndQuery`, `practiceYearEndRow`, `practiceYearEndResponse = paginated(row) & { summary }`; error reasons (en + hi): `PRACTICE_YEAR_END_FY_INVALID` 422 (fy outside 2000–2100); `DECISIONS.md` `## T-2006`.

## Scope: out

Bulk close or bulk export. Showing profit figures. Reminders to clients (M16). Web (T-2013).

## Data changes

`00NN_year_end_firm_read.sql`: firm SELECT policies on `financial_year_closings`, `itr_pack_exports` and `financial_years` (D4). `.down.sql` drops them.

## Endpoints (under `/api/v1`)

| # | Method, path | Declared key | Request | 2xx | Errors |
|---|---|---|---|---|---|
| 1 | `GET /practice/year-end/status` | firm scope; `company.view` (as the practice clients list) | `practiceYearEndQuery` | 200 `practiceYearEndResponse` | 403 (non-firm scope); 422 `PRACTICE_YEAR_END_FY_INVALID` |

## Permission keys

| Key | Scope | Used by |
|---|---|---|
| `company.view` | ca_firm (firm assignment) | #1 plus the staff reach rule |

No key added, no grant changed.

## Acceptance criteria

1. As `demo-ca-manager` in firm scope: `?fy=<previous FY start year>` lists Demo Company A as `closed` (after T-2002's close) with `closedByName` and `lastPack` (after T-2005's export, `provisional: false`), and other engaged clients as `open` or `no_books`; summary counts add up.
2. `status=not_exported` lists closed clients without a final pack; `search` by PAN finds the client.
3. `demo-ca-staff` without firm-wide reach sees only assigned clients; a company-scope call → 403; a firm-scope `psql` session reads closings/exports of engaged clients only; the API response carries no figures.
4. A client whose FY starts in January is evaluated on its own Jan–Dec year.
5. lint, typecheck, build, `i18n:check` pass; `DECISIONS.md` `## T-2006`.

## Verification (tests paused)

lint, typecheck, build, `i18n:check`; curl + psql on your own scratch stack for AC 1–4; stop only your own processes by PID. `test-engineer` later: reach rule, FY derivation per start month, filters, RLS firm branch.
