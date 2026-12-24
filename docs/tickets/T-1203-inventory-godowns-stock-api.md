# T-1203 — Inventory API: godowns, stock summary, godown-wise stock, item ledger, low stock, valuation methods

**Module:** M14 Inventory core · **Build step:** 12
**Depends on:** T-1201 and T-1202 merged.
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Files:** `inventory.godowns.*`, `inventory.stock.*`, `inventory.controller.stock.ts` and the two sub-route plugins `inventory.godowns.routes.ts`, `inventory.stock.routes.ts` (T-1204 owns `inventory.documents.routes.ts`).
**Followed by:** T-1207 (web).
**PO defaults this ticket builds on:** Q-INV-04 A, Q-INV-05 A, Q-SET-03 A; proposed in T-1201: Q-INV-08 A, Q-INV-12 A, Q-INV-13 A. HANDOFF §5.3 (Store User: no monetary screens), §6.5 (envelope, `page`/`pageSize`), §9.8.

> **Tests are paused.** Verification means lint, typecheck, build and the live checks below.

## Goal

A store user maintains godowns and sees, for any date, how much of each item is where; an owner or accountant additionally sees what it is worth. An item's ledger shows every movement with running balances. Low-stock items are one filter away.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Godown CRUD follows the masters resource pattern** (`GET` list/one, `POST`, `PATCH /:id`, `PATCH /:id/status`, keys view/create/edit/delete exactly as `masters.resource.ts` maps them). Rules: the default godown cannot be deactivated (`409 INVENTORY_GODOWN_DEFAULT_LOCKED`); a godown with non-zero quantity of any item today cannot be deactivated (`409 INVENTORY_GODOWN_HAS_STOCK`); a second godown with `multi_godown` off → `409 INVENTORY_MULTI_GODOWN_DISABLED`; name/code uniqueness → `409` with field code `ALREADY_EXISTS`. `PATCH` cannot change `isDefault`; `POST /:id/make-default` (key `inventory.edit`) moves the flag atomically. Audit on every write. | Familiar shape for the web; consistent with masters' status-as-delete. |
| D2 | **Value fields follow T-1201 D14.** Every stock response carries `valuesVisible: boolean`; when false, `unitCost`, `value`, `totalValue`, `inValue`, `outValue`, `balanceValue` are `null`. Computed by the controller from the admitting permission set. The service always computes quantities; it skips the valuation replay entirely when values are not visible (cheaper, and nothing to leak). | HANDOFF §5.3. |
| D3 | **`asOf` defaults to today** (company's date, `repo.today`), must be ≥ books start (`ACCOUNTING_BEFORE_BOOKS_START`), any date up to the Q-ACC-22 A max. | Stock "at any date" (feature story). |
| D4 | **Stock summary pagination is by item** (`page`/`pageSize` ≤ 200, HANDOFF §6.5), sorted by `name` (default), `code`, `quantity`, `value` (value sort only when visible; else `400 REQUEST_SORT_FIELD_INVALID`). Totals (`totalValue`, `itemCount`, `lowStockCount`) are for the whole filtered set, not the page. Only `goods` items appear; inactive items appear only when they hold stock at `asOf`. | 5,000-item catalogues. |
| D5 | **Low stock** = `reorderLevel > 0 AND quantity (all godowns) ≤ reorderLevel` at `asOf`. Filter `lowOnly=true` on the summary; `GET /inventory/summary` returns the counts for the nav badge. No notifications (M16). | PRD §4.7 "low-stock alerts", §5 "Low-stock list". |
| D6 | **Item ledger** returns at most one financial year per request (`from`/`to` within one FY, else `400` field code `DATE_RANGE_INVALID`, the existing validation code), paginated by row (`pageSize` ≤ 500) with `openingForPage` so each page shows correct running balances. Each row names its source document (`documentType`, `documentId`, `documentNumber`) — resolved by a per-source-type label lookup registered with `registerStockSource` (T-1201 D9) so M5/M6 rows render without inventory knowing their tables. | Busy items; FY-bounded because the method can change per FY. |

## Endpoints (all under `/api/v1`, `X-Company-Id` required)

Shared types (in `@books/shared/inventory`, written in T-1201): `godownView = { id, name, code, address, isDefault, status, createdAt, updatedAt }`; quantities and money are decimal strings.

| # | Method, path | Key | Request | 2xx | Errors |
|---|---|---|---|---|---|
| 1 | `GET /inventory/godowns` | `inventory.view` | `?search&status&page&pageSize&sort=name\|code` | 200 `Paginated<godownView>` | 400 validation |
| 2 | `GET /inventory/godowns/:id` | `inventory.view` | — | 200 `godownView & { itemCount, valuesVisible, totalValue \| null }` | 404 `INVENTORY_GODOWN_NOT_FOUND` |
| 3 | `POST /inventory/godowns` | `inventory.create` | `{ name, code?, address? }` | 201 `godownView` | 409 `INVENTORY_MULTI_GODOWN_DISABLED`, `INVENTORY_DISABLED`; 409 field `ALREADY_EXISTS` |
| 4 | `PATCH /inventory/godowns/:id` | `inventory.edit` | `{ name?, code?: string\|null, address?: string\|null }` (strict) | 200 `godownView` | 404; 409 field `ALREADY_EXISTS` |
| 5 | `PATCH /inventory/godowns/:id/status` | `inventory.delete` | `{ status: 'active'\|'inactive' }` | 200 `godownView` | 409 `INVENTORY_GODOWN_DEFAULT_LOCKED`, `INVENTORY_GODOWN_HAS_STOCK` |
| 6 | `POST /inventory/godowns/:id/make-default` | `inventory.edit` | `{}` | 200 `godownView` | 404; 422 `INVENTORY_GODOWN_INACTIVE` |
| 7 | `GET /inventory/stock` | `inventory.view` | `?asOf&godownId&itemIds&search&lowOnly&page&pageSize&sort&order` (`itemIds`: comma-separated, ≤ 100, for per-line availability in forms) | 200 `{ items: [{ itemId, name, code, unit, quantity, reorderLevel, belowReorder, unitCost, value, costMissing }], page, pageSize, total, totals: { itemCount, lowStockCount, totalValue }, asOf, valuesVisible, method: 'weighted_average'\|'fifo' }` | 400; 422 `ACCOUNTING_BEFORE_BOOKS_START`, `ACCOUNTING_DATE_TOO_FAR_AHEAD`; 404 `INVENTORY_GODOWN_NOT_FOUND` |
| 8 | `GET /inventory/stock/by-godown` | `inventory.view` | `?asOf&itemId&godownId&page&pageSize` | 200 `{ rows: [{ godownId, godownName, itemId, itemName, unit, quantity, value }], page, pageSize, total, asOf, valuesVisible }` (rows with zero quantity omitted) | as #7 |
| 9 | `GET /inventory/items/:itemId/ledger` | `inventory.view` | `?from&to&godownId&page&pageSize` | 200 `{ item: { id, name, code, unit }, method, opening: { quantity, value }, openingForPage: { quantity, value }, rows: [{ movementId, date, kind, documentType, documentId, documentNumber, godownId, godownName, inQty, outQty, balanceQty, unitCost, inValue, outValue, balanceValue, voided: false }], closing: { quantity, value }, page, pageSize, total, valuesVisible }` | 404 `MASTERS_ITEM_NOT_FOUND`; 422 `INVENTORY_ITEM_NOT_STOCKABLE`; 400 field code `DATE_RANGE_INVALID` (more than one FY, or `from > to`) |
| 10 | `GET /inventory/summary` | `inventory.view` | — | 200 `{ itemCount, godownCount, lowStockCount, multiGodown: boolean, inventoryEnabled: boolean }` | — |
| 11 | `GET /inventory/valuation-methods` | `inventory.view` | — | 200 `{ years: [{ financialYearId, label, method, source: 'set'\|'inherited'\|'default', changeable: boolean, lockedReason: 'has_movements'\|'period_locked'\|null }] }` | — |
| 12 | `PUT /inventory/valuation-methods/:financialYearId` | `settings.edit` (route) + `inventory.view` | `{ method: 'weighted_average'\|'fifo' }` | 200 as #11 | 404 FY; 409 `INVENTORY_METHOD_LOCKED` |

`value`/`unitCost`/`totalValue` are `null` whenever `valuesVisible` is false (D2).

## Permission keys

| Key | Scope | Used by |
|---|---|---|
| `inventory.view` | company (admitting assignment, T-0601 D4) | #1, #2, #7–#11 |
| `inventory.create` | company | #3 |
| `inventory.edit` | company | #4, #6 |
| `inventory.delete` | company | #5 (masters status pattern) |
| `settings.edit` | company | #12 (Q-INV-13 A) |
| `accounting.view` | company | field rule only (D2, Q-INV-08 A) — never a route key here |

Expected per role (from `permission-matrix.ts`, unchanged): Store User — view/create/edit, no status change, quantities only; Sales User — view, quantities only; Data-Entry Operator, CA Staff, Article — view/create/edit with values (they hold `accounting.view`); Business Owner, Accountant/Manager, CA Owner/Manager — all, with values; Auditor — view with values.

## Scope — in

- Endpoints #1–#12, controllers, Zod wiring, audit on #3–#6 and #12.
- The `registerStockSource` label lookup for the two M14 source types (`stock_transfer`, `stock_adjustment`), returning their numbers in bulk (no N+1).

## Scope — out

- Excel/PDF export of the stock reports (lands with the report-export framework in M9, step 17; `inventory.export` stays unused until then). Transfers/adjustments endpoints (T-1204). Web (T-1207).

## Data changes

None.

## Acceptance criteria

1. Store User (`demo-store-user`, seeded by T-1201) on Company A: `GET /inventory/stock` → quantities present, every value field `null`, `valuesVisible: false`; `PATCH /inventory/godowns/:id/status` → 403 `RBAC_PERMISSION_MISSING`.
2. Business Owner on the same company: values present, `totals.totalValue` equals the sum of row values for an unpaginated request.
3. With `multi_godown` off: `POST /inventory/godowns` → 409 `INVENTORY_MULTI_GODOWN_DISABLED`; after turning it on in Settings → 201.
4. Deactivating the default godown → 409 `INVENTORY_GODOWN_DEFAULT_LOCKED`; a godown holding stock → 409 `INVENTORY_GODOWN_HAS_STOCK`.
5. `lowOnly=true` lists exactly the items with `reorderLevel > 0` and quantity ≤ it; `/inventory/summary.lowStockCount` matches.
6. Item ledger for an item with opening stock shows the opening in the default godown, running balances per row, and `openingForPage` on page 2 equals page 1's last balance.
7. `asOf` before books start → 422 `ACCOUNTING_BEFORE_BOOKS_START`.
8. `PUT /inventory/valuation-methods/:fy` as Accountant/Manager (no `settings.edit`) → 403; as Business Owner on an FY with movements → 409 `INVENTORY_METHOD_LOCKED`.
9. Company A token with `X-Company-Id` of B → 403 (tenancy), never B data; a godown id of B used under A → 404.
10. lint, typecheck, build pass.

## Verification (tests paused)

curl script `scripts/dev/inventory-reads.sh` covering AC 1–9 against the seeded stack (per-agent scratch ports, kill by PID). `test-engineer` later: RBAC matrix rows for `inventory.*` and the value-visibility rule across all 16 roles, tenant isolation for every endpoint.
