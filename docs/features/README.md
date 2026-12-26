# Feature stories — the as-built, version-wise requirement record

This folder is different from the other two places a feature is written down, and exists for a
different reason:

| Folder | Written | When | Purpose |
|---|---|---|---|
| `docs/tickets/` | by `architect` | **before** any code is written | the engineering spec — scope, data changes, endpoints, permission keys, acceptance criteria |
| `docs/features/` (here) | by `architect` when a feature is planned; by whoever runs the Record step once it ships | **at planning** (v1, `Status: Planned`) and **after** it is built, tested and reviewed (the as-built version) | the plain-language, Jira-story-style record of what the feature is, its status, and what it links to and depends on, kept version by version |
| `knowledge-base/` | by `knowledge-curator` | ongoing | the dependency graph — what connects to what and why, for Obsidian's Graph View |

None of the three duplicates the others. A ticket tells an implementer what to build. A feature
story tells a human — later, possibly much later — what a feature *is*, in the same shape as a
Jira story, so the product's requirement history is readable without archaeology through old
tickets and PRs.

## Layout

```
docs/features/
  <feature-slug>/
    v1.md
    v2.md   ← only created once the requirement actually changes
    v3.md
```

One folder per feature (slug as listed in the index below, matching the catalogue in
`docs/product-plan.md` §8 and the note in `knowledge-base/`, e.g. `masters`, `accounting`, `review-pipeline`). One file per version.
**Never edit an old version file** — when a feature's requirement changes after it first shipped,
add a new `vN.md` that supersedes it, so the folder is a readable history: what v1 shipped, what
v2 changed and why, and so on. The highest-numbered file is always the current state.

Use `docs/features/_TEMPLATE.md` as the starting shape for every new `v1.md`. For a `v2+` file,
copy the previous version and edit only what actually changed, keeping a short "What changed
from vN-1" note at the top so the diff in intent is obvious without a file compare.

## When a file gets created here

**Every feature in the catalogue (`docs/product-plan.md` §8) has a `v1.md` from the day it is planned** (decision 2026-10-21). This lets a future agent learn what any feature is for, where it stands, and what it links to, before any ticket exists.

| Status | What `v1.md` holds | When it changes |
|---|---|---|
| **Planned** | The user story, scope in/out, `Depends on` / `Used by`, permission keys, and the main screens and endpoints **at outline level** | When the feature ships, add `v2.md` as the as-built record (what was built, verified acceptance criteria) and leave v1 untouched. That is the one exception to "v2 only when the requirement changes": planned → built is always a new version. |
| **Partial** | What exists today (verified against the code), plus the scope still to build | Add `v2.md` when the feature completes. |
| **Done** | The as-built record: what was built, verification, gaps | Add `vN+1.md` only when the requirement changes. |
| **Excluded** | Why it is out of scope and what replaces it | Add `v2.md` if the PO brings it into scope. |

The as-built version is written at the end of a ticket, in the same Record step that updates `PROGRESS.md` and runs `obsidian-update` (`.claude/skills/feature-workflow/SKILL.md` step 6), not in a separate, optional pass. If several tickets together complete one feature (for example, a backend ticket and a frontend ticket), the story is written once, after the last of them passes review.

**Keep the links true.** `Depends on` / `Used by` in each file and the index below must match `docs/product-plan.md` §8 and `knowledge-base/Module Roadmap.md`. When a ticket adds or removes a cross-feature dependency, update all three.

`frontend-auth-state/` and `tenancy-routes/` are earlier sub-records of M0.1 and M0.3 respectively. They stay as written.

## Index

Status re-verified against the code on 2026-10-22 (M14, M5, M6, M7 updated 2026-10-23/24; M8, UX and SEARCH 2026-10-25; step 42 follow-ups 2026-10-25; M9, M49 and M42 2026-10-26; M9 cash flow, M12, M27, M10 and M0.4 2026-10-29) (full table with what exists and what is pending: `knowledge-base/Feature Status Register.md`). Columns: catalogue ID, feature (links to its current version), tier (T0 prerequisite · T1 core books · T2 practice/SaaS · T3 growth · T4 ERP extension), status, depends on, used by.

