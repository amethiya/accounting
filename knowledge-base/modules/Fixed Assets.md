---
tags: [module, backend, proposed]
status: proposed
---

# Fixed Assets

**Purpose:** Proposed extension beyond PRD v1.2 — approved by the product owner on 2026-08-25 to round out ERP scope for white-label resale to accountants and their SMB clients. Not sourced from the PRD; designed here against standard Indian fixed-asset accounting practice. An asset register with dual-book depreciation (Companies Act books vs Income Tax Act block-of-assets), disposal/sale handling, and depreciation posting through the single accounting path — the same discipline [[Accounting]] already enforces for every other transactional module.

## Feature detail

- **Asset register:** asset code, description, category, location/cost centre, acquisition date, cost, vendor/source bill, useful life, salvage value, depreciation method (SLM/WDV), rate.
- **Asset categories:** predefined categories (Building, Plant & Machinery, Furniture & Fixtures, Vehicles, Computers, Intangibles) carrying a default Companies Act Schedule II useful life *and* a default Income Tax Act block-of-assets WDV rate; a company can override both per asset.
- **Dual depreciation books:** book depreciation (Companies Act, SLM or WDV, drives the balance sheet) tracked in parallel with tax depreciation (Income Tax Act, block-of-assets WDV, half-rate for assets held under 180 days in the year of purchase) — a CA firm needs both to reconcile book profit to taxable income, so the register carries both schedules rather than picking one.
- **Depreciation run:** a period-end batch (monthly/quarterly/annual, per company policy) computes depreciation per asset per book and posts one consolidated journal voucher via [[Accounting]]'s `postVoucher()` (Depreciation A/c Dr, Accumulated Depreciation A/c Cr) — this module never writes a voucher directly, matching HANDOFF §3.1's single-posting-path rule.
- **Disposal/sale:** records sale value, computes gain/loss against written-down value, and posts a disposal journal (removes the asset cost and its accumulated depreciation, books the gain/loss) — again only via `postVoucher()`.
- **Asset-wise reports:** asset register, depreciation schedule (book vs tax), additions/disposals for the period, net block report.

**Lives in (proposed):** `Backend/api/src/modules/fixedassets`

**Depends on:** [[Accounting]] (`postVoucher()` for depreciation and disposal journals), [[Masters]] (vendor/party on acquisition), [[Purchase]] (an asset is often acquired via a purchase bill — optional link, not a requirement), [[Reports]] (asset reports surfaced there)

**Used by:** [[Reports]], [[Accounting]] (net block ultimately reads through the ledgers this module posts to)

**Key tables (proposed):** `asset_categories`, `assets`, `depreciation_entries`, `asset_disposals`

**Permission module key:** `fixedassets` — proposed, not yet in HANDOFF §5.2's module list.

**Status:** Proposed — not yet sequenced into a build phase; awaiting an architect ticket to formalize scope and phase placement.

**Portal:** User Portal

**Build sequence:** Phase 3.5 (proposed slot) — see docs/feature-roadmap.md §4.2 for the dependency reasoning; recommendation pending product-owner confirmation, not a decision.
