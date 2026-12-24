---
tags: [module, backend, ca-workspace]
status: not-started
---

# Integrations

**Purpose (PRD §4.14 Smart Import + §4.15 Exports & Integrations, "playing well with the tools CAs already use"):** WhatsApp notifications, Tally/BUSY/Miracle/Profit NX exports, smart imports, Tally migration.

## Smart Import (PRD §4.14)

Sales from Excel or from GSTR-1; purchases from GSTR-2A/2B, IMS, or Excel; masters & opening balances from Excel; **Tally migration** — masters + vouchers, via Tally's own export format, "so switching is painless." Every import runs as **upload → column mapping → preview → confirm**, with clear error messages — a fixed 4-step flow the UI should follow consistently across every import type, not a one-off per import.

## Exports & Integrations (PRD §4.15)

- Export statement data and vouchers to Tally (XML/JSON), BUSY, Miracle, and Profit NX-ready Excel, with or without ledger mapping. Plus a general "export any data to Excel" capability, not just statement/voucher-specific.
- **Tally Connector** — a desktop helper app: auto-syncs Tally ledgers *into* the product and pushes entries *directly into* Tally — this is a live, two-way desktop integration, not just a file export/import ("no manual file import/export" per the PRD's own wording). A meaningfully bigger scope than "export to Tally format" alone.
- WhatsApp Business API, approved templates, for sharing invoices & reports.
- **Scheduled encrypted backups with restore** — a distinct capability from the export formats above (whole-tenant backup/restore, not a per-document export); the PRD gives no detail on schedule granularity, retention period, or who can trigger a restore — flagged as unspecified rather than guessed.
- **Export is a separately permissioned action** — Operator and Article/Intern roles cannot export, even where they can view (matches [[RBAC]]'s matrix).

**Export permission, precisely (PRD §2.4's "Export (Excel/Tally/Miracle)" row):** Super Admin **Y**; Platform Admin/Support/Billing/Partner Admin/Partner Staff **—** (platform/partner tiers don't export company data at all); CA Owner/Mgr/Staff **Y**; Article **—**; Business Owner/Accountant **Y**; Sales User/Store User **S** (scoped — the PRD doesn't say to what); Operator **—**; Auditor **Y** (export for audit working papers, per §2.2's role description).

**Lives in:** `Backend/api/src/modules/integrations`

**Depends on:** [[Accounting]] (export source data), [[Statement Engine]] (Tally-format statement export), [[Masters]] (import target)

**Used by:** CA Workspace export/import flows

**Permission module keys:** `imports`, `exports`

**Status:** Not started — PRD M4 / Phase 6. WhatsApp/LLM credentials are mocked locally per HANDOFF §11 (real providers drop in later behind the same interface).

**Portal:** Both *(judgment call)* — the import/export UI (smart imports, Tally/BUSY/Miracle exports, Tally migration) is user-portal work; provider credentials (GSP, WhatsApp, SMTP) are platform global settings belonging in admin. This split is exactly what open question #19 flags as having no owning module today; `architect` must resolve it before the Integrations tickets are written.

**Build sequence:** Phase 6 (HANDOFF §8 / roadmap §4.1).

## Built 2026-12-23 (T-5701, T-5702)

- A sheet of sales and purchases becomes invoices in [[Sales]] and bills in [[Purchase]].
- Online shop files (Amazon, Flipkart, Meesho, others) are kept order by order in `modules/online-sales` for [[GST]], with one sales and one returns entry a month in [[Accounting]].
- Record: `docs/features/imports-exports/v3.md`.