**Totals:** 64 catalogue features plus the step-42 file-retention follow-up (listed above, not counted) — 29 Done (E2E, incl. UX, SEARCH, M49 and M42 at 2026-10-26, M9, M12, M27, M10 and M0.4 at 2026-10-29) · 30 built on 2026-12-23 in the combined pull request, not merged · 0 Planned · 7 Excluded; the register `knowledge-base/Feature Status Register.md` is the authoritative count.

| ID | Feature | Tier | Status | Depends on | Used by |
|---|---|---|---|---|---|
| M0.1 | [Auth — login, MFA and single active session](auth/v1.md) | T0 | Done | — | M0.2, M45 |
| M0.2 | [RBAC engine — 16 roles, fail-closed permissions](rbac/v1.md) | T0 | Done | M0.1 | M0.3, M0.6, M45, M48 |
| M0.3 | [Tenancy — companies, partners, CA firms, switching, RLS](tenancy/v1.md) | T0 | Done | M0.2 | M0.4, M1, M3, M4, M19, M26, M39, M45 |
| M0.4 | [Audit log — insert-only trail and viewer](audit/v3.md) | T0 | Done (API live-checked; web and admin screens verified in code) | M0.3 | M3, M40 |
| M0.5 | [Theme system — per-portal brands, light and dark](theme-system/v1.md) | T0 | Done | — | M27, M38 |
| M0.6 | [Permission-aware UI](permission-aware-ui/v1.md) | T0 | Done | M0.2 | M1 |
| UX (step 40) | [Professional UI/UX redesign and design system, both portals](ui-design-system/v2.md) | T1 | Done | M0.5, M38, M0.6 | M10, step 41 feature search, every later screen |
| SEARCH (step 41) | [Feature search and in-app guides, both portals](feature-search/v2.md) | T1 | Done | step 40, M0.6, M38 | every later screen (registry entry required by lint) |
| STEP42 | [Uploaded-file retention, 30-day purge](file-retention/v2.md) | T1 | Done | M2, M6, M7 | M46 |
| M1 | [Masters](masters/v1.md) | T1 | Done | M0.3, M0.6 | M2, M3, M4, M14, M29 |
| M2 | [Bank Statement Engine](statement-engine/v1.md) | T1 | Done | M1, M2.1, M3 (posting), M40 (posting gate) | M8, M30, M47 |
| M2.1 | [Parser service (Python, extraction only)](parser-service/v1.md) | T1 | Done | — | M2, M7 |
| M3 | [Accounting — voucher engine and books](accounting/v1.md) | T1 | Partial (T-0807 in progress) | M1, M0.4, M38, M39, M45 | M2, M4, M5, M6, M7, M8, M9, M11, M14, M15, M17, M21, M28, M30, M31, M37, M40, M41 |
| M4 | [Company settings and number series](company-settings-number-series/v1.md) | T1 | Backend done, UI pending (T-0903) | M0.3, M1, M3, M38, M39 | M5, M6, M7, M8, M14, M26, M40, M42 |
| M5 | [Sales — quotation to invoice, challans and credit notes](sales/v2.md) | T1 | Done (E2E) | M3, M4, M40, M14 | M8, M9, M12, M16, M22, M23, M29, M35, M37, M49 |
| M6 | [Purchase — bills, debit notes and ITC](purchase/v4.md) | T1 | Done (E2E) | M3, M4, M40, M14 | M8, M9, M12, M13, M34, M49 |
| M7 | [Expenses](expenses/v4.md) | T1 | Done (E2E, core; recurring web screen built) | M3, M4, M40, M2.1 | M9 |
| M8 | [Banking — receipts, payments, contra, BRS, cheques](banking/v4.md) | T1 | Done (E2E; on-account matching built, T-4215 web UX open) | M3, M4, M2, M5, M6, M7, M40 | M9, M13, M22, M49 |
| M9 | [Core reports](reports/v4.md) | T1 | Done (E2E; cash flow built on Q-RPT-03 A, PO answer pending) | M3, M5, M6, M7, M8, M14 | M10, M11, M15, M21, M24, M25, M37, M47, M49 |
| M10 | [Dashboard and KPIs](dashboard/v3.md) | T2 | Done (E2E in code; web verified by AC walk) | M9, M12, M40, M41 | — |
| M11 | [Year-end closing and carry-forward](year-end-closing/v1.md) | T1 | Built in the combined pull request, not merged | M3, M9 | M47 |
| M12 | [GST tax engine and return working data](gst-working-data/v2.md) | T1 | Done (E2E; practice board web screen T-1915 deferred to Phase 2) | M5, M6, M7 | M13, M32, M35, M37 |
| M13 | [TDS / TCS](tds-tcs/v2.md) | T3 | Built in the combined pull request, not merged | M6, M8, M12 | M31 |
| M14 | [Inventory — godowns, stock ledger, transfers, valuation](inventory/v2.md) | T1 | Done (core; T-1206 stock value in books pending) | M1, M3, M4, M40 | M5, M6, M9, M34, M35, M36 |
| M15 | [Imports and exports — Tally, BUSY, Miracle, smart import, backups](imports-exports/v2.md) | T2 | Built in the combined pull request, not merged | M3, M9 | — |
| M16 | [Notifications and reminders](notifications/v2.md) | T2 | Built in the combined pull request, not merged | M40, M41, M5 | M23 |
| M17 | [Document vault and document requests](document-vault/v2.md) | T2 | Built in the combined pull request, not merged | M3 | M42 |
| M18 | [CA Workspace — multi-client control room](ca-workspace/v3.md) | T2 | Built in the combined pull request, not merged | M39, M41, M19 | — |
| M19 | [Tasks and compliance calendar](tasks/v2.md) | T2 | Built in the combined pull request, not merged | M0.3 | M18, M33 |
| M20 | [Approval rules — multi-level and value bands](approval-rules/v2.md) | T3 | Built in the combined pull request, not merged | M40 | — |
| M21 | [Budgets and cost centres](budgets-cost-centres/v2.md) | T4 | Built in the combined pull request, not merged | M3, M9 | — |
| M22 | [Payment collection — UPI on invoices](payment-collection/v2.md) | T3 | Built in the combined pull request, not merged | M5, M8 | — |
| M23 | [Sharing — WhatsApp link and email](sharing-whatsapp-email/v2.md) | T3 | Built in the combined pull request, not merged | M5, M16 | — |
| M24 | [AI assistant](ai-assistant/v2.md) | T3 | Built in the combined pull request, not merged | M9 | — |
| M25 | [Multi-company consolidation](consolidation/v2.md) | T4 | Built in the combined pull request, not merged | M9 | — |
| M26 | [Subscriptions and entitlements](subscriptions-entitlements/v2.md) | T2 | Built in the combined pull request, not merged | M0.3, M4, M39 | M43, M44, M46, M48 |
| M27 | [Branding and white-label](branding-white-label/v3.md) | T2 | v2 done; v3 (own web address, phone app) built, not merged | M0.5 | M44 |
| M28 | [Fixed assets](fixed-assets/v2.md) | T4 | Built in the combined pull request, not merged | M3 | — |
| M29 | [CRM — lead and customer pipeline](crm/v2.md) | T4 | Built in the combined pull request, not merged | M1, M5 | — |
| M30 | [Loan and EMI tracker](loan-emi-tracker/v2.md) | T4 | Built in the combined pull request, not merged | M3, M2 | — |
| M31 | [Payroll and HR](payroll-hr/v2.md) | T4 | Built in the combined pull request, not merged | M3, M13 | — |
| M32 | [Multi-currency and export billing](multi-currency/v2.md) | T4 | Built in the combined pull request, not merged | M12 | — |
| M33 | [Project and job costing](project-job-costing/v2.md) | T4 | Built in the combined pull request, not merged | M19 | — |
| M34 | [Procurement and vendor management](procurement/v2.md) | T4 | Built in the combined pull request, not merged | M6, M14 | — |
| M35 | [POS](pos/v2.md) | T4 | Built in the combined pull request, not merged | M5, M12, M14 | — |
| M36 | [Manufacturing — BOM and work orders](manufacturing/v2.md) | T4 | Built in the combined pull request, not merged | M14 | — |
| M37 | [Mobile app](mobile-app/v2.md) | T3 | Built in the combined pull request, not merged | M3, M5, M9, M12, M40, M41 | — |
| M38 | [i18n foundation and motion system](i18n-motion-foundation/v1.md) | T0 | Done | M0.5 | M3, M4, M45 |
| M39 | [Practice access and client engagements](practice-access/v1.md) | T0 | Done | M0.3 | M3, M4, M18, M26, M40, M41, M42, M44, M45 |
| M40 | [Review pipeline — submit, review, post](review-pipeline/v1.md) | T1 | In progress (T-1001/T-1002 built, unreviewed) | M0.4, M3, M4, M39, M45 | M2, M5, M6, M7, M8, M14, M16, M20, M37, M41, M42 |
| M41 | [Practice review queue](practice-review-queue/v1.md) | T1 | Planned (T-1101–T-1103) | M3, M39, M40 | M16, M18, M37, M42 |
| M42 | [Client portal experience](client-portal/v4.md) | T2 | Done (E2E) | M4, M40, M41, M39, M17 | — |
| M43 | [Partner → client billing](partner-client-billing/v2.md) | T2 | Built in the combined pull request, not merged | M26 | — |
| M44 | [White-label partner onboarding](partner-onboarding/v2.md) | T2 | Built in the combined pull request, not merged | M27, M26, M39 | — |
| M45 | [Company and user management](company-user-management/v1.md) | T1 | In progress (T-0705/T-0706 web) | M0.1, M0.2, M0.3, M38, M39 | M3, M5, M11, M18, M26, M40, M42, M44, M46 |
| M46 | [Admin portal core](admin-portal-core/v2.md) | T2 | Built in the combined pull request, not merged | M26 | — |
| M47 | [ITR working papers](itr-working-papers/v1.md) | T1 | Built in the combined pull request, not merged | M9, M11, M2 | — |
| M48 | [Custom roles and partner role policy](custom-roles/v2.md) | T3 | Built in the combined pull request, not merged | M0.2, M26 | — |
| M49 | [Payment tracking — outstanding, ageing, reminders](payment-tracking/v2.md) | T1 | Done (E2E) | M5, M6, M8, M9 | — |
| M3 | [Entry rules, memo entries, auditor's lock, printing and signatures](accounts-and-entries-extras/v2.md) | T1 | Built, not merged | M1, M3, M4, M5, M6, M8 | — |
| M14 | [Item groups, two units, free goods, barcodes, packing and counting](stock-extras/v2.md) | T2 | Built, not merged | M1, M5, M6, M14 | — |
| M50 | [Public product website](product-website/v1.md) | T1 | Built in the combined pull request, not merged | all product modules, M26 | — |
| M57 | [AI help](ai-help/v1.md) | T3 | Built, not merged; waits for a key | M24, M26 | — |
| X1 | [GST return filing with GSTN](excluded-gst-filing/v1.md) | — | Excluded | — | — |
| X2 | [e-Invoice IRN generation and cancellation](excluded-einvoice-irn/v1.md) | — | Excluded | — | — |
| X3 | [e-Way bill API generation](excluded-eway-bill-api/v1.md) | — | Excluded | — | — |
| X4 | [GSP connectivity (2A/2B auto-fetch, GSTIN lookup)](excluded-gsp-connectivity/v1.md) | — | Excluded | — | — |
| X5 | [ITR filing with the Income Tax Department](excluded-itr-filing/v1.md) | — | Excluded | — | — |
| X6 | [WhatsApp Business API](excluded-whatsapp-business-api/v1.md) | — | Excluded for messages we start; receiving papers is built (T-5504) | — | — |
| X7 | [Real payment gateway and Tally Connector desktop app](excluded-gateway-and-tally-connector/v1.md) | — | Excluded | — | — |

Sub-records: [Frontend auth state (M0.1)](frontend-auth-state/v1.md) · [Tenancy routes (M0.3)](tenancy-routes/v1.md)
