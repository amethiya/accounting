---
tags: [module, backend]
status: built
updated: 2026-10-21
---

# Custom Roles

**M48 · Tier T3 · Build step 27+ · Status: Built (T-5305)**

**Purpose:** Clone a built-in role and adjust it, or build one from scratch, and let partners choose which roles their clients may use (PRD §2.3, §2.5).

**Depends on:** [[RBAC]], [[Subscriptions]]

**Used by:** —

**Permission keys:** `roles.create|edit|delete` — company, ca_firm, partner scope

**Feature record:** `docs/features/custom-roles/v2.md`. Plan: `docs/product-plan.md`. Roadmap: [[Module Roadmap]].

**Built (T-5305):** Companies and CA firms copy a ready-made role and adjust it; partners choose which ready-made roles their clients may give. A role stays inside the company or firm that made it, and nobody can give a right they lack.

