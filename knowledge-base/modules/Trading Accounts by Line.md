---
tags: [module, backend]
status: built-not-merged
---

# Trading Accounts by Line

**Purpose:** A trading account of its own for each line of business. The total is the gross profit of the profit and loss account.

**Lives in:** `Backend/api/src/modules/trading-accounts`

**Depends on:** [[Accounting]] (ledger balances), [[Sales]] and [[Purchase]] (amounts by item), [[Inventory]] (stock value by item), [[Masters]]

**Used by:** nothing yet

**Key tables:** `trading_accounts`, `trading_account_items`, `trading_account_ledgers`

**Permission module key:** `accounting`, the report also `reports`

**Status:** Built 2026-12-26 for the requirements brief, not merged, no reviewer verdict. As built and limits: `docs/features/trading-accounts/v2.md`.

**Portal:** User Portal.
