# T-6503 · Last price, price history and what a customer owes, while billing

**Asked for in** the requirements brief of 2026-12-26 (item 3 of 28).

- Under a line's rate: the last rate for this customer or supplier, and a list of the latest 20 bills of that item to choose a rate from. With the "Fill in the last rate" rule on, a new line gets it by itself.
- A last price typed with tax included is not filled into a bill typed without it, or the other way round.
- Under the customer: what they owe, their limit, and in red how many bills are overdue.
- Under the lines: total quantity for each unit.
- `GET /sales/price-history`, `GET /purchase/price-history`, `GET /sales/customer-standing`. No new table: they read posted bills.
- Tests: `entry-rules.test.ts` (server), `item-prices.test.tsx`.
