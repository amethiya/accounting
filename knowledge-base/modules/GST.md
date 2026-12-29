---
tags: [module, backend, compliance]
status: done
---

# GST

**Re-plan 2026-10-21:** scope is the tax engine and **return working data** only (GSTR-1/3B working, HSN, 2B match from an uploaded file, offline-tool JSON/Excel export). Filing and GSP fetch are in [[Excluded Scope]]; e-invoices and the e-way bill connection came back on 2026-12-29 (T-7101 to T-7103).

**Purpose (PRD §4.9, "staying GST-compliant without leaving the product"):** Tax engine — place-of-supply → CGST/SGST/IGST split, e-invoice, e-way bill, GSTR-1/3B workings, GSTR-2B match, HSN summary. GST rates and thresholds are never hard-coded (HANDOFF §9 rule 5) — they change by government notification, and the PRD's own cover page carries the same warning: rules are "current as of mid-2026 and must be re-checked against official notifications before release."

## What the PRD specifies (§4.9)

- **e-Invoice**: one-click IRN + signed QR from any sale invoice (printed on the PDF); bulk generation for backlog invoices; cancel within the legal 24-hour window.
- **e-Way Bill**: one-click from invoice; transporter details remembered; PDF to mobile/WhatsApp.
- **Returns**: GSTR-1, GSTR-3B, and GSTR-2B reports; HSN summary; auto GST calculation everywhere; GSTR-2B fetched from the GST portal and matched against purchase bills (ITC reconciliation); GST summary with net payable; export in GSTN-compatible Excel/JSON.
- Government connectivity goes through an authorized GSP with a sandbox for testing — vendor not yet named (`docs/open-questions.md` #3).
- **Where e-invoice/e-way bill generation actually lives in the UX** — not a separate module screen: [[Sales]]'s invoice form itself has the trigger. §4.3 (Sales & Smart Invoicing) lists "generate e-invoice & e-way bill from the same screen (4.9)" as one of the things a user can do on the invoice form. This module owns the GSP call and the compliance logic; [[Sales]] owns the entry point.

## Reports this module feeds (PRD §5, "GST" report group)

GSTR-1 working · GSTR-3B working · GSTR-2B vs purchase (ITC match) · GST summary (output/input/net payable) · HSN summary · e-invoice register · e-way bill register. All filterable/exportable per [[Reports]]'s standard; PRD doesn't give the register reports (e-invoice register, e-way bill register) their own column list beyond the name.

## Compliance thresholds the PRD names (§10) — configurable, re-verify before relying on any of these

The PRD itself flags these as current-as-of-mid-2026 and subject to change by notification — this is exactly HANDOFF §9 rule 5's territory, so these numbers inform the *shape* of the configuration (what needs to be a settable threshold/window), not a hard-coded value:

- **e-Invoice**: mandatory for businesses with turnover above ₹5 crore (any year since 2017–18). The IRP returns the IRN + signed QR that must print on the invoice. Larger taxpayers (≥ ₹10 crore) must report within a 30-day window. Cancellation allowed within 24 hours on the portal.
- **e-Way bill**: generally required above ₹50,000 consignment value inter-state (intra-state limits vary by state; Gujarat is ₹50,000). Part A (consignment) + Part B (vehicle). Base document must be ≤ 180 days old.
- **Data**: Indian data residency for financial data; DPDP-aligned handling; an MCA-style un-editable audit trail — "we log everything immutably, including role and permission changes" (directly reinforces [[Audit]]'s insert-only design as a compliance requirement, not just an engineering preference).

## As built (step 19, 2026-10-29)

- **Working data, not filing.** Readiness check, GSTR-1 working (B2B, B2CL, B2CS, CDNR, CDNUR, EXP, HSN, docs issued) with offline-tool JSON and Excel, HSN summary, GSTR-2B upload (portal JSON, or Excel through the [[Parser Service]]) and ITC match with per-row decisions, GSTR-3B working with export and print, return-period status with snapshot and drift detection, and draft set-off and payment vouchers posted through [[Accounting]] (rejected in a locked period or closed FY).
- **Rules from data:** platform GST rules and UQC codes are managed in the Admin Portal (`/gst-rules`, [[Admin Portal Core]]); per-company settings, rate classifications and unit mappings in the user portal. Nothing is hard-coded (HANDOFF §9 rule 5).
- **Tables:** `gst_rules`, `gst_uqc_codes`, `gst_company_settings`, `gst_rate_classifications`, `gst_unit_mappings`, `gst_2b_uploads`, `gst_2b_rows`, `gst_itc_decisions`, `gst_return_periods`, `gst_return_period_events`.
- **Cross-module calls (real):** `sales.gst.*`, `purchase.gst.*` and `expenses.gst.*` repositories/services supply outward and inward tax lines to `modules/gst`; the Practice board read (`GET /practice/gst/status`) serves [[Practice Access]] clients.
- **Practice GST status board (T-1915, built 2026-12-23, awaiting review):** web `/practice/gst`, plus a card on the practice home. Not built: amendment tables, Table 11 advances, interest and late fee, IFF, GSTR-3B JSON, composition scheme. e-invoice, e-way bill and GSP fetch are out of scope ([[Excluded Scope]]); the PRD text above describes them for context only.
- Q-GST-13 to Q-GST-19 are big decisions built on recommendation, pending PO.

**Lives in:** `Backend/api/src/modules/gst`; parser `Backend/parser/app/gstr2b`; web `Frontend/web/src/pages/gst*`; admin `Frontend/admin/src/pages/platform/GstRulesPage.tsx`

**Depends on:** [[Sales]], [[Purchase]] and [[Expenses]] (tax lines), [[Masters]] (tax rates, HSN), [[Accounting]] (set-off drafts), [[Parser Service]] (2B Excel)

**Used by:** [[Reports]] (GST report group), [[TDS and TCS]], [[Multi-Currency and Export Billing]], [[POS]], [[Mobile App]]

**Permission module key:** `gst` (`view|create|edit|approve|export|print|delete`)

**Status:** Done (E2E), reviewer PASS 2026-10-29 (T-1901–T-1909, T-1911–T-1914, T-1916); T-1915 built 2026-12-23, awaiting review. Feature story: `docs/features/gst-working-data/v2.md`.

**Portal:** User Portal (company and practice) + Admin Portal

## Added 2026-12-23 (T-5702, T-5703)

- Bills in GSTR-2B that are not in the books become drafts in [[Purchase]] (`POST /gst/itc-match/draft-bills`).
- Online shop sales from [[Integrations]] are an extra outward source and fill Table 14 by shop GSTIN.

## Added 2026-12-26 (T-6704, T-6705, T-6706)

- GST on advances for services (`modules/gst-advances`, web `/gst/advances`): tables 11A and 11B of GSTR-1.
- E-way bill details and the upload file (`modules/eway-bills`, web `/gst/eway-bills`), fed by [[Sales]]. The number, a change of vehicle and cancelling go directly when the connection is on (T-7103).
- E-invoices (`modules/einvoices`, web `/gst/einvoices`): file, result, direct number, QR code on the [[Sales]] PDF, cancelling (T-7102).
- The GST company behind both (`modules/gst-connect`, admin `/gst-connection`): practice mode or ClearTax, one interface (T-7101).
- Reverse charge, input credit and GST payment registers in [[Reports]].
