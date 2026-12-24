---
tags: [module, backend, proposed]
status: proposed
---

# Project & Job Costing

**Purpose:** Proposed extension beyond PRD v1.2 — approved by the product owner on 2026-08-25 to round out ERP scope for white-label resale to accountants and their SMB clients. Not sourced from the PRD. Introduces "project/job" as a costing dimension that rides along existing transactional modules — mirroring how [[GST]] tax lines "ride on vouchers" rather than owning a parallel ledger — plus time tracking and billing tracked cost back into a client invoice.

## Feature detail

- **Project master:** project/job code, name, client (party), start/end date, budget, billing type (fixed-fee / time-and-material / milestone), status.
- **Costing dimension:** an optional `project_id` tag on voucher lines (via [[Accounting]]), expense entries ([[Expenses]]), and purchase bill lines ([[Purchase]]) — any transactional module can attribute a line to a project without this module owning that module's data.
- **Time tracking:** team members log hours against a project (and optionally a specific task), against a billable rate card where relevant; the underlying task list is [[Tasks]]'s, not a parallel system.
- **Expense/purchase allocation:** an expense claim or purchase bill line tagged to a project rolls into that project's cost total.
- **Project-wise P&L:** revenue (invoices tagged to the project) minus allocated cost (time cost + tagged expenses + tagged purchases), live and drillable to the source voucher the same way [[Accounting]]'s other P&L views are.
- **Client billing:** converts tracked time/expense into a [[Sales]] invoice (time-and-material billing), per entry or as a milestone lump sum; an unbilled time/expense report shows what's ready to invoice.
- **Reports:** project P&L, budget-vs-actual, unbilled time & expense, resource utilization (hours logged per person per project).

**Lives in (proposed):** `Backend/api/src/modules/projects`

**Depends on:** [[Accounting]] (the `project_id` tag on voucher lines, reads for P&L), [[Masters]] (client party), [[Tasks]] (time entries against tasks), [[Expenses]] (project-tagged expense claims), [[Purchase]] (project-tagged bill lines), [[Sales]] (billing tracked time/cost into an invoice)

**Used by:** [[Sales]] (an invoice line can originate from unbilled project time/expense), [[Reports]]

**Key tables (proposed):** `projects`, `project_time_entries`, `project_cost_allocations`

**Permission module key:** `projects` — proposed, not yet in HANDOFF §5.2's module list.

**Status:** Proposed — not yet sequenced into a build phase; awaiting an architect ticket to formalize scope and phase placement.

**Portal:** User Portal

**Build sequence:** Phase 6.5 (proposed slot) — see docs/feature-roadmap.md §4.2 for the dependency reasoning (time tracking is built on [[Tasks]] records, Phase 6); recommendation pending product-owner confirmation, not a decision. Its `voucher_lines` costing-dimension column decision must be taken in Phase 3 regardless of when this module itself is built (roadmap §1.2).
