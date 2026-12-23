---
tags: [module, backend]
status: in-review
updated: 2026-12-23
---

# ITR Working Papers

**M47 · Tier T1 · Build step 20 · Status: Built, in review**

**Purpose:** A year-end pack the accountant exports for income-tax preparation: P&L, balance sheet, schedules, ledgers, statement category summary, expense and interest summaries, as one Excel workbook. Filing is excluded.

**How it works:** `/reports/itr-pack` downloads one Excel workbook per year, marked Final when the year is closed and PROVISIONAL otherwise. Every download is recorded. Two reports support it: statement category summary and interest and charges summary.

**Depends on:** [[Reports]], [[Statement Engine]], [[Year-End Closing]]

**Used by:** —

**Permission keys:** `reports.export` — company scope

**Feature record:** `docs/features/itr-working-papers/v1.md`. Plan: `docs/product-plan.md`. Roadmap: [[Module Roadmap]].

