---
tags: [module, backend, proposed]
status: proposed
---

# POS (Point of Sale)

**Purpose:** Proposed extension beyond PRD v1.2 — approved by the product owner on 2026-08-25 to round out ERP scope for white-label resale to accountants and their SMB clients. Not sourced from the PRD. A fast retail billing surface that is deliberately *not* a parallel billing engine — a POS sale is a [[Sales]] invoice created through a speed-optimized entry screen, posting through the exact same [[Sales]] → [[Accounting]] path as any other invoice.

## Feature detail

- **Retail billing screen:** a touch-optimized item grid plus barcode/SKU quick search, cart, quantity/discount edit, running total. This is a UI variant, not a new domain object — under the hood it creates the same invoice [[Sales]] would, with the same GST calculation and the same [[Inventory]] stock movement.
- **Tender split:** a single sale can be paid across multiple tenders (cash + UPI + card) in one transaction; each tender line maps to the correct bank/cash ledger on posting.
- **Shift / day-close:** a cashier opens a shift with an opening cash float; sales during the shift roll up; the shift closes with counted-cash reconciliation against expected cash (opening float + cash tenders − cash refunds). A variance is flagged, never silently absorbed — the same "never auto-correct" posture [[Accounting]] applies to unbalanced vouchers — and can optionally be posted as its own cash-variance entry.
- **Quick returns/refunds:** a barcode/invoice-lookup return flow that reuses [[Sales]]'s existing sales-return capability rather than a separate POS return path.
- **Offline-tolerant behavior:** the billing screen keeps queuing sales locally through a brief connectivity drop and syncs once connectivity returns. This is explicitly *not* full offline-first — no offline conflict resolution is designed here; it tolerates minutes of flaky retail Wi-Fi, not extended offline operation. A real offline-sync/conflict spec would need its own design pass before this is built.
- **Reports:** shift/day-close cash reconciliation report, tender-mix summary, POS sales register (a filtered view of the same Sales register).

**Lives in (proposed):** `Backend/api/src/modules/pos`

**Depends on:** [[Sales]] (a POS sale IS a Sales invoice, just a different entry surface — reuses invoice creation, GST calc, stock movement), [[Accounting]] (via [[Sales]]'s `postVoucher()` — POS never posts directly), [[Banking]] (cash/card/UPI tender reconciliation to bank/cash ledgers), [[Inventory]] (stock movement on sale), [[GST]] (tax calc, same as any Sales invoice), [[Masters]] (walk-in/quick customer, items)

**Used by:** [[Reports]] (POS sales register is a filtered Sales register, plus a new shift-reconciliation report)

**Key tables (proposed):** `pos_shifts`, `pos_tender_lines` — the invoice itself lives in [[Sales]]'s own tables; POS does not duplicate invoice storage.

**Permission module key:** `pos` — proposed, not yet in HANDOFF §5.2's module list.

**Status:** Proposed — not yet sequenced into a build phase; awaiting an architect ticket to formalize scope and phase placement.

**Portal:** User Portal

**Build sequence:** Phase 9 (proposed slot) — see docs/feature-roadmap.md §4.2 for the dependency reasoning; recommendation pending product-owner confirmation, not a decision. Needs its own offline-sync/conflict design pass as a prerequisite, per roadmap §4.2.
