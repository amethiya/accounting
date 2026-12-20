---
tags: [module, backend, proposed]
status: proposed
---

# Multi-Currency & Export Billing

**Purpose:** Proposed extension beyond PRD v1.2 — approved by the product owner on 2026-08-25 to round out ERP scope for white-label resale to accountants and their SMB clients. Not sourced from the PRD. Foreign-currency invoicing and billing, exchange-rate management, realized/unrealized gain-loss on settlement and period-end revaluation, and export-invoice GST compliance — designed to ride on top of [[Sales]]/[[Purchase]] rather than duplicate their invoice/bill machinery.

## Feature detail

- **Currency master:** supported foreign currencies, each carrying its conversion relationship to the home currency (INR).
- **Exchange rate source:** manual daily rate entry per currency, or an external rate-feed adapter (e.g. an RBI reference-rate source) behind an interface — mirrors [[GST]]'s GSP-adapter pattern: pluggable, no vendor chosen yet, mockable locally.
- **Foreign-currency invoice/bill:** the [[Sales]]/[[Purchase]] invoice form extended with a currency and an invoice-date exchange rate; line amounts are entered in the foreign currency, and the invoice's INR value (at the posting rate) is what lands in [[Accounting]].
- **Realized gain/loss:** when a payment is received/made against a foreign-currency invoice and the settlement-date rate differs from the invoice-date rate, the difference posts as a realized forex gain/loss journal via `postVoucher()`.
- **Unrealized (period-end) gain/loss:** open foreign-currency receivables/payables are revalued at the period-end closing rate; a translation-adjustment journal books the unrealized gain/loss — reversed at the start of the next period per standard practice, configurable by company policy.
- **Export invoice compliance:** an export-of-goods/services invoice type with two GST treatments — zero-rated under LUT (no IGST charged) or "with payment of IGST" (refund route). The company's LUT number/validity is captured on its GST profile; the export invoice carries the required declaration text and shipping-bill/port-code fields for customs reference — ties directly into [[GST]]'s tax-treatment logic rather than reimplementing it.
- **Reports:** forex gain/loss summary, foreign-currency outstanding (shown in both original currency and INR), export invoice register.

**Lives in (proposed):** `Backend/api/src/modules/multicurrency`

**Depends on:** [[Sales]] and [[Purchase]] (foreign-currency invoice/bill lines), [[Accounting]] (`postVoucher()` for FX invoices and realized/unrealized gain-loss journals), [[GST]] (LUT/zero-rated treatment, export declaration), [[Masters]] (foreign party records), [[Reports]]

**Used by:** [[Sales]], [[Purchase]], [[GST]], [[Reports]]

**Key tables (proposed):** `currencies`, `exchange_rates`, `fx_revaluation_runs`

**Permission module key:** `multicurrency` — proposed, not yet in HANDOFF §5.2's module list.

**Status:** Proposed — not yet sequenced into a build phase; awaiting an architect ticket to formalize scope and phase placement.

**Portal:** User Portal

**Build sequence:** Phase 5.5 (proposed slot) — see docs/feature-roadmap.md §4.2 for the dependency reasoning; recommendation pending product-owner confirmation, not a decision.
