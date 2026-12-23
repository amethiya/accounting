---
tags: [module, backend]
status: not-started
updated: 2026-10-21
---

# Approval Rules

**M20 · Tier T3 · Build step 27+ · Status: Planned**

**Purpose:** Configuration on the review engine: multi-level approval chains and value-band rules (e.g. bills over ₹1 lakh need the CA Manager).

**Depends on:** [[Review Pipeline]]

**Used by:** —

**Permission keys:** `<module>.approve`; rule admin `settings.edit`

**Feature record:** `docs/features/approval-rules/v2.md`. Plan: `docs/product-plan.md`. Roadmap: [[Module Roadmap]].


**Built (T-5301):** `approval_rules` and `approval_rule_steps` (migration 0053). The chain is copied onto the review item at submission; each level needs a different person; matching documents cannot be posted directly.
