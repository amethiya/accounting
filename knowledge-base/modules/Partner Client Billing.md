---
tags: [module, backend]
status: in-review
updated: 2026-12-23
---

# Partner Client Billing

**M43 · Tier T2 · Build step 24 · Status: Built, in review**

**Purpose:** Partners define retail plans for their clients from their own wholesale entitlements, assign them, issue subscription invoices and collect through the mock gateway or mark them paid.

**As built (2026-12-23):** a partner is the seller in the same plans, subscriptions and bills as the platform. It can only sell what its own plan includes. Its bills become draft invoices in its own company, through [[Sales]].

**Depends on:** [[Subscriptions]], [[Partner Onboarding]], [[Sales]]

**Used by:** —

**Permission keys:** `plans.*` at partner scope (Partner Admin); Partner Staff view

**Feature record:** `docs/features/partner-client-billing/v2.md`. Plan: `docs/product-plan.md`. Roadmap: [[Module Roadmap]].

