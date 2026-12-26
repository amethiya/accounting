---
tags: [module, backend, frontend]
status: done
updated: 2026-12-23
---

# Dashboard

**M10 · Tier T2 · Build step 27 · Status: Done (reviewer PASS, 2026-10-29)**

**Purpose:** The home screen for each audience. Business owners see sales, purchases, expenses, cash and bank, receivables and payables against the previous period, a 12-month trend, ageing, top customers/items/suppliers, expense analysis, alerts and a read-only GST snapshot, each tile opening the existing [[Reports]] page. Firm-managed clients get a compact KPI strip. Practice users get a review SLA and ageing view plus client health. Platform admins and partners get tenant and activity analytics with no revenue and no view into customer books.

**Lives in:** `Backend/api/src/modules/dashboard`, `Backend/api/src/modules/platform-analytics`, `Frontend/web/src/pages/dashboard`, `Frontend/admin/src/pages/platform/overview`.

**Depends on:** [[Reports]] (tile figures and drill-down, `REPORT_ACCESS`), [[GST]] (GSTR-3B working for the snapshot card), [[Review Pipeline]] and [[Practice Review Queue]] (queue ageing and SLA), [[Audit]] (admin activity series, index `audit_log_occurred_idx`), [[Payment Tracking]] (ageing and due alerts), [[Inventory]] (low stock alert), [[Tenancy]]

**Used by:** [[Client Portal]] (client home KPI strip), [[Admin Portal Core]] (Overview page)

**Permission keys:** no new key. `company.view` for routes, per-tile report keys, `gst.view` for the GST card.

**Rules worth knowing:** sales and purchases are before GST and net of returns; computed live, browser-cached 60 s; admin analytics exclude revenue (Phase 2, M26/M43). Decisions Q-DASH-01..11 in `docs/product-questions.md`; Q-DASH-01/02 built-on-recommendation, PO answer pending.

**Status:** Done, as in `PROGRESS.md`. Since 2026-12-23: 15 charts, and each person chooses their cards (T-2731, T-2732), plus two admin charts (T-2733). Not built: per-month trend click-through.

**Feature record:** `docs/features/dashboard/v3.md`. Roadmap: [[Module Roadmap]].

## Added 2026-12-26

- Card "TDS and TCS to pay" and the ticker under the top bar (`GET /dashboard/ticker`, company feature `ticker`, off by default), T-6708 and T-6709.
