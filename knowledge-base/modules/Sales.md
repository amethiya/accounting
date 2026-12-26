---
tags: [module, backend, transactional]
status: done
---

# Sales

**Re-plan 2026-10-21:** every sales document is reviewable from day one through the [[Review Pipeline]]; delivery challans and credit notes are in scope. e-Invoice IRN and e-way bill API are excluded ([[Excluded Scope]]).

**Purpose (PRD §4.3, "professional, GST-compliant billing in seconds"):** Quotation → invoice conversion, GST invoice with auto tax (CGST/SGST/IGST determined by place of supply), 1-click copy invoice, 1-click sales return from an invoice, recurring invoices (rent, AMC, retainers), recording payments against invoices, branded PDF print/download, WhatsApp share, and generating e-invoice/e-way bill from the same screen (see [[GST]]).

**Invoice form fields (PRD §4.3):** auto invoice number series, date; customer + place of supply (select); repeating item rows (item, qty, rate, discount, HSN, GST%); auto-calculated taxes/round-off/total; payment terms, notes, bank details on print.

**Payment tracking overlay (PRD §4.10, not a separate module in this codebase's boundaries):** party-wise outstanding with due days, ageing analysis (0–30/31–60/61–90/90+), due-date-wise lists, WhatsApp/email payment reminders, part payments and advances — surfaces here and in [[Purchase]], read together in [[Reports]]'s Party report group.

## Report catalog owned by this module (PRD §5, "Sales / Purchase" group — the sales half)

Sales register · Sales returns · Item-wise sales · Customer-wise summary · Quotation register. (The Purchase half of this same report group — Purchase register, purchase returns, item-wise/supplier-wise purchase — belongs to [[Purchase]].) Also relevant from the "Party" group: Party-wise statement, Receivables outstanding & ageing, Due-date-wise list, Balance confirmation letter — these read the payment-tracking overlay above.

## WhatsApp share and e-invoice/e-way bill generation — where they actually come from

"Share on WhatsApp" (§4.3) rides on the WhatsApp Business API with approved templates, which is [[Integrations]]'s territory (§4.15), not something this module implements itself. Likewise "generate e-invoice & e-way bill from the same screen" (§4.3, §4.9) means the invoice screen triggers [[GST]]'s IRN/QR and e-way bill generation inline — the invoice UI is a launch point, the compliance logic and GSP call live in [[GST]]. Branded PDF print/download reads the company's brand from [[Branding]], same mechanism the theme system uses for the UI (PRD §4.18: "their brand on every invoice, report and PDF").

## As built (step 13)

One `sales_documents` table (+ lines) holds quotation, sales order, delivery challan, sales invoice and credit note; credit notes are `return` (moves stock) or `adjustment` (value only), always against one posted invoice. Quotation to order to challan to invoice conversions, invoice copy, and recurring profiles (BullMQ scan, drafts only, never auto-posted). All GST maths is one pure function in `packages/shared/src/gst`, shared by server and web. Invoices and credit notes post through [[Accounting]]'s voucher-source registry; stock moves through [[Inventory]]'s writer (`sale_out`, `challan_out`, `sales_return_in`). Every document type is reviewable through the [[Review Pipeline]] with the number taken on submit. Branded PDF (Playwright) styled from the seed-only `brands` table ([[Branding]] adds its API later). A credit limit on the party gives a warning, never a block. Cost and margin hidden from Sales User. Web: `/sales/*` in the user portal.

Not in this module as built: payment recording against invoices ([[Banking]]), registers and reports ([[Reports]]), WhatsApp/email share ([[Integrations]]), IRN and e-way bill ([[Excluded Scope]]); the PRD lines above describing them are the eventual product, not what ships here.

**Lives in:** `Backend/api/src/modules/sales`; web `Frontend/web/src/pages/sales-*`

**Depends on:** [[Masters]] (parties, items), [[Accounting]] (posts via `postVoucher()`, never writes vouchers itself), [[GST]] (tax calculation on invoice lines, e-invoice/e-way bill generation triggered from the invoice screen), [[Branding]] (branded PDF invoice via the `brands` table), [[Inventory]] (stock movement on invoice and challan), [[Review Pipeline]] (submit, approve, post), [[Company Settings and Number Series]] (document numbers), [[Integrations]] (WhatsApp Business API share, PRD §4.15)

**Used by:** [[Reports]], [[Reports]]'s day book / trial balance / P&L all read what Sales posts through Accounting; [[Banking]] (receipts against invoices, payments panel), [[Payment Tracking]]

**Key tables:** `sales_documents`, `sales_document_lines`, `sales_recurring_profiles`, `accounting_ledger_defaults`, `brands` (seed-only), `parties.credit_limit`; monetary truth lands in `vouchers`/`voucher_lines` via [[Accounting]]

**Permission module key:** `sales`. Note: Sales User role has no purchase/banking/GST/financial-statement access and cost & margin are hidden from it (HANDOFF §5.3).

**Status:** Done (E2E, reviewer PASS T-1301..T-1307, T-1311..T-1314; uncommitted in the working tree). Record: `docs/features/sales/v2.md`.

**Portal:** User Portal

**Build sequence:** Step 13, after [[Inventory]] and [[Review Pipeline]]. Numbering open questions resolved through [[Company Settings and Number Series]].

## Added 2026-12-26

- TCS can be added on the sales invoice itself (T-6707); the entry goes to [[TDS and TCS]] when the invoice is posted and leaves with it.

**While billing (2026-12-26):** the last price and older prices under a line, what the customer owes, and quantity totals. Built, not merged. Ticket T-6503.
