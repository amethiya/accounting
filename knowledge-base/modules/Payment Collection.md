---
tags: [module, backend]
status: in-review
updated: 2026-12-23
---

# Payment Collection

**M22 · Tier T3 · Build step 27+ · Status: Built, waiting for review**

**Purpose:** Print a UPI code on unpaid invoices, and show it on the shared invoice page ([[Integrations]], M23), so customers can pay. The amount is the balance due from [[Banking]]. No gateway is called and a payment is not detected: the receipt is recorded by hand.

**Depends on:** [[Banking]], [[Sales]]

**Used by:** —

**Permission keys:** `sales.share`

**Feature record:** `docs/features/payment-collection/v2.md`. Plan: `docs/product-plan.md`. Roadmap: [[Module Roadmap]].

