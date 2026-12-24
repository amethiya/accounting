---
tags: [module, backend]
status: built
updated: 2026-12-23
---

# Notifications

**M16 · Tier T2 · Build step 26 · Status: Built, not reviewed**

**Purpose:** In-app notifications and email (through a local transport) for review events, document requests, due payments and compliance dates.

**Depends on:** [[Review Pipeline]], [[Sales]], [[Client Portal]] (request events), [[Payment Tracking]], GST return periods

**Used by:** [[Integrations]]

**Permission keys:** Self-service (own notifications) — Q-ROLE-06

**Feature record:** `docs/features/notifications/v2.md`. Ticket: T-2601. Email is written to a local folder until a mail provider is chosen. Plan: `docs/product-plan.md`. Roadmap: [[Module Roadmap]].

