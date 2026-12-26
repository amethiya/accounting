---
tags: [module, backend]
status: not-started
updated: 2026-10-21
---

# Company Settings and Number Series

**M4 · Tier T1 · Build step 09 · Status: Planned**

**Purpose:** Per-company settings (review policy, default language, print options, invoice terms) and the gapless number-series engine every document uses.

**Depends on:** [[Accounting]], [[Tenancy]]

**Used by:** [[Client Portal]] (company review policy on the client home), [[Purchase]], [[Review Pipeline]], [[Sales]]

**Permission keys:** `settings.view|edit` — company scope

**Feature record:** `docs/features/company-settings-number-series/v1.md`. Plan: `docs/product-plan.md`. Roadmap: [[Module Roadmap]].

**Requirements brief (2026-12-26):** Entry rules for each kind of entry (`/settings/entry-rules`), applied by [[Sales]], [[Purchase]], [[Banking]] and [[Accounting]]; Signature on documents (`/settings/printing?view=signature`). Built, not merged. Tickets T-6502, T-6510. Record: `docs/features/accounts-and-entries-extras/v2.md`.
