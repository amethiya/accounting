---
tags: [module, backend]
status: not-started
updated: 2026-10-21
---

# Review Pipeline

**M40 · Tier T1 · Build step 10 · Status: Planned**

**Purpose:** One engine that carries every client document from draft to submitted to approved and posted (or returned with a comment), records every transition and every reviewer edit, and posts through the single accounting path on approval.

**Depends on:** [[Accounting]], [[Company Settings and Number Series]], [[Practice Access]]

**Used by:** [[Approval Rules]], [[Banking]], [[Client Portal]], [[Expenses]], [[Inventory]], [[Mobile App]], [[Notifications]], [[Practice Review Queue]], [[Purchase]], [[Sales]]

**Permission keys:** `<module>.create` submit · `<module>.edit` edit/withdraw · `<module>.approve` approve/reject — company scope, reached from ca_firm scope via M39

**Feature record:** `docs/features/review-pipeline/v1.md`. Plan: `docs/product-plan.md`. Roadmap: [[Module Roadmap]].

