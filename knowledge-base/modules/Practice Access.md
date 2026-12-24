---
tags: [module, backend]
status: not-started
updated: 2026-10-21
---

# Practice Access

**M39 · Tier T0 · Build step 06 · Status: Planned**

**Purpose:** Lets CA-firm and partner roles reach the client companies they are engaged on (fixing open question #34), with staff-to-client assignment, a client-side 'who has access to my books' screen with revoke, a paginated company discovery list, and the PRD §2.4 permission seed reconciliation.

**Depends on:** [[Tenancy]]

**Used by:** [[CA Workspace]], [[Client Portal]], [[Company and User Management]], [[Partner Onboarding]], [[Review Pipeline]], [[Subscriptions]]

**Permission keys:** Engagement admin: `company.create|edit` at ca_firm scope (CA Owner) — Q-ROLE-02; Staff assignment: `users.edit` at ca_firm scope; Client revoke: `users.edit` at company scope (Business Owner) — Q-ROLE-03

**Feature record:** `docs/features/practice-access/v1.md`. Plan: `docs/product-plan.md`. Roadmap: [[Module Roadmap]].

