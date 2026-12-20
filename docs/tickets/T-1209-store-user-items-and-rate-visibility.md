# T-1209 — Store User item access (`/inventory/items`) and money hiding on item rates

**Module:** M14 Inventory core (touches M1 Masters) · **Build step:** 12
**Depends on:** T-1201 merged (`common/value-visibility.ts`, the empty `inventory.items.routes.ts`).
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Runs in parallel with:** T-1202, T-1204. **Files:** `inventory.items.routes.ts`, `inventory.items.controller.ts`; in masters only the items controller/serialiser and `masters.service.ts` item functions; `permission-matrix.ts` (`DEFERRED_SCOPED_GRANTS` row removed).
**Followed by:** T-1207 (web uses it).
**PO defaults this ticket builds on:** proposed in T-1201: **Q-INV-15 A**, Q-INV-08 A; HANDOFF §5.3 (Store User: no monetary screens; Sales User: cost and margin hidden); PRD §2.2 role 14 ("Stock only: item masters, stock in/out, transfers, adjustments, stock reports"). Closes the T-0602 deferred row `{ role: 'store-user', keys: 'item-master create and edit', owner: 'M14' }`.

> **Tests are paused.** Verification means lint, typecheck, build and the live checks below.

## Goal

A store user can add and correct the goods items they move, without touching ledgers or other masters and without seeing or setting any price or cost. At the same time, close today's leak: `GET /masters/items` currently returns purchase rate and opening-stock rate to every `masters.view` holder, including Store User and Sales User.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Separate item routes under inventory**, not an "either key" rule on the masters routes: `POST /inventory/items` (`inventory.create`) and `PATCH /inventory/items/:id` (`inventory.edit`). They call `mastersService.createItem` / `updateItem` (inventory never touches the masters repository) with `itemType` forced to `goods`; editing a `service` item here → `422 INVENTORY_ITEM_NOT_STOCKABLE`. The RBAC plugin stays one key per route. | No change to the RBAC model (§9.2); a scoped capability with its own keys. |
| D2 | **Item rate visibility (Q-INV-15 A)**, applied by every item response (masters `GET` list/one, create/update responses, and the inventory item routes): `purchaseRate` and `openingStockRate` are `null` unless `canSeeCost` (holds `accounting.view`); `saleRate` is `null` unless `canSeeSaleRate` (`accounting.view` or `sales.view`). The response gains `ratesVisible: { cost: boolean, sale: boolean }`. The `itemResponse` schema makes the three fields `nullable()` (a contract change; the web handles null in T-1207). | HANDOFF §5.3. |
| D3 | **Write side:** sending `purchaseRate`/`openingStockRate` without `canSeeCost`, or `saleRate` without `canSeeSaleRate`, to any item route → `403 INVENTORY_VALUE_FIELD_FORBIDDEN` (reason reused from T-1201; the name is accurate enough and avoids a second reason with the same meaning). `openingStock` (a quantity) is allowed. A store user creating an item gets rates 0 (the column defaults) until an accountant sets them. | No silent drops. |
| D4 | **`permission-matrix.ts`:** remove the deferred row for Store User item editing; no grant changes (Store User already holds `inventory.create`/`edit`). | The deferred list must stay truthful. |

## Endpoints (all `X-Company-Id`)

| # | Method, path | Key | Request | 2xx | Errors |
|---|---|---|---|---|---|
| 1 | `POST /inventory/items` | `inventory.create` | `createItemBody` minus `itemType`, rates per D3 | 201 `itemResponse` (D2) | 409 name/code `ALREADY_EXISTS`; 400 HSN required for goods (existing masters rule); 403 `INVENTORY_VALUE_FIELD_FORBIDDEN` |
| 2 | `PATCH /inventory/items/:id` | `inventory.edit` | `updateItemBody` minus `itemType`, rates per D3 | 200 `itemResponse` | 404 `MASTERS_ITEM_NOT_FOUND`; 422 `INVENTORY_ITEM_NOT_STOCKABLE`; 403 as #1; the T-1201 D12 guard errors |
| — | `GET/POST/PATCH /masters/items…` (existing) | unchanged keys | rates per D3 | rates per D2 | + 403 `INVENTORY_VALUE_FIELD_FORBIDDEN` |

## Permission keys

`inventory.create`, `inventory.edit` (company) for #1/#2; `accounting.view`, `sales.view` as field rules only; existing `masters.*` keys unchanged on masters routes. Status changes of items stay on `/masters/items/:id/status` (`masters.delete`) — Store User cannot deactivate items.

## Scope — in

D1–D4; the `itemResponse` contract change in `@books/shared/masters/items.ts`.

## Scope — out

Store User access to any other master. Web (T-1207 updates `features/upsert-item` and the items list). Party credit-limit or price-list visibility (later modules).

## Data changes

None.

## Acceptance criteria

1. Store User: `GET /masters/items` → `purchaseRate`, `openingStockRate`, `saleRate` all `null`, `ratesVisible: { cost: false, sale: false }`.
2. Sales User: `saleRate` present, cost fields `null`.
3. Business Owner: all three present.
4. Store User `POST /inventory/items` with name, unit, HSN, opening stock → 201, rates 0; with `purchaseRate` → 403 `INVENTORY_VALUE_FIELD_FORBIDDEN`; `POST /masters/items` → 403 `RBAC_PERMISSION_MISSING`.
5. Store User `PATCH /inventory/items/:id` on a service item → 422 `INVENTORY_ITEM_NOT_STOCKABLE`.
6. `DEFERRED_SCOPED_GRANTS` no longer contains the Store User item-master row.
7. lint, typecheck, build pass.

## Verification (tests paused)

curl script for AC 1–5 with the demo store, sales and owner users on a scratch stack. `test-engineer` later: the rate-visibility rule across all 16 roles; RBAC rows for #1/#2.
