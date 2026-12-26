---
tags: [module, backend]
status: built-not-merged
---

# Market Yard

**Purpose:** A commission agent in an agricultural market yard: goods in from sellers, auction to buyers, a bill for each side with the yard's own charges.

**Lives in:** `Backend/api/src/modules/market-yard`

**Depends on:** [[Accounting]] (`postVoucher()`), [[Masters]] (parties and items), [[Banking]] (receiving and paying the money)

**Used by:** [[Reports]] (through the ledgers it posts to)

**Key tables:** `yard_charges`, `yard_lots`, `yard_bills`, `yard_bill_charges`, `yard_sales`

**Permission module key:** `sales`

**Status:** Built 2026-12-26 for the requirements brief, not merged, no reviewer verdict. As built and limits: `docs/features/market-yard/v2.md`.

**Portal:** User Portal.
