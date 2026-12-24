---
tags: [module, backend]
status: in-review
updated: 2026-12-23
---

# Year-End Closing

**M11 · Tier T1 · Build step 20 · Status: Built, in review**

**Purpose:** Close a financial year, lock it, transfer P&L to capital/reserves and carry closing balances forward as the next year's openings.

**How it works:** `/accounting/year-end` lists the years. A four-step wizard checks the books, asks where the profit goes, shows the closing journal and closes. Closing locks the period and stores a snapshot, so the next year's opening can be proved. Only the latest closed year can be reopened, with a reason. A practice sees all its clients at `/practice/year-end`.

**Depends on:** [[Accounting]], [[Reports]]

**Used by:** [[ITR Working Papers]]

**Permission keys:** `accounting.approve` (close) — company scope; unlock per Q-ACC-02

**Feature record:** `docs/features/year-end-closing/v1.md`. Plan: `docs/product-plan.md`. Roadmap: [[Module Roadmap]].

