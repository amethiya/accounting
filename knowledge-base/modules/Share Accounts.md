---
tags: [module, backend]
status: built-not-merged
---

# Share Accounts

**Purpose:** Keeps shares and funds: what is held at cost, the entry for every trade, and the profit of a year split into short-term, long-term, trading and same-day.

**Lives in:** `Backend/api/src/modules/shares`

**Depends on:** [[Accounting]] (`postVoucher()`), [[Masters]] (the broker as a party)

**Used by:** [[Reports]] (through the ledgers it posts to)

**Key tables:** `share_scrips`, `share_trades`

**Permission module key:** `accounting`

**Status:** Built 2026-12-26 for the requirements brief, not merged, no reviewer verdict. As built and limits: `docs/features/share-accounts/v2.md`.

**Portal:** User Portal.
