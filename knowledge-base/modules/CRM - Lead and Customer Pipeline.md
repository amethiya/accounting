---
tags: [module, backend, proposed]
status: proposed
---

# CRM — Lead & Customer Pipeline

**Purpose:** Proposed extension beyond PRD v1.2 — approved by the product owner on 2026-08-25 to round out ERP scope for white-label resale to accountants and their SMB clients. Not sourced from the PRD. A lightweight pre-sales pipeline that deliberately reuses [[Tasks]] for follow-ups and [[Masters]] for the resulting customer record rather than building parallel systems, and hands a won lead straight into a first [[Sales]] quotation.

## Feature detail

- **Lead capture:** manual entry, or a public web-to-lead form (name, company, phone, email, source: referral/website/walk-in/ad); lead owner assignment.
- **Pipeline stages:** a configurable Kanban-style pipeline (New → Contacted → Qualified → Proposal Sent → Won/Lost) with drag-and-drop stage moves and stage-change history, feeding a conversion-funnel report.
- **Follow-up tasks:** each lead can spawn follow-up tasks (call back, send proposal) that are literal [[Tasks]] records tagged to the lead — not a parallel task system.
- **Lead-to-customer conversion:** reaching "Won" creates (or links to an existing) party record in [[Masters]], carrying over contact details rather than re-keying data Masters already models.
- **First quotation:** one click from a qualified/won lead creates a draft quotation in [[Sales]] (which already models quotation → invoice conversion), pre-filled with the lead's party and any discussed items.
- **Reports:** pipeline funnel/conversion-rate report, lead-source effectiveness, sales-rep-wise lead load, lost-lead reasons.

**Lives in (proposed):** `Backend/api/src/modules/crm`

**Depends on:** [[Masters]] (party creation on conversion), [[Sales]] (first quotation creation), [[Tasks]] (follow-up tasks), [[RBAC]] (lead ownership/visibility by role)

**Used by:** [[Sales]], [[Masters]], [[Reports]]

**Key tables (proposed):** `leads`, `lead_stage_history`, `lead_sources`

**Permission module key:** `crm` — proposed, not yet in HANDOFF §5.2's module list.

**Status:** Proposed — not yet sequenced into a build phase; awaiting an architect ticket to formalize scope and phase placement.

**Portal:** User Portal — the public web-to-lead form is an unauthenticated endpoint, not an admin surface.

**Build sequence:** Phase 3.5 (proposed slot) — see docs/feature-roadmap.md §4.2 for the dependency reasoning; recommendation pending product-owner confirmation, not a decision. Flagged conflict: follow-up tasks depend on [[Tasks]] (Phase 6) — the recommendation is to build at 3.5 with follow-ups deferred to a small follow-on ticket once Phase 6 lands.
