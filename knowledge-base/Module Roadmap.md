---
tags: [moc, roadmap]
status: in-force
updated: 2026-10-29
---

# Module Roadmap

Per-feature status, what exists and what is pending: [[Feature Status Register]] (verified against code 2026-10-22).

Re-baselined on **2026-10-21** for the commercial white-label SaaS direction. The master plan is `docs/product-plan.md`. Each entry has a feature record in `docs/features/<slug>/v1.md` (index: `docs/features/README.md`). PO decisions pending: `docs/product-questions.md` (each runs on its marked default).

IDs M0–M37 are unchanged, so earlier tickets, PROGRESS and memory still resolve. M38–M49 are new. M0 is split into M0.1–M0.6. **Build step** is the order we build in (product-plan §9). It is not the ID. Ticket numbers follow the step: T-05xx is step 05.

Rules in force: one module at a time, no PO stop between modules (decision 2026-10-21); tests paused (verification = lint + typecheck + build + live check + `reviewer`); web and admin themes separate.

## Build order from here

| Step | Module(s) |
|---|---|
| 04 | M2 close-out ([[Statement Engine]]) — T-0412 |
| 05 | M38 [[i18n and Motion]] — T-0501…T-0504 |
| 06 | M39 [[Practice Access]] (fixes #34) |
| 07 | M45 [[Company and User Management]] |
| 08 | M3 [[Accounting]] |
| 09 | M4 [[Company Settings and Number Series]] |
| 10 | M40 [[Review Pipeline]] |
| 11 | M41 [[Practice Review Queue]] |
| 12 | M14 [[Inventory]] (core) |
| 13 | M5 [[Sales]] |
| 14 | M6 [[Purchase]] |
| 15 | M7 [[Expenses]] |
| 16 | M8 [[Banking]] |
| 17 | M9 [[Reports]] + M49 [[Payment Tracking]], Done 2026-10-29 |
| 18 | M42 [[Client Portal]], Done 2026-10-26 |
| 19 | M12 [[GST]] working data, Done 2026-10-29 (practice board web screen T-1915 deferred to Phase 2) |
| 20 | M11 [[Year-End Closing]] + M47 [[ITR Working Papers]] |
| 21 | M15 [[Integrations]] (imports/exports) |
| 22 | M26 [[Subscriptions]] |
| 23 | M27 [[Branding]], Done 2026-10-29; M44 [[Partner Onboarding]] still Planned |
| 24 | M43 [[Partner Client Billing]] |
| 25 | M46 [[Admin Portal Core]] |
| 26 | M18 [[CA Workspace]], M19 [[Tasks]], M16 [[Notifications]], M17 [[Document Vault]] (one step each) |
| 40 | UX: professional redesign of both portals ([[Theme System]]), Done 2026-10-25 |
| 41 | SEARCH: feature search and in-app guides, both portals ([[Feature Search]]), Done 2026-10-25 |
| 42 | FOLLOWUP: decision follow-ups for built modules ([[Banking]], [[Expenses]], [[Purchase]], [[File Retention]]); 18 of 20 tickets PASS 2026-10-25, T-4215 and T-4219 open |
| 27 | M10 [[Dashboard]], Done 2026-10-29 |
| 27+ | M48 [[Custom Roles]], M20 [[Approval Rules]], M13 [[TDS and TCS]], M22 [[Payment Collection]], M23, M24 [[AI Assistant]], M25 [[Consolidation]], M21 [[Budgets and Cost Centres]], M28–M36, M37 [[Mobile App]] |

## Tier 0: Prerequisite foundation

| ID | Module | Status | Step | Depends on |
|---|---|---|---|---|
| M0.1 | [[Auth]] — Auth — login, MFA and single active session | Done | built | — |
| M0.2 | [[RBAC]] — RBAC engine — 16 roles, fail-closed permissions | **Done** (T-0602 PRD matrix, T-0701 containment) | 06 (via M39) | M0.1 |
| M0.3 | [[Tenancy]] — Tenancy — companies, partners, CA firms, switching, RLS | **Done** (#34, #31, #24 fixed) | 06 (via M39) | M0.2 |
| M0.4 | [[Audit]] — Audit log — insert-only trail | **Done** (step 47: viewer, export, History, admin viewer) | 47 | M0.3 |
| M0.5 | [[Theme System]] — Theme system — per-portal brands, light and dark | Done | built | — |
| M0.6 | [[Permission-Aware UI]] — Permission-aware UI | Done | built | M0.2 |
| M38 | [[i18n and Motion]] — i18n foundation and motion system | **Done** (code, 2026-10-22) | 05 | M0.5 |
| M39 | [[Practice Access]] — Practice access and client engagements | **Done** (2026-10-22) | 06 | M0.3 |

## Tier 1: Core books

| ID | Module | Status | Step | Depends on |
|---|---|---|---|---|
| M1 | [[Masters]] — Masters | Done | built | M0.3, M0.6 |
| M2 | [[Statement Engine]] — Bank Statement Engine | **Done** (2026-10-22) | 04 | M1, M2.1 |
| M2.1 | [[Parser Service]] — Parser service (Python, extraction only) | Done | 04 | — |
| M3 | [[Accounting]] — Accounting — voucher engine and books | Partial (engine, API, statement posting, books web done; T-0807 in progress) | 08 | M1, M0.4 |
| M4 | [[Company Settings and Number Series]] — Company settings and number series | Backend done, UI pending (T-0903; uncommitted) | 09 | M0.3, M3 |
| M5 | [[Sales]] — Sales — quotation to invoice, challans and credit notes | **Done** (2026-10-23) | 13 | M3, M4, M40, M14 |
| M6 | [[Purchase]] — Purchase — bills, debit notes and ITC | Done (E2E) | 14 | M3, M4, M40, M14 |
| M7 | [[Expenses]] — Expenses | Done (E2E, core; recurring web built in step 42) | 15 | M3, M40, M2.1 |
| M8 | [[Banking]] — Banking — receipts, payments, contra, BRS, cheques | **Done** (2026-10-25; step 42 on-account matching added, T-4215 open) | 16 | M3, M2, M5, M6, M7, M40 |
| M9 | [[Reports]] — Core reports | **Done** (2026-10-29; cash flow built on Q-RPT-03 A, PO answer pending) | 17 | M3, M5, M6, M7, M8, M14 |
| M11 | [[Year-End Closing]] — Year-end closing and carry-forward | Planned | 20 | M3, M9 |
| M12 | [[GST]] — GST tax engine and return working data | Done (practice board web = Phase 2) | 19 | M5, M6 |
| M14 | [[Inventory]] — Inventory — godowns, stock ledger, transfers, valuation | Done (core; T-1206 pending) | 12 | M1, M3, M40 |
| M40 | [[Review Pipeline]] — Review pipeline — submit, review, post | In progress (T-1001/T-1002 built, unreviewed) | 10 | M3, M4, M39 |
| M41 | [[Practice Review Queue]] — Practice review queue | Planned | 11 | M40 |
| M45 | [[Company and User Management]] — Company and user management | In progress (API done; T-0705/T-0706 web) | 07 | M39 |
| M47 | [[ITR Working Papers]] — ITR working papers | Planned | 20 | M9, M11, M2 |
| M49 | [[Payment Tracking]] — Payment tracking — outstanding, ageing, reminders | **Done** (2026-10-26, `7c231e3`) | 17 | M5, M6, M8, M9 |

## Tier 2: Practice and SaaS essentials

| ID | Module | Status | Step | Depends on |
|---|---|---|---|---|
| M10 | [[Dashboard]] — Dashboard and KPIs | Done (E2E) | 27 | M9, M12, M40, M41 |
| M15 | [[Integrations]] — Imports and exports — Tally, BUSY, Miracle, smart import, backups | Planned | 21 | M3, M9 |
| M16 | [[Notifications]] — Notifications and reminders | Planned | 26 | M40, M5 |
| M17 | [[Document Vault]] — Document vault and document requests | Planned | 26 | M3 |
| M18 | [[CA Workspace]] — CA Workspace — multi-client control room | Planned | 26 | M39, M41, M19 |
| M19 | [[Tasks]] — Tasks and compliance calendar | Planned | 26 | M0.3 |
| M26 | [[Subscriptions]] — Subscriptions and entitlements | Planned | 22 | M0.3, M39 |
| M27 | [[Branding]] — Branding and white-label | Done (E2E) | 23 | M0.5 |
| M42 | [[Client Portal]] — Client portal experience | Done | 18 | M40, M39, M17 |
| M43 | [[Partner Client Billing]] — Partner → client billing | Planned | 24 | M26 |
| M44 | [[Partner Onboarding]] — White-label partner onboarding | Planned | 23 | M27, M26, M39 |
| M46 | [[Admin Portal Core]] — Admin portal core | Planned | 25 | M26 |

## Tier 3: Growth

| ID | Module | Status | Step | Depends on |
|---|---|---|---|---|
| M13 | [[TDS and TCS]] — TDS / TCS | Planned | 27+ | M6, M8, M12 |
<<<<<<< HEAD
| M20 | [[Approval Rules]] — Approval rules — multi-level and value bands | Done (T-5301) | 27+ | M40 |
| M22 | [[Payment Collection]] — Payment collection — UPI on invoices | Planned | 27+ | M5, M8 |
| M23 | [[Integrations]] — Sharing — WhatsApp link and email | Planned | 27+ | M5, M16 |
=======
| M20 | [[Approval Rules]] — Approval rules — multi-level and value bands | Planned | 27+ | M40 |
| M22 | [[Payment Collection]] — Payment collection — UPI on invoices | Built, in review | 27+ | M5, M8 |
| M23 | [[Integrations]] — Sharing — WhatsApp link and email | Invoices built, in review | 27+ | M5, M16 |
>>>>>>> c0cb61c0b0b2cc4085435d33b6b0dff07121918d
| M24 | [[AI Assistant]] — AI assistant | Planned | 27+ | M9 |
| M37 | [[Mobile App]] — Mobile app | Planned | 27+ | M3, M5, M9, M12, M40 |
| M48 | [[Custom Roles]] — Custom roles and partner role policy | Planned | 27+ | M0.2, M26 |

## Tier 4: ERP extensions

| ID | Module | Status | Step | Depends on |
|---|---|---|---|---|
| M21 | [[Budgets and Cost Centres]] — Budgets and cost centres | Planned | 27+ | M3, M9 |
| M25 | [[Consolidation]] — Multi-company consolidation | Planned | 27+ | M9 |
| M28 | [[Fixed Assets]] — Fixed assets | Planned | 27+ | M3 |
| M29 | [[CRM - Lead and Customer Pipeline]] — CRM — lead and customer pipeline | Planned | 27+ | M1, M5 |
| M30 | [[Loan and EMI Tracker]] — Loan and EMI tracker | Planned | 27+ | M3, M2 |
| M31 | [[Payroll and HR]] — Payroll and HR | Planned | 27+ | M3, M13 |
| M32 | [[Multi-Currency and Export Billing]] — Multi-currency and export billing | Planned | 27+ | M12 |
| M33 | [[Project and Job Costing]] — Project and job costing | Planned | 27+ | M19 |
| M34 | [[Procurement and Vendor Management]] — Procurement and vendor management | Planned | 27+ | M6, M14 |
| M35 | [[POS]] — POS | Planned | 27+ | M5, M12, M14 |
| M36 | [[Manufacturing - BOM and Work Orders]] — Manufacturing — BOM and work orders | Planned | 27+ | M14 |

## Excluded

See [[Excluded Scope]]. GST and ITR filing with the government and every paid government, GSP or messaging API are out of scope; preparing the data and exporting it (Excel, offline-tool JSON, Tally XML) is in scope.

| ID | Excluded feature |
|---|---|
| X1 | GST return filing with GSTN |
| X2 | e-Invoice IRN generation and cancellation |
| X3 | e-Way bill API generation |
| X4 | GSP connectivity (2A/2B auto-fetch, GSTIN lookup) |
| X5 | ITR filing with the Income Tax Department |
| X6 | WhatsApp Business API |
| X7 | Real payment gateway and Tally Connector desktop app |

## Why this order

- **i18n and motion first**: every later screen is written translated from the start; retrofitting costs more with each module.
- **#34 before any practice work**: CA roles cannot open a client's books today, and the business model runs through them.
- **Review pipeline before Sales and Purchase**, so client documents are built with *submit for review* from day one instead of bolted on.
- **Inventory core before Sales**, so stock moves correctly from the first invoice.
- **Subscriptions and white-label after the gated modules exist**: entitlements need features to gate.

The 2026-09-29 decision that put the Statement Engine at Module 2 stands; its posting half is step 08 (T-0803).
