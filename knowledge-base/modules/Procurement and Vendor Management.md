---
tags: [module, backend, proposed]
status: proposed
---

# Procurement & Vendor Management

**Purpose:** Proposed extension beyond PRD v1.2 — approved by the product owner on 2026-08-25 to round out ERP scope for white-label resale to accountants and their SMB clients. Not sourced from the PRD. Sits *above* [[Purchase]]: a requisition → purchase-order → goods-receipt → three-way-match workflow, vendor master extensions, an external vendor portal, and approval routing — [[Purchase]] itself keeps owning the bill and ITC capture, unchanged.

## Feature detail

- **Purchase requisition (PR):** an internal request to buy, raised by a department/user, routed for approval before it can become a PO.
- **Purchase order (PO):** vendor, items, quantities, rates, delivery terms, its own number series; an approval workflow (single or multi-level, amount-based thresholds) gates release to the vendor.
- **Goods receipt note (GRN):** records physical receipt against a PO (full or partial) and updates [[Inventory]] stock *on receipt*, deliberately separated from "bill received" — a standard procurement control that PR/PO/GRN alone don't touch [[Accounting]] at all; only the resulting bill does.
- **Three-way match:** PO vs GRN vs the vendor bill (created in [[Purchase]]) checked for quantity/rate variance before the bill is approved for payment. Variances are flagged, never silently auto-corrected — the same "never auto-correct" discipline [[Accounting]] applies to unbalanced vouchers.
- **Vendor master extensions:** layered on top of [[Masters]]'s party record — vendor rating (delivery/quality score), payment terms (net-30/45/60), preferred/blacklisted status, multiple vendor contacts.
- **Vendor portal:** a scoped external view — the same white-label/CA-workspace-adjacent pattern this codebase already uses — where a vendor sees only their own POs, acknowledges GRNs, uploads bills, and tracks payment status, tenant-scoped to their own records.
- **Approval workflow:** a configurable approver chain by PO value band. Proposed here as this module's first consumer of a reusable "approvals" capability that other modules (e.g. [[Fixed Assets]] disposal) could plug into later — not designed as a shared module in this pass.
- **Reports:** PO register, GRN register, PO-vs-GRN-vs-bill variance report, vendor scorecard, open-PO ageing.

**Lives in (proposed):** `Backend/api/src/modules/procurement`

**Depends on:** [[Masters]] (vendor party, items), [[Purchase]] (the bill leg of the three-way match; ITC capture stays owned there), [[Inventory]] (stock update on GRN), [[RBAC]] (approval roles), [[Tasks]] (approval reminders)

**Used by:** [[Purchase]] (a bill can reference an open PO/GRN for matching), [[Inventory]], [[Reports]]

**Key tables (proposed):** `purchase_requisitions`, `purchase_orders`, `po_lines`, `grns`, `grn_lines`

**Permission module key:** `procurement` — proposed, not yet in HANDOFF §5.2's module list.

**Status:** Proposed — not yet sequenced into a build phase; awaiting an architect ticket to formalize scope, and specifically the boundary with [[Purchase]], and phase placement.

**Portal:** User Portal *(judgment call)* — the vendor portal is a separate scoped external surface, not `Frontend/admin`; `architect` decides at ticket time whether it's a route group inside `Frontend/web` or its own app.

**Build sequence:** Phase 7.5 (proposed slot) — see docs/feature-roadmap.md §4.2 for the dependency reasoning (GRN needs Inventory, Phase 7); recommendation pending product-owner confirmation, not a decision.
