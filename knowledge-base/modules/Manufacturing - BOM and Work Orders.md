---
tags: [module, backend, proposed]
status: proposed
---

# Manufacturing — BOM & Work Orders

**Purpose:** Proposed extension beyond PRD v1.2 — approved by the product owner on 2026-08-25 to round out ERP scope for white-label resale to accountants and their SMB clients. Not sourced from the PRD. Bill of materials and work orders that convert raw-material [[Inventory]] stock into finished-goods stock, with basic production costing — explicitly not a full standard-costing/variance-analysis engine.

## Feature detail

- **BOM (bill of materials):** a finished-good item (from [[Masters]]/[[Inventory]]) with a list of component raw-material items and quantity-per-unit. Supports multi-level BOMs (a sub-assembly that is itself a finished good used as a component elsewhere), with a cycle check since a BOM graph must stay acyclic.
- **Work order:** a production run — finished-good item, quantity to produce, target date, and a BOM *snapshot* taken at creation, so a later BOM edit doesn't silently reshape an in-progress work order's costing.
- **Material issue:** starting a work order issues raw materials from [[Inventory]] stock (component qty × work-order qty) as a stock-out transaction, valued at Inventory's existing valuation method (FIFO/weighted average, per [[Inventory]]'s note).
- **Production/finished-goods receipt:** completing a work order books finished-goods stock in as a stock-in transaction against [[Inventory]], valued at computed production cost.
- **Basic production costing:** finished-goods unit cost = (raw-material cost consumed + a manually entered/allocated overhead amount) ÷ quantity produced. No standard-costing or variance-analysis system is designed here — deliberately basic, not a job-shop costing engine.
- **Wastage/scrap:** an optional scrap quantity recorded on work-order completion, valued and either written off or tracked as scrap stock.
- **Reports:** BOM cost roll-up (what a finished good should cost to make at current raw-material rates), work-order status list, production cost variance (planned vs actual material consumed), raw-material vs finished-goods stock movement (reads [[Inventory]]).

**Lives in (proposed):** `Backend/api/src/modules/manufacturing`

**Depends on:** [[Inventory]] (raw-material stock-out, finished-goods stock-in, valuation), [[Masters]] (items), [[Accounting]] (stock valuation entries for material issue / finished-goods receipt, the same posting path [[Inventory]] already uses)

**Used by:** [[Inventory]], [[Reports]]

**Key tables (proposed):** `boms`, `bom_lines`, `work_orders`, `work_order_material_issues`

**Permission module key:** `manufacturing` — proposed, not yet in HANDOFF §5.2's module list.

**Status:** Proposed — not yet sequenced into a build phase; awaiting an architect ticket to formalize scope and phase placement.

**Job work** (T-5802, built, not merged): material sent to a workshop, or a customer's material worked on here, with a count of what is still out. Uses [[Inventory]] for the stock. See `docs/features/job-work/v2.md`.

**Portal:** User Portal

**Build sequence:** Phase 9 (proposed slot) — see docs/feature-roadmap.md §4.2 for the dependency reasoning; recommendation pending product-owner confirmation, not a decision. Also blocked on open question #4 (FIFO vs weighted average, and per-company configurability).
