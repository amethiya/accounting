---
tags: [module, backend, transactional]
status: done
---

# Inventory

**Re-plan 2026-10-21:** inventory core (godowns, stock ledger, transfers, adjustments) moves to step 12, ahead of [[Sales]]; stock transfers are reviewable via the [[Review Pipeline]].

**Purpose (PRD §4.7, "stock that updates itself from sales and purchases"):** Real-time stock per item; multi-warehouse/godown stock; stock transfers & adjustments; low-stock alerts; stock valuation (FIFO / weighted average — PRD lists both without picking one or addressing per-company configurability, still open, see `docs/open-questions.md` #4); stock summary & movement reports. A Store/Inventory User sees this module with no money-related screens at all (PRD is explicit here, not just HANDOFF's summary).

## As built (step 12, 2026-10-23)

Core is built and reviewed (T-1201..T-1205, T-1207..T-1209); record in `docs/features/inventory/v2.md`. Godowns (one default each; second godown needs the `multi_godown` feature), an append-only stock ledger with a single writer (`recordMovements`, stock sources registered per owning module), reviewable stock transfers and adjustments (the [[Review Pipeline]] adapters `stock_transfer` and `stock_adjustment`, numbers from [[Company Settings and Number Series]]), valuation derived on read (weighted average by default, FIFO selectable, per financial year), stock summary, by-godown and item-ledger reads, and Store User item create/edit through `/inventory/items` with cost and rate fields hidden unless the caller holds `accounting.view` (sale rate: also `sales.view`). Stock posts **no vouchers** (Q-INV-07: PO chose periodic, Tally-style); [[Accounting]] is called only for the document-date and period-lock check. An item guard registered with [[Masters]] blocks turning an item with movements into a service or deactivating one with stock. Not built: T-1206 stock value in the books (to be re-ticketed as a periodic closing-stock figure with [[Reports]]), stock report screens and exports, report screens; [[Sales]] and [[Purchase]] movements are built (`sale_out`, `challan_out`, `sales_return_in`, `purchase_in`, `purchase_return_out`).

## Feature detail

- **Real-time stock per item** — updates automatically as [[Sales]] and [[Purchase]] post (module `For:` line, §4.7); this module never holds its own separate "sale" or "purchase" entry point, it's driven by those two modules' postings.
- **Multi-warehouse/godown stock** — the PRD names this capability and expects a "Godown-wise stock" report to exist (§5, Inventory group) but never gives a Godown/Warehouse master its own field table anywhere in §4.2 or §4.7 — no name/code/address fields specified. That's a real gap for the Phase 7 schema; logged as open question #15.
- **Stock transfers & adjustments** — named in §4.7's capability list; no workflow detail (approval step, reason codes) beyond the phrase itself.
- **Low-stock alerts** — tied to the Item master's `reorder level` field (see below); PRD doesn't specify the alert channel (in-app only vs. email/WhatsApp) or threshold-crossing behaviour beyond the existence of the alert.
- **Stock valuation: FIFO or weighted average** — §4.7 lists both methods without choosing one or saying whether it's a per-company setting. Still open, see `docs/open-questions.md` #4.
- **Item master fields** (owned by [[Masters]], §4.2, but this is the data this module operates on): name*, unit*, HSN*, GST rate*, sale rate, purchase rate, opening stock, reorder level. Bulk import from Excel; export to Excel (§4.2's general Masters capability, applies to items too).
- **Store/Inventory User boundary** — this role "sees this module without any money-related screens" (§4.7's own words) — no cost/rate/valuation figures, stock quantities only. This is a PRD-stated UI/permission constraint, not just an inference (contrast with the field-level-permission gap noted in `docs/open-questions.md`'s "A limitation worth naming" section, which is about *how* to enforce it, not *whether* it's required).

## Reports this module feeds (PRD §5, "Inventory" report group)

Stock summary · Stock movement (item ledger) · Stock valuation · Low-stock list · Godown-wise stock.

**Lives in:** `Backend/api/src/modules/inventory`

**Depends on:** [[Masters]] (items, and the item-change guard hook), [[Accounting]] (document-date and period-lock check only; no stock vouchers, Q-INV-07 A), [[Review Pipeline]] (transfers and adjustments are reviewable types), [[Company Settings and Number Series]] (document numbers, `inventory` and `multi_godown` feature flags)

**Used by:** [[Sales]] and [[Purchase]] (stock movement on invoice/bill, via `recordMovements`), [[Reports]] (stock reports and closing stock from valuation), [[Procurement and Vendor Management]], [[POS]], [[Manufacturing - BOM and Work Orders]]

**Permission module key:** `inventory`. Store/Inventory User role sees inventory only — no monetary screens (HANDOFF §5.3).

**Status:** Done (core, reviewer PASS, uncommitted in the working tree) — PRD M5 / Phase 7. T-1206 (stock value in the books) is not built; Q-INV-07 is decided as periodic.

**Batches, expiry dates and serial numbers** (T-5801, built, not merged): an item can be kept by batch or serial number; every document that moves stock can name them. See `docs/features/stock-batches/v2.md`.

**Item groups, second unit, free goods, barcodes and labels, packing material, value method per item, stock counting** (T-6601 to T-6607, built, not merged): see `docs/features/stock-extras/v2.md`. [[Sales]] and [[Purchase]] lines carry the unit and the free goods; [[POS]] reads the same barcodes.

**Portal:** User Portal

**Build sequence:** Phase 7 (HANDOFF §8 / roadmap §4.1); gates Procurement & Vendor Management's 7.5 slot (GRN needs stock) and Manufacturing's Phase 9 slot.
