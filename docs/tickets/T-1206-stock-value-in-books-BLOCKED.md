# T-1206 — Stock value in the books — **CLOSED: superseded by T-1704** (file name kept for links)

**Module:** M14 Inventory core (touches M3 accounting / M9 reports) · **Build step:** 12 → moved to 17
**PO decision 2026-10-23 — Q-INV-07 = A (periodic, Tally-style):** stock movements post no vouchers; closing stock in P&L / balance sheet comes from the stock valuation at the report date.
**Status:** **Closed, not built as a separate ticket.** Rewritten by `architect` on 2026-10-24 (step 17 ticketing). Everything it had to do under answer A is specified and built in **`T-1704-reports-pnl-balance-sheet-closing-stock.md`**. Do not implement this file.

## What happened to each item of the option-A outline

| Outline item (option A) | Where it is now |
|---|---|
| No vouchers from inventory; M14 core already conforms | Unchanged. No ledger seed, no `stock_adjustment` voucher source, review registry unchanged (`stock_adjustment.posts` stays `false`). |
| Read API for closing stock from `valuationAsOf` | T-1704 D1/D2: `inventory.valuation.service` `openingStockValue(ctx, date)` and `closingStockValue(ctx, date)`, registered into accounting through `registerPeriodicStockValuer` (no import cycle). |
| Opening and Closing Stock lines under `stock_in_hand`, computed, never posted | T-1704 D3 (P&L trading section), D5 (balance sheet closing stock), D6 (trial balance opening-stock row). |
| Opening stock: system ledger vs computed line | Decided in T-1704 D2/D6: **computed line** (`S0` = item openings at the books start; later years open at the previous year's closing value); a ledger posted under Stock-in-Hand is shown as posted with a warning (T-1704 D7, Q-RPT-06 default). |

## Option B (perpetual)

Not chosen by the PO. Nothing from it is built.
