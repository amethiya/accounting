# T-0412 — Module 2 close-out: review T-0404, build T-0411 WP-E, review T-0411, record

**Module:** M2 (Bank Statement Engine) · **Build step:** 04 (`docs/product-plan.md` §9) · **Depends on:** T-0401, T-0402, T-0403 (all passed `reviewer`)
**Owners:** `reviewer` (gates 1 and 3), `frontend-dev` (WP-E, item 2), orchestrator (record, item 4) · tests **paused** (product-owner instruction, 2026-09-28)
**Portal:** `Frontend/web` only, plus a review of existing backend code. **No new backend code.**

## Goal

Module 2 is finished and recorded. The party-ledger export API (T-0404) has passed review. The statement UI (T-0411 WP-A–D, already built) has passed review. The export dialog (T-0411 WP-E, not built) exists and has passed review. PROGRESS, the Module Roadmap and the feature record all say "Done".

## What the code shows today (verified 2026-10-21)

| Piece | Code | Reviewed? |
|---|---|---|
| T-0404 export API | `GET /statement/parties/:id/export` and `GET /statement/exports/parties` in `statement.routes.ts` (both `statement.export`); `statement.export.service.ts`, `statement.export.repository.ts` (reuses `VISIBLE_TXNS` and `buildTxnWhere`); `lib/excel.ts`, `lib/csv.ts`; `exceljs ^4.4.0`; audit `STATEMENT_EXPORTED` | **No.** PROGRESS has no T-0404 entry |
| T-0403 follow-ups | `statement.parties.service.ts:160` takes the `statement_ingest:<company>` advisory lock; `VISIBLE_TXNS` reused in party aggregates | Listed as "being fixed" in PROGRESS. Needs confirmation in gate 1 |
| T-0411 WP-A | `packages/ui` `Checkbox`, `DataTable` selection | **No** |
| T-0411 WP-B–D | `pages/statement/*`, `widgets/statement-*`, `features/{upload,retry,discard,map-columns,assign,unassign,override-side,clear-duplicate,manage-party}` | **No** |
| T-0411 WP-E | `features/export-statement-ledger/`, `shared/api/statement-export.ts`, `shared/lib/download.ts`, `apiFetchBlob` | **Not built.** `PartyListView.tsx:54` has the toolbar slot comment only |

## Checklist (in order)

### 1. `reviewer` — T-0404 (backend)

Review against `docs/tickets/T-0404-statement-export.md` ACs 1–11 and HANDOFF §9. Pay particular attention to:

- AC 6 and AC 11 (`toExcelNumber` is the only money `Number(`)
- AC 7 (CSV injection guard on text columns only)
- AC 10 (exactly one audit row, via `recordOn`)
- the 50,000-row cap

Also confirm the two T-0403 follow-ups listed above, and the "Pvt Ltd" empty-normalisation message. Opening the files in Excel and LibreOffice (AC 9) is done by hand, with screenshots.
- **Reject** → `backend-dev` fixes → re-review. **Pass** → item 2 may start.

### 2. `frontend-dev` — build T-0411 WP-E exactly as specified

Spec: `docs/tickets/T-0411-statement-ui.md` § "Party-ledger export (WP-E, contract in T-0404)". Files (disjoint, as T-0411 lists):

- `shared/api/client.ts`: add `apiFetchBlob(path, query)` only.
- `shared/api/statement-export.ts`, `shared/lib/download.ts`, `features/export-statement-ledger/**`.
- One `Can permission="statement.export"` Export button added to `PartyDetailPage.tsx` and one to `PartiesPage.tsx` (through `PartyListView`'s toolbar slot). Lines added only.
- **Strings:** write them as literals, matching the rest of Module 2. T-0504 migrates all Statement strings to i18n, so do not introduce i18n here (T-0501 is not merged yet).
- **Motion:** none beyond what `Dialog` already does.

### 3. `reviewer` — T-0411 as a whole (WP-A–E)

Review against T-0411 ACs 1–24 with a live Playwright pass at 1280, 768 and 360 px, in light and dark mode (AC 18). The PO flow (AC 7), the M2-D16 flows (ACs 19–21), export (AC 22), and Excel/CSV upload with the mapping step (ACs 23–24) are the critical paths.

- Grep checks: AC 17 (no `Number(`/`parseFloat`/unary `+` on money, no raw colours, no `dark:`) and FSD imports by grep (#29 is still open; T-0501 fixes the lint resolver).
- **Reject** → `frontend-dev` → re-review.

### 4. Record (orchestrator)

- `PROGRESS.md`: add T-0404 and T-0411 sections with verification tables (run, not assumed). Move "Current work" to step 05 (T-0501). Add the 2026-10-21 decisions (product plan in force, one module at a time with no PO stop, review pipeline before Sales).
- `knowledge-base/Module Roadmap.md`: M2 → Done. Run the `obsidian-update` skill for `Statement Engine.md` and `Parser Service.md`.
- `docs/features/statement-engine/`: add `v2.md` as the as-built record (from `_TEMPLATE.md`), with v1 left untouched. Update the index row in `docs/features/README.md`.

## Scope — out

| Excluded | Where it goes |
|---|---|
| Posting statement rows to vouchers | T-0803 (after Accounting) |
| Categories, ledger-head grouping, Tally/ITR export | M15 / M47 |
| i18n of Statement screens | T-0504 |
| Real-bank parsers | Q-PROC-04 |
| Tests | Paused |

## Data changes / endpoints / permission keys

None new. The UI consumes T-0404's two routes, gated by `statement.export` (company scope). Reachable: Super Admin and Platform Admin (platform), Business Owner, Accountant/Manager, Auditor. Partner and CA roles are still blocked by #34 until T-0601.

## Acceptance criteria

1. `reviewer` has recorded PASS for T-0404 and for T-0411 (WP-A–E), with each AC traced.
2. T-0411 ACs 22 (export) and 1–24 hold in a live check, with screenshots or Playwright notes attached to PROGRESS.
3. `pnpm lint`, `pnpm typecheck` and `vite build` are green for `@books/frontend`, `@books/ui`, `@books/shared` and `@books/backend`.
4. PROGRESS, the Module Roadmap and `docs/features/statement-engine/v2.md` show Module 2 as Done, with remaining debt listed (#6 real samples, deferred tests).

## Tests

Deferred (paused). The deferred lists in T-0404 and T-0411 still stand.
