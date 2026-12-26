---
tags: [module, backend, transactional]
status: done
---

# Purchase

**Re-plan 2026-10-21:** every purchase document is reviewable from day one through the [[Review Pipeline]]. GSTR-2B auto-fetch is excluded; uploading the portal file is in [[GST]].

**Purpose (PRD §4.4, "supplier bills, returns and input tax"):** Purchase bills with ITC capture, purchase returns/debit notes, supplier outstanding & ageing, importing purchases from GSTR-2A/2B, IMS, or Excel instead of typing them (see [[Integrations]]'s Smart Import), attaching the bill image/PDF, and AI auto-creating purchase entries from scanned bills — the receipt-scanning capability [[Expenses]] also uses, applied here to supplier bills specifically.

## Feature detail (PRD §4.4, verbatim "USER CAN" list)

- **Record purchase bills, with ITC capture** — input tax credit is captured at the line level as part of entering the bill, not a separate step. The PRD doesn't specify which ITC categories are blocked/ineligible (e.g. motor vehicles, personal consumption) — that's [[GST]]'s tax-engine territory and, per HANDOFF rule 5, must never be hardcoded since these categories change by notification.
- **Purchase returns / debit notes** — a first-class document type against an existing bill, the purchase-side mirror of Sales' "1-click sales return from an invoice." The PRD names the capability but, same as it does for invoice numbering, never specifies a debit-note numbering scheme (series format, FY reset, gap policy) — see the new open question logged below.
- **Supplier outstanding & ageing** — the payables half of the payment-tracking overlay [[Sales]] documents in full (PRD §4.10): party-wise outstanding with due days, ageing buckets (0–30/31–60/61–90/90+), due-date lists. Reported together with Sales' receivables side in [[Reports]]'s Party group.
- **Import from GSTR-2A/2B, IMS, or Excel** instead of typing bills in — this is [[Integrations]]'s Smart Import flow (PRD §4.14: upload → column mapping → preview → confirm), not a purchase-module-specific import screen. GSTR-2B import here is also how [[GST]]'s ITC reconciliation (§4.9: "GSTR-2B fetched from the GST portal and matched against purchase bills") gets its purchase-side data to match against.
- **Attach the bill image/PDF** to a purchase bill record — file storage, not itself a parsing/extraction step.
- **AI auto-create purchase entries from scanned bills** — the PRD's own architecture diagram (§8) places "receipt/bill field extraction" under AI Services, and HANDOFF §2.1 confirms this is the Python parser's second (and only other) job: `POST /extract/receipt` returns vendor/date/total/taxAmount/taxRate/invoiceNumber with a confidence score, file-in/JSON-out, no business logic. This module is a **second consumer** of that same extraction endpoint alongside [[Expenses]]'s receipt scanning (PRD §4.8) — worth flagging because [[Parser Service]]'s own note currently states it's used "exclusively" by [[Statement Engine]], which underestimates its real callers once Purchase and Expenses both build against `/extract/receipt`. Not a conflict to resolve now (Purchase hasn't been built), just a correction [[Parser Service]]'s note will need when this module lands.

## Report catalog owned by this module (PRD §5, "Sales / Purchase" group — the purchase half)

Purchase register · Purchase returns · Item-wise purchase · Supplier-wise summary. (The sales half of the same report group is [[Sales]]'s.)

**Lives in:** `Backend/api/src/modules/purchase`

**Depends on:** [[Masters]] (parties, items), [[Accounting]] (posts via `postVoucher()`), [[GST]] (ITC and tax calculation, GSTR-2B match), [[Inventory]] (stock movement on bill), [[Integrations]] (GSTR-2A/2B/IMS/Excel import, PRD §4.14), [[Parser Service]] (`/extract/receipt` for AI auto-created purchase entries from scanned bills — same endpoint [[Expenses]] uses)

**Used by:** [[Reports]] (via [[Accounting]]), [[Banking]] (payments against bills), [[GST]], [[TDS and TCS]], [[Payment Tracking]], [[Procurement and Vendor Management]]

**Permission module key:** `purchase`. Sales User role has no access to this module at all (HANDOFF §5.3).

**Status:** Done (build step 14; reviewer PASS on T-1401 to T-1407 and T-1411 to T-1415). As-built record: `docs/features/purchase/v3.md`; step 42 review follow-ups (T-4207, T-4216 PASS: dependents named, expected date, tri-state submission policy, debit-note `settleAmount`): `v4.md`. Banking on-account matching now also settles purchase bills ([[Banking]]).

## As built (backend)

One `purchase_documents` table holds purchase orders, bills and debit notes (migration 0025). Bills carry per-line ITC (eligible, ineligible, reversal) and reverse charge; totals come from `computePurchaseTax`, built on [[Sales]]'s shared GST compute. Bills and debit notes post only through [[Accounting]]'s `postVoucher` and are submitted through the [[Review Pipeline]]; stock moves through [[Inventory]]'s writer as `purchase_in` and `purchase_return_out`. Debit notes are raised from a posted bill and reverse ITC and RCM line by line. Number series `purchase.order|bill|debit_note` live in [[Company Settings and Number Series]]. Web (`Frontend/web`, `/purchase/bills|orders|debit-notes`): bill form with live totals and attachment pane, order issue/close/reopen and PO-to-bill conversion, debit notes created from a posted bill (prefilled at remaining quantity), print for POs and debit notes, and review editors in the client approvals and [[Practice Review Queue]] screens. Not built: bill OCR (the parser `/extract/receipt` is now real via [[Expenses]], but Purchase does not call it; Q-EXP-14 A), GSTR-2A/2B/IMS import, registers and supplier ageing ([[Reports]], [[Payment Tracking]]).

**Portal:** User Portal

**Build sequence:** Phase 3 — one of the first three `postVoucher()` consumers alongside [[Sales]] and [[Expenses]] (roadmap §1.2). Debit-note numbering runs on the Q-PUR defaults (series `purchase.debit_note`).

**While billing (2026-12-26):** the last price and older prices under a line, and quantity totals. Built, not merged. Ticket T-6503. Purchase bills print since T-6508.
