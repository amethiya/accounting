# T-1202 — Inventory valuation engine: weighted average and FIFO, method per financial year

**Module:** M14 Inventory core · **Build step:** 12
**Depends on:** T-1201 merged.
**Owner:** `backend-dev`. Tests go to `test-engineer` (**deferred**). Gate: `reviewer`.
**Runs in parallel with:** T-1204 (disjoint files: this ticket owns `inventory.valuation*.ts` only).
**Followed by:** T-1203 (exposes it), T-1206 (blocked; consumes `valuationAsOf`).
**PO defaults this ticket builds on:** Q-INV-01 A, Q-INV-02 A, Q-INV-05 A; proposed in T-1201: Q-INV-09 A, Q-INV-10 A, Q-INV-12 A, Q-INV-13 A, Q-INV-14 A.

> **Tests are paused.** Verification means lint, typecheck, build and the live checks below.

## Goal

Answer "what is my stock worth at any date" correctly, per item and in total, under the company's chosen method for each financial year — weighted average by default, FIFO when selected — including for back-dated entries, without ever storing an outflow cost that a later back-dated entry could make wrong.

## Decisions (architect)

| # | Decision | Why |
|---|---|---|
| D1 | **Pure core, thin service.** `inventory.valuation.ts` holds pure functions over an ordered movement stream: `replayWeightedAverage(stream, opts)` and `replayFifo(stream, opts)`, each yielding per-row `{ unitCost, inValue, outValue, balanceQty, balanceValue, costMissing }` and a final state. No I/O, `decimal.js` only. `inventory.valuation.service.ts` loads streams and methods and calls them. | Testable in isolation (golden cases later); no DB in the maths. |
| D2 | **Derive on read.** Outflow cost is computed by replaying the item's live movements in `(movement_date, seq)` order from the virtual opening (T-1201 D7). Nothing is cached in v1. One SQL query streams all movements for the requested items ordered by `item_id, movement_date, seq` (cursor/batched, ≤ 5,000 rows per fetch); the replay runs per item in Node. | Back-dating stays correct by construction. Caching (FY checkpoints) is a later optimisation if live checks show it is needed. |
| D3 | **Company-wide per item (Q-INV-09 A).** Valuation ignores godowns: `transfer_in`/`transfer_out` (`KIND_META.valued = false`) are skipped by the replay. Godown-wise value = godown quantity × the item's company unit cost at the date (closing value ÷ closing quantity; zero quantity → zero). | A transfer between own godowns changes no value. |
| D4 | **Weighted average (moving).** Inflow with a cost: `avg = (balanceValue + qty × cost) / (balanceQty + qty)`. Inflow with `unit_cost NULL` (adjustment in, Q-INV-14 A): valued at the current `avg` (no change to avg). Outflow: valued at current `avg`. Q-INV-10 A: an outflow beyond stock still uses the current (last known) `avg`; with none ever known, cost 0 and `costMissing = true`. An inflow arriving while `balanceQty ≤ 0` resets `avg` to that inflow's cost, and the balance value becomes the new `balanceQty × avg`. Intermediate precision: `decimal.js` default (20 sig. digits); `unitCost` reported to 4 dp, values to 2 dp, `ROUND_HALF_UP`, rounding only at output. Balance value is accumulated unrounded and rounded once at output. | Q-INV-01 A. One rounding point prevents drift. |
| D5 | **FIFO.** Layers `{ qty, cost }` in arrival order. Outflow consumes from the oldest; its value is the sum consumed. Shortfall (Q-INV-10 A): a negative layer at the last consumed cost (0 + `costMissing` if none); the next inflow first settles negative layers at their recorded cost, the remainder becomes a new layer at its own cost. Inflow with `unit_cost NULL`: a layer at the current FIFO unit cost (closing value ÷ closing qty, or the last consumed cost when the quantity is zero). | Q-INV-01 A, Q-INV-10 A. |
| D6 | **Method per financial year (Q-INV-02 A).** The effective method for an FY = its `inventory_valuation_methods` row, else the previous FY's effective method, else `weighted_average`. At an FY boundary whose method differs from the previous FY's, the replay converts the closing state: WA → FIFO = one layer `{ closingQty, closingAvg }`; FIFO → WA = `avg = closingValue / closingQty`. Values for dates in an FY always use that FY's method. | Changing the method never rewrites a past year. |
| D7 | **Changing the method.** `setValuationMethod(ctx, financialYearId, method)` is allowed only when the FY has **no live valued movement dated within it** and the FY's start is not inside the locked period; else `409 INVENTORY_METHOD_LOCKED { reason: 'has_movements' \| 'period_locked' }`. Upsert of the row; audit `inventory.valuation_method.set` with before/after. Callable for any existing FY row (`accountingService.listFinancialYears`; add it if the accounting service does not export one). | Q-INV-02 A, Q-INV-13 A. |
| D8 | **Service API** (exported from `inventory.service.ts` barrel, consumed by T-1203, T-1206 and later M9): `valuationAsOf(ctx, { asOf, itemIds?, godownId? }) → { rows: [{ itemId, quantity, unitCost, value, costMissing }], totalValue }`; `itemLedger(ctx, { itemId, from, to, godownId? }) → { opening, rows, closing }` with per-row running quantity (godown-filtered when `godownId` is set) and running company value (D3: valued columns always company-wide; with a godown filter the value columns are of the godown's rows at the company unit cost); `listValuationMethods(ctx)`; `setValuationMethod(ctx, …)`. The money-visibility rule (T-1201 D14) is applied by the **controller** layer (T-1203), not here. | One valuation definition for every consumer. |

## Scope — in

- `modules/inventory/inventory.valuation.ts` (D1, D4–D6), `inventory.valuation.service.ts` (D2, D3, D7, D8), repository read queries for movement streams and methods (in `inventory.repository.ts`, appended — T-1204 appends its own section; coordinate by section comment, no edits to the other's functions).
- `accountingService.listFinancialYears(ctx)` if not already exported (read-only).
- A dev script `scripts/dev/valuation-cases.ts` that runs the pure functions over the worked cases below and prints the results (used for verification while tests are paused).

## Scope — out

- Endpoints (T-1203). Posting anything (T-1206, blocked). Per-godown averages (Q-INV-09 B). Standard cost, LIFO, specific identification. Landed-cost reallocation.

## Data changes

None (T-1201 created `inventory_valuation_methods`).

## Endpoints

None (T-1203 exposes `GET/PUT /inventory/valuation-methods`, stock and ledger reads).

## Permission keys

None checked here (D8: controllers decide). T-1203 uses `inventory.view`, `settings.edit`, and `accounting.view` for value visibility.

## Acceptance criteria

1. Worked case WA (item opening 10 @ 100): in 10 @ 130 → avg 115.0000; out 5 → out value 575.00; balance 15 qty / 1725.00. Back-dated in 5 @ 70 dated before the out → recomputed: avg after = (1000 + 1300 + 350) / 25 = 106.0000 for the out if the back-dated row precedes it in `(date, seq)` order; the script shows both orders.
2. Worked case FIFO, same movements: out 5 consumes opening layer @ 100 → 500.00; closing layers 5 @ 100, 10 @ 130 → 1800.00.
3. Negative: opening 0, out 3 (no cost known) → value 0.00, `costMissing = true`; then in 5 @ 40 → WA avg 40.0000, closing 2 @ 40 = 80.00; FIFO settles 3 @ 0 then layer 2 @ 40 = 80.00.
4. Adjustment-in with `unit_cost NULL` adds quantity at the current unit cost and leaves the WA average unchanged.
5. Transfers change godown quantities but never company `unitCost` or `totalValue`.
6. FY switch WA → FIFO at FY start: the opening FIFO layer equals the prior FY's closing qty and avg; values in the prior FY are unchanged after the switch.
7. `setValuationMethod` for an FY with a live valued movement → 409 `INVENTORY_METHOD_LOCKED { reason: 'has_movements' }`; for a future FY with none → succeeds and is audited.
8. Valuation totals are strings with exactly 2 dp; unit costs with 4 dp; no `number` is used for any money or quantity in the code (grep for `parseFloat|Number(` in the inventory module returns nothing money-related).
9. lint, typecheck, build pass.

## Verification (tests paused)

`scripts/dev/valuation-cases.ts` output for AC 1–6; a seeded company and `psql` + a scratch call for AC 7; grep for AC 8. `test-engineer` later: table-driven unit tests over both replays (including the AC cases as golden fixtures), and a property check that WA and FIFO agree on total quantity.
