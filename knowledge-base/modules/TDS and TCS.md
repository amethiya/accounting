---
tags: [module, backend]
status: built
updated: 2026-12-23
---

# TDS and TCS

**M13 · Tier T3 · Status: Built, not merged (T-4901, T-4902)**

**Purpose:** Deduct and track TDS on payments and TCS on sales by section, with working reports for quarterly returns (no filing).

**Depends on:** [[Banking]], [[Purchase]], [[Expenses]], [[Sales]], [[Accounting]]

**Used by:** [[Payroll and HR]]

**Permission keys:** `tds.view`, `tds.create`, `tds.edit`, `tds.export`

**Feature record:** `docs/features/tds-tcs/v2.md`. Plan: `docs/product-plan.md`. Roadmap: [[Module Roadmap]].

**Tax customers held back (T-5502):** `/tds/held-back` records tax a customer deducted before paying, takes it off the [[Sales]] invoice through [[Banking]] settlements, and keeps the proof. Built, not merged. Ticket: `docs/tickets/T-5502-customer-held-back-tax.md`.
