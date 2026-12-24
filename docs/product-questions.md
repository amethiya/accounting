# Product questions for the product owner

**For:** PO review, 2026-10-22 11:00 · **Written by:** `architect`, 2026-10-21 · **Plan:** `docs/product-plan.md`

**How to use this form.** Each question has options. The box ticked **[x]** is the **default we are building on now**. Leave it if you agree. Otherwise tick a different box, or write your answer under *PO answer*. Nothing waits on this form: work proceeds on the defaults, and a changed answer becomes a follow-up ticket. *Blocks* names the first ticket or step that would have to change.

Open questions already in `docs/open-questions.md` are referenced by number (#nn) rather than restated. Section 13 lists every one still pending and where it is now answered.

---

## 1. Plans and pricing

**Q-PLAN-01 · Plan catalogue.** What plans do we launch with?
- [x] A. Seed the PRD §4.17 indicative plans (CA Free, Silver via CA, Gold direct, Statement Converter, add-ons) as **editable data**, and price them later in the admin portal **(default)**
- [ ] B. Final names, prices and features now (attach the list)

*Blocks:* M26 seed (step 22). *PO answer:*

**Q-PLAN-02 · Wholesale pricing metric (platform → partner).**
- [x] A. Per active client company per year, in slabs (for example up to 100 / 500 / 1,000) **(default)**
- [ ] B. Per practice seat
- [ ] C. Flat tier fee plus overage
- [ ] D. Revenue share on what the partner charges its clients

*Blocks:* M26 entitlement limits. *PO answer:*

**Q-PLAN-03 · What counts against the client-company limit?**
- [x] A. Active companies only. Archived ones are read-only and don't count **(default)**
- [ ] B. Every company ever created

*Blocks:* M26 limits. *PO answer:*

**Q-PLAN-04 · Trials.**
- [x] A. 14 days with full plan features, then read-only with a 30-day grace period. Data is never deleted **(default)**
- [ ] B. 30 days
- [ ] C. No trial for partners, trial for direct businesses only

*Blocks:* M26. *PO answer:*

**Q-PLAN-05 · Who bills the client business?**
- [x] A. The partner bills its own clients inside the product (retail plans, M43). The platform bills only the partner **(default)**
- [ ] B. The platform bills clients directly and pays the partner a commission
- [ ] C. Either, chosen per partner

*Blocks:* M43 (step 24). *PO answer:*

**Q-PLAN-06 · GST on subscription fees.** How is the partner's fee to its client invoiced? (This is an accounting rule, so we will not invent it.)
- [x] A. As an ordinary GST sales invoice from the partner's own "house" company in BooksERP **(default)**
- [ ] B. As a separate billing document outside the books, with GST shown
- [ ] C. Not our concern. The partner invoices outside the product

*Blocks:* M43. *PO answer:*

**Q-PLAN-07 · Downgrades.** A user's role is no longer available on the new plan.
- [x] A. Move them to the nearest available role (a seeded mapping), audit it and notify the owner (PRD §2.6) **(default)**
- [ ] B. Suspend the user until the owner reassigns them

*Blocks:* M26. *PO answer:*

**Q-PLAN-08 · Payment gateway.**
- [x] A. Mock gateway only, behind the `PaymentGateway` interface, until the infrastructure phase **(default)**
- [ ] B. Plan Razorpay as the first real gateway
- [ ] C. Plan Cashfree as the first real gateway

*Blocks:* nothing now. *PO answer:*

**Q-PLAN-09 · Metered limits.**
- [x] A. Meter both invoices per month and statement pages per month **(default)**
- [ ] B. Statement pages only
- [ ] C. Nothing metered. Companies and seats only

*Blocks:* M26 usage counters. *PO answer:*

**Q-PLAN-10 · "Limited access" for the CA on a free client (#20).**
- [x] A. The CA can view books, run statements and export, but cannot post or approve until the client pays **(default)**
- [ ] B. View only
- [ ] C. Full access. The free/paid distinction is dropped

*Blocks:* M26 entitlement filter on M39 scope resolution. *PO answer:*

**Q-PLAN-11 · Practice seats.**
- [x] A. Every firm user (CA Owner to Article) uses one seat. Client users are counted on the client's plan **(default)**
- [ ] B. Only CA Manager and Staff count. Articles are free

*Blocks:* M26. *PO answer:*

## 2. White-label

**Q-WL-01 · Domains.**
- [x] A. A sub-domain per partner (`<partner>.<platform-domain>`), with custom domains later in the infrastructure phase. Locally, host mapping uses `/etc/hosts` and a dev header override **(default)**
- [ ] B. Custom domains only

*Blocks:* M27 (step 23). *PO answer:*

**Q-WL-02 · Where brands live.**
- [x] A. A database table (M27) as the source of truth. The per-portal JSON files stay as the dev and default brand **(default)**
- [ ] B. Keep JSON files, one per partner, committed to the repo

*Blocks:* M27, #46. *PO answer:*

**Q-WL-03 · What a partner can brand.**
- [x] A. Logo, favicon, colour palette (light and dark, contrast-checked), font from an allowed list, product name, login headline and tagline, email sender name and signature, PDF footer **(default)**
- [ ] B. All of A plus custom CSS

*Blocks:* M27. *PO answer:*

**Q-WL-04 · Partner admins and the admin portal (#47).**
- [x] A. Partner Admin and Partner Staff use the admin portal, shown in their own brand **(default)**
- [ ] B. Partners manage everything from inside the web portal. The admin portal is ours only

*Blocks:* M27, M43, M44. *PO answer:*

**Q-WL-05 · "Powered by" attribution.**
- [x] A. Hidden on white-label plans **(default)**
- [ ] B. Always shown, small
- [ ] C. Removable as a paid add-on

*Blocks:* M27. *PO answer:*

**Q-WL-06 · Brand per CA firm under a reseller partner.**
- [x] A. The brand is set at partner level only **(default)**
- [ ] B. Each CA firm can override the partner brand

*Blocks:* M27. *PO answer:*

**Q-WL-07 · Partner onboarding.**
- [x] A. Our team onboards partners through the admin wizard (M44) **(default)**
- [ ] B. Self-serve partner sign-up with trial

*Blocks:* M44. *PO answer:*

## 3. Client-review pipeline

**Q-REV-01 · Default review policy for a client with an active CA engagement.**
- [x] A. Practice review for every document that posts (invoices, credit notes, bills, debit notes, expenses, receipts, payments, journals, stock transfers) **(default)**
- [ ] B. Practice review for purchases and expenses only. Sales post on approval by the client
- [ ] C. The client chooses per document type

*Blocks:* M4 settings defaults, M40. *PO answer:*

**Q-REV-02 · Non-posting documents.** Quotations, sales orders, purchase orders, and delivery challans without a stock effect.
- [x] A. Not reviewed by default. Can be switched on per type **(default)**
- [ ] B. Always reviewed

*Blocks:* M40 adapters. *PO answer:*

**Q-REV-03 · When does a document get its number?** (Numbering is gapless per FY, decided 2026-08-26.)
- [x] A. On submit. A rejected document keeps its number, and an abandoned one is cancelled and stays in the series as cancelled **(default)**
- [ ] B. On approval. The client prints a draft without a number until then
- [ ] C. A provisional number on submit, and the final number on approval

*Blocks:* M4 number series, M5. *PO answer:*

**Q-REV-04 · Printing a submitted, not-yet-approved invoice.**
- [x] A. Allowed, with no marking (the invoice is legally issued when handed over) **(default)**
- [ ] B. Allowed, watermarked "Pending review"
- [ ] C. Not allowed until approved

*Blocks:* M5 PDF. *PO answer:*

**Q-REV-05 · Accountant edits.**
- [x] A. The reviewer may edit any field and then approve. The client sees a before/after diff and is notified, with no client re-approval **(default)**
- [ ] B. Edits return the document to the client, who must accept them
- [ ] C. The reviewer cannot edit, only comment and reject

*Blocks:* M40. *PO answer:*

**Q-REV-06 · Reviewer identity shown to the client.**
- [x] A. The firm's name only **(default)**
- [ ] B. The person's name

*Blocks:* M40, M42. *PO answer:*

**Q-REV-07 · Posting date.**
- [x] A. The document date **(default)**
- [ ] B. The approval date

*Blocks:* M40. *PO answer:*

**Q-REV-08 · Approving a document whose date is in a locked period.**
- [x] A. Blocked. The reviewer rejects it, or someone with the unlock right reopens the period **(default)**
- [ ] B. Allowed for holders of the unlock right, with an audit flag

*Blocks:* M3, M40. *PO answer:*

**Q-REV-09 · Bulk approve in the practice queue.**
- [x] A. Allowed for documents with no validation warnings. Each one posts in its own transaction, after a confirm dialog that shows the count and total **(default)**
- [ ] B. Not allowed. One at a time

*Blocks:* M41. *PO answer:*

**Q-REV-10 · Post-then-review mode** (clients post live, and the accountant reviews afterwards).
- [x] A. Not in v1 **(default)**
- [ ] B. Offered as a per-company option

*Blocks:* M40. *PO answer:*

**Q-REV-11 · Self-approval by the Business Owner under practice review.**
- [x] A. Not allowed while practice review is on **(default)**
- [ ] B. Allowed, flagged in the audit log and the practice queue

*Blocks:* M40. *PO answer:*

**Q-REV-12 · Ageing highlight in the queue.**
- [x] A. Documents waiting more than 48 hours are highlighted, with the threshold set per firm **(default)**
- [ ] B. No SLA highlighting

*Blocks:* M41. *PO answer:*

**Q-REV-13 · Withdrawing a submission.**
- [x] A. The submitter may withdraw only until a reviewer opens or edits it **(default)**
- [ ] B. Any time before approval

*Blocks:* M40. *PO answer:*

**Q-REV-14 · Statement-engine output in the pipeline.** Should settled statement rows be posted by the practice directly, or submitted as a batch for review?
- [x] A. The practice posts them directly (they already did the work). A client who uploads only submits the upload **(default)**
- [ ] B. Always a reviewable batch

*Blocks:* T-0803, M40. *PO answer:*

## 4. Accounting rules

**Q-ACC-01 · Negative amounts (#40).**
- [x] A. Reject negative values wherever an explicit Dr/Cr is given, and in item rates and quantities **(default)**
- [ ] B. Allow, and read a negative as the opposite side

*Blocks:* T-0801 (opening balances). *PO answer:*

**Q-ACC-02 · Period unlock right** (the PRD's "unlock permission"; the fixed vocabulary has no `unlock`).
- [x] A. `accounting.approve` **(default)**
- [ ] B. Amend HANDOFF §5.2 with a new action `unlock`

*Blocks:* T-0801. *PO answer:*

**Q-ACC-03 · Editing a posted voucher.**
- [x] A. Allowed for `<module>.edit` holders until the period is locked. Every edit is kept in a non-disableable edit log (Companies Act Rule 3(1) proviso) **(default)**
- [ ] B. Never edited. Reverse and re-post only

*Blocks:* T-0801. *PO answer:*

**Q-ACC-04 · Cash flow statement method.**
- [x] A. Indirect method **(default)**
- [ ] B. Direct method
- [ ] C. Both

*Blocks:* M9. *PO answer:*

**Q-ACC-05 · Invoice round-off.**
- [x] A. Round the total to the nearest rupee into a "Round Off" ledger, as a per-company toggle that defaults to on **(default)**
- [ ] B. No rounding

*Blocks:* M5. *PO answer:*

**Q-ACC-06 · Advances received** (GST on advances is a tax rule).
- [x] A. v1 records advances without GST and flags them for the accountant **(default)**
- [ ] B. Implement GST on advances (supply the rule)

*Blocks:* M8. *PO answer:*

**Q-ACC-07 · Year-end P&L transfer.**
- [x] A. Add `entity_type` to the company form (proprietorship, partnership, LLP, private or public company). Transfer profit to Capital accounts for proprietorship and partnership, and to Reserves & Surplus (P&L) for LLPs and companies **(default)**
- [ ] B. Always carry it in a "Profit & Loss A/c" ledger, and the accountant transfers it manually

*Blocks:* M11, M45 company form. *PO answer:*

**Q-ACC-08 · Customer credit limits.**
- [x] A. Warn on the invoice, never block **(default)**
- [ ] B. Block above the limit unless an approver overrides

*Blocks:* M5. *PO answer:*

**Q-ACC-09 · Employee reimbursement claims.**
- [x] A. Not in v1 **(default)**
- [ ] B. In Expenses (M7)

*Blocks:* M7. *PO answer:*

**Q-ACC-10 · Ageing buckets.**
- [x] A. PRD's 0–30 / 31–60 / 61–90 / 90+ days, configurable later **(default)**
- [ ] B. Configurable per company from day one

*Blocks:* M49. *PO answer:*

**Q-ACC-11 · Opening-balance side default (#44).**
- [x] A. Customers default to Dr and suppliers to Cr, with the toggle always visible **(default)**
- [ ] B. Always Dr (today's behaviour)

*Blocks:* T-0503 (Masters form copy), M1 follow-up. *PO answer:*

**Q-ACC-12 · Statement grouping voucher model (#7).**
- [x] A. Individual vouchers linked by a `group_id` (HANDOFF's recommendation) **(default)**
- [ ] B. One consolidated voucher per group

*Blocks:* T-0803. *PO answer:*

**Q-ACC-13 · Rows with no counterparty (#50, #53d).**
- [x] A. Allow a statement party to settle to a **ledger** (for example Bank Charges, Salary, Rent) instead of a Masters party. This amends M2-D16 for non-trade rows **(default)**
- [ ] B. Keep M2-D16: every statement party is a Masters customer or supplier

*Blocks:* T-0803 and the categorisation ticket. *PO answer:*

**Q-ACC-14 · Correcting misread statement rows (#51).**
- [x] A. Extracted amounts are never edited. Re-upload a corrected file **(default)**
- [ ] B. Editable by `statement.edit` holders, keeping the original value and re-running the balance check

*Blocks:* T-0803. *PO answer:*

## 5. GST working data

**Q-GST-01 · Who owns the rate and HSN library (#37).**
- [x] A. A platform-maintained library (M46) seeded into each company. A company may add, not edit, statutory entries **(default)**
- [ ] B. Company-owned only (today)

*Blocks:* M46, M12. *PO answer:*

**Q-GST-02 · Units (#36).**
- [x] A. Item unit becomes a pick-list of GST UQC codes **(default)**
- [ ] B. Keep free text and map it at export

*Blocks:* M12, a Masters follow-up. *PO answer:*

**Q-GST-03 · SAC for services (#41).**
- [x] A. Allow a 6-digit SAC in `hsn_code` for service items **(default)**
- [ ] B. Add a separate `sac_code` column

*Blocks:* M5. *PO answer:*

**Q-GST-04 · Item GST rate required (#42).**
- [x] A. Required, as PRD §4.2 says **(default)**
- [ ] B. Optional (today's API)

*Blocks:* M5. *PO answer:*

**Q-GST-05 · ITC capture on purchase lines.**
- [x] A. The accountant sets each line to Eligible (default value), Ineligible (blocked credit) or Reversal required **(default)**
- [ ] B. Eligible or ineligible only

*Blocks:* M6. *PO answer:*

**Q-GST-06 · GSTR-1 export format.**
- [x] A. Both the GST offline-tool JSON and the offline-tool Excel template **(default)**
- [ ] B. JSON only

*Blocks:* M12. *PO answer:*

**Q-GST-07 · Reverse charge (RCM) in v1.**
- [x] A. Yes, as an RCM flag on purchase lines feeding 3B **(default)**
- [ ] B. Later

*Blocks:* M6, M12. *PO answer:*

**Q-GST-08 · Composition-scheme businesses.**
- [x] A. Not in v1. Regular taxpayers only **(default)**
- [ ] B. Support a bill of supply and the CMP-08 working

*Blocks:* M5, M12. *PO answer:*

**Q-GST-09 · State codes (#43).**
- [x] A. Add 96 (foreign), 97 (other territory) and 99 (centre jurisdiction). Exclude legacy 25 and 28 **(default)**
- [ ] B. Keep the 36-entry list

*Blocks:* M5 place of supply. *PO answer:*

**Q-GST-10 · Place of supply for services.**
- [x] A. Default from the customer's state, overridable per invoice **(default)**
- [ ] B. Always chosen on the invoice

*Blocks:* M5. *PO answer:*

**Q-GST-11 · Statement "sides" and GST (#49).**
- [x] A. GST working uses only posted invoices and bills. Statement sides never feed it **(default)**
- [ ] B. Statement sides feed an advisory working

*Blocks:* M12. *PO answer:*

**Q-GST-12 · Invoice number length.** GST invoices allow at most 16 characters.
- [x] A. Enforce 16 characters in the series format validator **(default)**
- [ ] B. Warn only

*Blocks:* M4. *PO answer:*

## 6. Inventory valuation

**Q-INV-01 · Valuation method (HANDOFF §13.4).**
- [x] A. Weighted average by default, with FIFO selectable per company **(default)**
- [ ] B. FIFO only
- [ ] C. Weighted average only

*Blocks:* M14 (step 12). *PO answer:*

**Q-INV-02 · Changing the method.**
- [x] A. Only at the start of a financial year **(default)**
- [ ] B. Any time, with revaluation

*Blocks:* M14. *PO answer:*

**Q-INV-03 · Batch, expiry and serial tracking.**
- [x] A. Not in v1 **(default)**
- [ ] B. Batch and expiry in v1
- [ ] C. Batch, expiry and serial in v1

*Blocks:* M14. *PO answer:*

**Q-INV-04 · Godown master fields (#15).**
- [x] A. Name (required), code, address, active **(default)**
- [ ] B. Add GSTIN per godown (multi-state registrations)

*Blocks:* M14. *PO answer:*

**Q-INV-05 · Negative stock.**
- [x] A. Warn and allow **(default)**
- [ ] B. Block

*Blocks:* M14, M5. *PO answer:*

**Q-INV-06 · Delivery challan stock effect.**
- [x] A. The challan reduces stock when approved, and an invoice raised against it does not reduce stock again **(default)**
- [ ] B. Only invoices move stock

*Blocks:* M5, M14. *PO answer:*

## 7. Numbering

**Q-NUM-01 · Series format.**
- [x] A. `{PREFIX}/{FY}/{SEQ}`, for example `INV/25-26/00001`, with the prefix editable per company **(default)**
- [ ] B. `{PREFIX}{SEQ}` with no FY token

*Blocks:* M4 (step 09). *PO answer:*

**Q-NUM-02 · Series per branch or godown.**
- [x] A. One series per document type per company **(default)**
- [ ] B. Optional series per branch

*Blocks:* M4. *PO answer:*

**Q-NUM-03 · Quotation, sales order, challan and PO numbering.**
- [x] A. Their own gapless series, the same as invoices **(default)**
- [ ] B. Own series, gaps allowed

*Blocks:* M4. *PO answer:*

**Q-NUM-04 · Manual numbers.**
- [x] A. Only through imports (migration from Tally or Excel) **(default)**
- [ ] B. A per-document manual override for authorised roles

*Blocks:* M4, M15. *PO answer:*

**Q-NUM-05 · Starting number mid-year** (a client moving to us in October).
- [x] A. The series start number is editable once, before the first document of the FY **(default)**
- [ ] B. Always starts at 1

*Blocks:* M4. *PO answer:*

## 8. Roles and permissions

**Q-ROLE-01 · PRD §2.4 reconciliation (#1, #48).**
- [x] A. The PRD matrix becomes the source of truth for the seed in T-0602. "S" cells are written per module in the ticket for PO sign-off **(default)**
- [ ] B. Keep the provisional seed

*Blocks:* T-0602. *PO answer:*

**Q-ROLE-02 · Who manages engagements (adds clients to the firm).**
- [x] A. CA Owner, via `company.create` at CA-firm scope. CA Manager cannot (PRD §2.2) **(default)**
- [ ] B. CA Owner and CA Manager

*Blocks:* T-0601. *PO answer:*

**Q-ROLE-03 · Who can revoke a firm's access to the client's books.**
- [x] A. Business Owner, via `users.edit` at company scope **(default)**
- [ ] B. Business Owner and Accountant/Manager

*Blocks:* T-0601, T-0603. *PO answer:*

**Q-ROLE-04 · Document requests and voucher queries.**
- [x] A. Reuse `tasks.create` (practice raises) and `tasks.edit` (client fulfils) **(default)**
- [ ] B. A new module key (HANDOFF §5.2 amendment)

*Blocks:* M17, M18. *PO answer:*

**Q-ROLE-05 · New module keys** for TDS, assistant, payroll and budgets.
- [x] A. Amend HANDOFF §5.2 one module at a time, when that module's ticket is written **(default)**
- [ ] B. Fold them into existing keys (TDS into `gst`, and so on)

*Blocks:* M13, M21, M24, M31. *PO answer:*

**Q-ROLE-06 · Self-service routes** (own profile, language, notifications).
- [x] A. A `selfService: true` route flag allowed **only** on `/me/*` routes, enumerated and checked by the matrix suite **(default)**
- [ ] B. A permission key every role holds

*Blocks:* M45, M16. *PO answer:*

**Q-ROLE-07 · One active session (#8, #9).**
- [ ] A. Keep one session per user, including mobile
- [x] B. Allow one web plus one mobile session **(built 2026-12-24, T-6101; big decision #104)**

*Blocks:* M37. *PO answer:*

**Q-ROLE-08 · Article/Intern "S" cells.**
- [x] A. "S" means submit for review only, on every module **(default)**
- [ ] B. Per-module meaning in T-0602

*Blocks:* T-0602. *PO answer:*

**Q-ROLE-09 · CA Staff "delete S".**
- [x] A. May void only their own unposted drafts **(default)**
- [ ] B. May void posted entries in unlocked periods

*Blocks:* T-0602. *PO answer:*

**Q-ROLE-10 · Sales User recording receipts** (PRD §2.2 allows it, but Sales User has no banking).
- [x] A. The receipt-against-invoice route accepts `sales.create` as well as `banking.create` **(default)**
- [ ] B. Grant `banking.create` to Sales User

*Blocks:* M8. *PO answer:*

**Q-ROLE-11 · Support access with consent.**
- [x] A. The client grants a read-only window of 24 hours, which the client can revoke early. Every request is audited **(default)**
- [ ] B. A longer or editable window

*Blocks:* M46. *PO answer:*

**Q-ROLE-12 · `partners` and `cafirms` module keys (#21).**
- [x] A. Defer. Keep reusing `company.*` with containment **(default)**
- [ ] B. Add them in T-0601

*Blocks:* none. *PO answer:*

## 9. UI and branding

**Q-UI-01 · Animation library.**
- [x] A. CSS only (`tailwindcss-animate` and Radix states). No runtime library **(default)**
- [ ] B. Add framer-motion

*Blocks:* T-0501. *PO answer:*

**Q-UI-02 · Density.**
- [x] A. Compact in practice mode, comfortable in client mode **(default)**
- [ ] B. One density everywhere, with a user toggle

*Blocks:* M41, M42. *PO answer:*

**Q-UI-03 · PDF brand source before M27 (#46).**
- [x] A. Pull a minimal read-only `brands` table forward into step 13 (Sales) **(default)**
- [ ] B. A backend-owned copy of the default brand file until M27

*Blocks:* M5 PDF. *PO answer:*

**Q-UI-04 · Dark mode in the admin portal.**
- [x] A. Not yet **(default)**
- [ ] B. Yes, in T-0501

*Blocks:* none. *PO answer:*

**Q-UI-05 · Partner-overridable copy.**
- [x] A. Only the `brand` namespace (product name, tagline, login text, support line, email signature) **(default)**
- [ ] B. Any key

*Blocks:* T-0501 mechanism, M27. *PO answer:*

**Q-UI-06 · Keyboard-first flows.**
- [x] A. Shortcuts in the review queue and voucher entry, with a "?" help sheet **(default)**
- [ ] B. Mouse-first only

*Blocks:* M41, M3. *PO answer:*

**Q-UI-07 · One app or two for practice and client.**
- [x] A. One web app. Navigation mode follows the active scope (practice or company) **(default)**
- [ ] B. A separate client app

*Blocks:* M39, M42. *PO answer:*

**Q-UI-08 · Logos on documents.**
- [x] A. Invoices carry the **company's** logo. App chrome, emails and login carry the **partner's** brand **(default)**
- [ ] B. The partner brand on invoices too

*Blocks:* M5, M27. *PO answer:*

## 10. Languages

**Q-LANG-01 · Launch languages.**
- [x] A. English at launch, with Hindi next. Hindi files are scaffolded in T-0501 **(default)**
- [ ] B. English and Hindi both at launch

*Blocks:* T-0501 scope. *PO answer:*

**Q-LANG-02 · Order of regional languages.**
- [x] A. Marathi, Gujarati, Tamil, Telugu, Kannada, Bengali, Malayalam, Punjabi **(default)**
- [ ] B. Another order (list it)

*Blocks:* none (files are added when ready). *PO answer:*

**Q-LANG-03 · Who translates.**
- [x] A. The PO supplies reviewed translations. Machine drafts are allowed only as input to that review **(default)**
- [ ] B. Machine translation is acceptable for launch

*Blocks:* the Hindi release. *PO answer:*

**Q-LANG-04 · Digits.**
- [x] A. Latin digits in every language, with lakh/crore grouping **(default)**
- [ ] B. Native-script digits in regional languages

*Blocks:* T-0501. *PO answer:*

**Q-LANG-05 · Document language** (invoice PDF, emails).
- [x] A. The company's default language, falling back to English. Bilingual invoices later **(default)**
- [ ] B. The viewer's language

*Blocks:* M5. *PO answer:*

**Q-LANG-06 · Accounting terms in Hindi.**
- [x] A. Translate labels, but keep statutory abbreviations and codes (GSTIN, PAN, HSN, Dr/Cr, IGST) as they are **(default)**
- [ ] B. Translate everything

*Blocks:* the Hindi release. *PO answer:*

## 11. Tenancy

**Q-TEN-01 · An accountant firm that buys white-label.**
- [x] A. Becomes a Partner plus one CA firm, created together. The owner holds Partner Admin and CA Owner **(default)**
- [ ] B. A new single "practice" tier replacing partner and CA firm

*Blocks:* T-0601, M44. *PO answer:*

**Q-TEN-02 · `companies.ca_firm_id` versus `ca_firm_clients`.**
- [x] A. `ca_firm_clients` is the authority (revocable). `ca_firm_id` stays as the managing firm and must match an active engagement **(default)**
- [ ] B. Drop `ca_firm_id`

*Blocks:* T-0601. *PO answer:*

**Q-TEN-03 · Can a client have two firms at once** (for example an auditor firm and a bookkeeping firm)?
- [x] A. Yes, several active engagements. One of them is the managing firm whose queue receives submissions **(default)**
- [ ] B. Exactly one firm

*Blocks:* T-0601, M40 routing. *PO answer:*

**Q-TEN-04 · Memberships versus role assignments (#22).**
- [x] A. Membership is derived. Granting a company role creates the membership, and removing the last role removes it **(default)**
- [ ] B. A separate directory record

*Blocks:* M45. *PO answer:*

**Q-TEN-05 · A CA firm editing its own name and registration number (#23).**
- [x] A. CA Owner may edit **(default)**
- [ ] B. Platform or partner only (today)

*Blocks:* T-0603. *PO answer:*

## 12. Scope and process

**Q-EXCL-01 · Exclusions.** Confirm: GST filing, IRN, e-way bill API, GSP fetch, ITR filing, WhatsApp Business API, real payment gateway and the Tally Connector desktop app are out of scope (catalogue X1–X7).
- [x] A. Confirmed **(default)**
- [ ] B. Bring some back (name them)

*Blocks:* none. *PO answer:*

**Q-PROC-01 · HANDOFF deviations in `docs/product-plan.md` §11** (phase order, new modules, error envelope `params`, new frontend dependencies).
- [x] A. Acknowledged. Proceed **(default)**
- [ ] B. Discuss first

*Blocks:* T-0501, T-0502. *PO answer:*

**Q-PROC-02 · Tests.**
- [x] A. Stay paused. Verification is lint, typecheck, build, a live check and `reviewer` **(default)**
- [ ] B. Resume tests from module N

*Blocks:* none. *PO answer:*

**Q-PROC-03 · Admin portal work.** The 2026-09-28 instruction was "web only". Subscriptions, white-label and partner onboarding need the admin portal.
- [x] A. The admin portal is in scope from step 22 **(default)**
- [ ] B. Keep it out. Build partner screens in web

*Blocks:* M26, M43, M44, M46. *PO answer:*

**Q-PROC-04 · Real bank statement samples (#6).**
- [x] A. Bank-specific parsers wait for real redacted samples. Please supply one PDF and one netbanking Excel each for the top 5 banks (default candidates: SBI, HDFC, ICICI, Axis, Kotak) **(default)**
- [ ] B. Build from public layouts without samples

*Blocks:* the parser follow-up. *PO answer:*

**Q-PROC-05 · Statement file retention (#52).**
- [x] A. Keep uploaded files for 8 years (the books-of-account retention period). Discard hides the file at once and deletes it after 30 days. Encryption at rest is required when storage leaves the laptop **(default)**
- [ ] B. Delete on discard immediately

*Blocks:* T-0412 (no change in Module 2 code), the infrastructure phase. *PO answer:*

---


## 12b. Public product website (M50)

**Q-WEB-01 · Public product name and domain.** What name and domain should the website use?
- [x] A. Keep "BooksERP" as a placeholder brand token until you choose **(default)**
- [ ] B. A new name and domain (write it under PO answer)

*Blocks:* M50 (final step). *PO answer:*

**Q-WEB-02 · Pricing on the website.**
- [x] A. Show plan tiers with prices from the M26 catalogue **(default)**
- [ ] B. Show tiers with "Contact sales" and no prices
- [ ] C. No pricing page

*Blocks:* M50. *PO answer:*

**Q-WEB-03 · Contact and demo requests.**
- [x] A. A form that stores leads in the BooksERP database, shown in the admin portal **(default)**
- [ ] B. Show only an email address and phone number
- [ ] C. A WhatsApp click-to-chat link

*Blocks:* M50. *PO answer:*

**Q-WEB-04 · 3D and animation approach.**
- [x] A. Realistic 3D with Three.js (a ledger book opening, documents flowing) plus scroll animation, with a lightweight fallback on phones **(default)**
- [ ] B. 2.5D only (CSS and SVG parallax), lighter and faster
- [ ] C. Pre-rendered video loops

*Blocks:* M50. *PO answer:*


## 12c. Role changes from matching the PRD permission matrix (T-0602)

**Q-RBAC-01 · Data-Entry Operator and "Add against party".** The PRD matrix doesn't give operators the statement "assign" action.
- [x] A. Follow the PRD: operators can no longer assign statement rows to parties **(default)**
- [ ] B. Keep it: operators can still assign rows

*Blocks:* T-0602. *PO answer:*

**Q-RBAC-02 · Platform Admin and Support Agent viewing a client's books.**
- [x] A. Follow the PRD: no books view (support staff use an audited "support access" later) **(default)**
- [ ] B. Keep read-only books view for both roles

*Blocks:* T-0602. *PO answer:*

**Q-RBAC-03 · Accountant/Manager and company settings and the audit log.**
- [x] A. Follow the PRD: no settings and no audit log **(default)**
- [ ] B. Keep access to both

*Blocks:* T-0602. *PO answer:*

**Q-RBAC-04 · CA Manager and firm settings and user management.**
- [x] A. Follow the PRD: no firm settings and no user management **(default)**
- [ ] B. Keep both

*Blocks:* T-0602. *PO answer:*


## 12d. Accounting engine (T-0801–T-0807)

**Q-ACC-20 · Who can edit a posted voucher?** Q-ACC-03 A currently lets every `accounting.edit` holder do it, including Article/Intern and Data-Entry Operator.
- [x] A. Also require `accounting.approve`, so only approvers edit posted vouchers **(default)**
- [ ] B. Any `accounting.edit` holder, as Q-ACC-03 A says

*Blocks:* T-0802. *PO answer:*

**Q-ACC-21 · Can journal vouchers use cash or bank ledgers?**
- [x] A. Yes, allowed **(default)**
- [ ] B. No. Cash and bank movements must use payment, receipt or contra

*Blocks:* T-0801. *PO answer:*

**Q-ACC-22 · How far ahead can a voucher be dated?**
- [x] A. Up to the end of the next financial year **(default)**
- [ ] B. Up to today only
- [ ] C. Within the current financial year only

*Blocks:* T-0801. *PO answer:*

**Q-ACC-23 · Voiding a voucher that has already been reversed.** Voiding the original leaves only its reversal in the books.
- [x] A. Block it: a reversed voucher can be neither voided nor edited **(default)**
- [ ] B. Allow it: voiding the original also voids its reversal

*Blocks:* T-0802. *PO answer:*

**Q-NUM-06 · Number token for a calendar-year financial year (Jan–Dec).**
- [x] A. "26", a single year **(default)**
- [ ] B. "26-26"
- [ ] C. "2026"

*Blocks:* nothing now. *PO answer:*

**Q-USR-01 · How long does an invitation link stay valid?**
- [x] A. 7 days **(default)**
- [ ] B. 48 hours
- [ ] C. 30 days

*Blocks:* T-0703. *PO answer:*

## 12e. Company settings, review pipeline and practice queue (T-0901–T-1103)

**Q-REV-15 · CA Staff in the review queue.** CA Staff hold no `accounting.approve` (PRD §2.4 "approve entries (checker)" is "—" for them).
- [x] A. CA Staff open, read and comment on submitted documents (internal notes included). Only approvers (CA Owner, CA Manager) edit, approve or return them **(default)**
- [ ] B. CA Staff may also edit a submission and return it to the client; approving stays with Owner and Manager
- [ ] C. Give CA Staff `<module>.approve` for reviewable documents

*Blocks:* T-1001 D6, T-1102. *PO answer:*

**Q-REV-16 · Default review policy for a company with no accountant engaged.** Product-plan §4.3 suggested "internal" for self-managed companies with more than one user; with maker-checker, a company whose only approver is the owner could then never approve the owner's own entries, and the policy would change by itself when a second user is invited.
- [x] A. Off: users who may approve post directly (with a confirmation); everyone else submits to the company's approvers. Internal maker-checker is a deliberate choice in Settings **(default)**
- [ ] B. Internal maker-checker whenever the company has more than one user

*Blocks:* T-0901 D3/D4. *PO answer:*

**Q-REV-17 · Who may change a company's review policy.**
- [x] A. Anyone with company settings rights: the Business Owner, and the CA Owner through the managing firm. Every change is in the audit log **(default)**
- [ ] B. The Business Owner only
- [ ] C. While a firm is engaged, the firm only

*Blocks:* T-0901 D12, T-0903. *PO answer:*

**Q-REV-18 · Documents waiting with the accountant when the engagement ends or is revoked.**
- [x] A. They stay submitted and move to the company's own approvers at once; if the engagement is restored they move back to the firm **(default)**
- [ ] B. They are returned to the client automatically

*Blocks:* T-1001 D5, T-1103. *PO answer:*

**Q-REV-19 · Under practice review, may the client's approvers edit, void or reverse an entry that has already posted?**
- [x] A. No. Only the engaged firm changes posted entries while it reviews the books **(default)**
- [ ] B. Yes, with an audit flag the firm sees

*Blocks:* T-1002 D4. *PO answer:*

**Q-REV-20 · Review policy set to "By our accountant" but no accountant is engaged when a document is submitted.**
- [x] A. The document goes to the company's own approvers and shows "no accountant engaged" **(default)**
- [ ] B. Submission is refused until a firm is engaged or the policy is changed

*Blocks:* T-1001 D4. *PO answer:*

**Q-REV-21 · Who approves under internal review or with review off, when a firm is also engaged?**
- [x] A. The company's approvers and the engaged firm's approvers (never the submitter) **(default)**
- [ ] B. The company's approvers only

*Blocks:* T-1001 D5. *PO answer:*

**Q-REV-22 · When does a manual voucher (journal, payment, receipt, contra) get its number?** Q-REV-03 A numbers documents on submit because invoices are handed to customers before review; a journal is not.
- [x] A. On approval, when it posts **(default)**
- [ ] B. On submit, like invoices

*Blocks:* T-1002 D2. *PO answer:*

**Q-SET-01 · Are prices entered including tax by default?**
- [x] A. No: prices exclude tax unless the company switches it on **(default)**
- [ ] B. Yes: prices include tax by default

*Blocks:* T-0901 D8, M5, M6. *PO answer:*

**Q-SET-02 · Default payment terms when the customer or supplier has no credit days.**
- [x] A. Due on the document date (0 days); the company can change it **(default)**
- [ ] B. 15 days
- [ ] C. 30 days

*Blocks:* T-0901 D8, M49. *PO answer:*

**Q-SET-03 · Which optional features are on for a new company** (each becomes switchable when its module ships)?
- [x] A. On: quotations, inventory. Off: sales orders, delivery challans, recurring invoices, purchase orders, multiple godowns, cost centres, projects **(default)**
- [ ] B. Everything on

*Blocks:* T-0901 D7, M5, M6, M14. *PO answer:*

**Q-NUM-07 · Changing a series prefix after numbers have been issued in the financial year.**
- [x] A. Not allowed for that year; the change applies from the next year through the company template **(default)**
- [ ] B. Allowed; numbers after the change use the new prefix

*Blocks:* T-0902 D5. *PO answer:*

## 12f. Inventory core (T-1201–T-1209)

Proposed by `architect` in T-1201 (full wording and options at the end of `docs/tickets/T-1201-inventory-schema-stock-ledger.md`). Each is built on its default (A) until the PO answers in the decision sheet. Q-INV-07 is the only one answered so far. The M14 core is built on all of these (record: `docs/features/inventory/v2.md`).

- **Q-INV-07 · How does stock reach the books?** **Answered by the PO on 2026-10-23: A, periodic (Tally-style).** Stock posts no vouchers, and closing stock comes from the valuation at the report date. B: perpetual.
- **Q-INV-08 · Who sees stock value and cost?** A (default): holders of `accounting.view`; Store and Sales users see quantities only. B: a new key.
- **Q-INV-09 · Weighted average flavour.** A (default): a moving average per item across all godowns, recomputed on read. B: a per-godown average.
- **Q-INV-10 · Valuing negative stock.** A (default): at the last known unit cost, flagged `costMissing` when there is none; the next inflow resets or settles it. B: at zero.
- **Q-INV-11 · Are stock transfers and adjustments reviewed by default?** A (default): no; they are non-posting, and review can be switched on per type. B: treat them as posting types.
- **Q-INV-12 · Opening stock per godown.** A (default): it goes to the default godown and is moved by a day-one transfer. B: per-godown opening quantities.
- **Q-INV-13 · Who may change the valuation method?** A (default): `settings.edit` holders, for an FY with no valued movements. B: also `inventory.approve` holders.
- **Q-INV-14 · Cost of stock found in excess.** A (default): the current unit cost on that date, unless a value-viewer types one. B: always typed.
- **Q-INV-15 · Store User and items.** A (default): creates and edits goods items through `/inventory/items`, with rates hidden by permission. B: read-only.

## 12g. Review pipeline follow-ups

- **Q-REV-23 · Under review policy `none`, should approvers see both Submit and Post?** A (default): yes, a second look stays optional. B: Post only.

## 12h. Sales (T-13xx)

Proposed by `architect` in the M5 tickets (T-1301–T-1314). Each one is being built on its default (A) until the PO answers. None blocks a ticket. Where the law or the PRD is silent, the default is the conservative, commonly used Indian practice, and the question says so.

**Q-SAL-01 · A company without a GSTIN raising invoices.** A GST tax invoice needs the supplier's GSTIN (Rule 46).
- [x] A. Invoices, credit notes and delivery challans need the company's GSTIN and state before they are numbered (submit, post or issue). Drafts are allowed. Unregistered businesses get a bill of supply later, together with Q-GST-08 **(default)**
- [ ] B. Let unregistered companies issue invoices without tax now

*Blocks:* T-1302 D4. *PO answer:*

**Q-SAL-02 · Default place of supply for goods.** (Q-GST-10 A covers services.)
- [x] A. The customer's (bill-to) state, which the user can change on each document. A ship-to address does not change it automatically, because in a bill-to/ship-to sale the place of supply can be the buyer's state **(default)**
- [ ] B. The ship-to state whenever a ship-to address is given

*Blocks:* T-1302 D3. *PO answer:*

**Q-SAL-03 · Union territories without a legislature** (Chandigarh, Dadra and Nagar Haveli and Daman and Diu, Lakshadweep, Andaman and Nicobar, Ladakh).
- [x] A. The state half of the tax is labelled UTGST on documents when the company is in one of these UTs. It is still posted to the Output SGST ledger and reported in the SGST/UTGST column **(default)**
- [ ] B. Always label it SGST

*Blocks:* T-1301 D5, T-1307. *PO answer:*

**Q-SAL-04 · Exports and SEZ supplies.**
- [x] A. Not as special supply types in v1. Places of supply 96 (foreign) and 97 (other territory) are inter-state and charged IGST at the item rate (export or supply with payment of IGST). Zero-rated supply under LUT or bond, SEZ supplies within the same state, and deemed exports are not supported, and the accountant adjusts them with a journal **(default)**
- [ ] B. Add a supply type on the invoice now (export with or without payment, SEZ with or without payment, deemed export)

*Blocks:* T-1301 D5; M32 later. *PO answer:*

**Q-SAL-05 · How tax is rounded.**
- [x] A. Each line's CGST, SGST, IGST and cess are computed on that line's taxable value and rounded half-up to the paisa. Invoice totals are the sums of the lines **(default)**
- [ ] B. Tax is computed once per tax rate on the invoice's total taxable value at that rate

*Blocks:* T-1301 compute. *PO answer:*

**Q-SAL-06 · Discounts.**
- [x] A. A discount on each line, as a percentage or an amount, taken before tax so it reduces the taxable value. No invoice-level discount in v1 **(default)**
- [ ] B. Also an invoice-level discount, spread across the lines

*Blocks:* T-1301, T-1311. *PO answer:*

**Q-SAL-07 · Sales ledger.**
- [x] A. One sales ledger per document. It defaults to "Sales", and any income ledger can be chosen **(default)**
- [ ] B. A sales ledger per item or per line

*Blocks:* T-1301 D8. *PO answer:*

**Q-SAL-08 · Which account a credit note debits.**
- [x] A. The same sales ledger as the original invoice (net sales). The returns register is built from the credit notes themselves **(default)**
- [ ] B. A separate "Sales Returns" ledger under Sales Accounts

*Blocks:* T-1305 D5. *PO answer:*

**Q-SAL-09 · Changing a posted invoice.**
- [x] A. Never edited. Cancel it (the number stays in the register as cancelled) and issue a new one, or raise a credit note **(default)**
- [ ] B. Approvers can edit it until the period is locked, as with vouchers (Q-ACC-20), with the voucher re-posted and the edit log kept

*Blocks:* T-1302 D8. *PO answer:*

**Q-SAL-10 · Time limit for credit notes** (Section 34(2); the window changes by notification, so it can't be hard-coded).
- [x] A. No check in v1. M12's GST working flags late credit notes, using a window stored as data **(default)**
- [ ] B. Warn at entry when the window has passed (window stored as data)

*Blocks:* T-1305 D1. *PO answer:*

**Q-SAL-11 · Kinds of credit note.**
- [x] A. Two kinds, both against one posted invoice. A goods return (quantities, stock comes back in) and a value adjustment (a post-sale discount or price correction, no stock). Neither can exceed what is left on the invoice **(default)**
- [ ] B. Goods returns only

*Blocks:* T-1305 D2. *PO answer:*

**Q-SAL-12 · Stock value of goods a customer returns.**
- [x] A. The item's current unit cost on the credit-note date (as Q-INV-14 A for stock found in excess) **(default)**
- [ ] B. The cost at which the goods originally went out

*Blocks:* T-1305 D5, M14 valuation. *PO answer:*

**Q-SAL-13 · Delivery challans: review and who can issue them.**
- [x] A. Treated like stock transfers (Q-INV-11 A): no voucher, not reviewed under the automatic policy, and review can be switched on per type. Issuing directly needs `sales.approve` because it moves stock. Everyone else saves and submits **(default)**
- [ ] B. Treated as posting documents and reviewed by the engaged firm by default

*Blocks:* T-1304 D2/D3. *PO answer:*

**Q-SAL-14 · Who can issue quotations and sales orders.**
- [x] A. Anyone with `sales.create` (including the Sales User) issues them directly while review is off for the type. The number is given at issue **(default)**
- [ ] B. They need `sales.approve`, like invoices

*Blocks:* T-1304 D2. *PO answer:*

**Q-SAL-15 · Sales debit notes (supplementary invoices for an upward price revision).**
- [x] A. Not in v1. Raise a new invoice **(default)**
- [ ] B. Add a sales debit note now

*Blocks:* none (a later ticket). *PO answer:*

**Q-SAL-16 · Recurring invoices missed while the system was off.**
- [x] A. Create every missed invoice (at most 24 per profile per run), each dated on its scheduled date, always as drafts **(default)**
- [ ] B. Create only the most recent missed invoice

*Blocks:* T-1306 D3. *PO answer:*

**Q-SAL-17 · Language of the amount in words.**
- [x] A. English, Indian system (lakh and crore), on every document whatever its language. Words in Hindi and other languages come with bilingual invoices later **(default)**
- [ ] B. Words in the document's language now

*Blocks:* T-1307 D10. *PO answer:*

**Q-SAL-18 · Copy labels on invoices and challans (Rule 48).**
- [x] A. Offer "Original for Recipient", "Duplicate for Transporter" and "Triplicate for Supplier" when printing. Original is the default **(default)**
- [ ] B. No copy labels

*Blocks:* T-1307 D8, T-1314. *PO answer:*

**Q-SAL-19 · Which sales documents a Sales User sees.**
- [x] A. Every sales document of the company (PRD §2.2 sets no limit) **(default)**
- [ ] B. Only the documents they created

*Blocks:* T-1302 D13. *PO answer:*

**Q-SAL-20 · Adding a new customer from the invoice form.**
- [x] A. Only users who may create masters get the "New customer" link. The Sales User holds only `masters.view` (PRD: "view customers") and asks someone else to add the customer **(default)**
- [ ] B. Let the Sales User create customers (customers only, no other masters)

*Blocks:* T-1311. *PO answer:*

**Q-SAL-21 · Invoice lines without an item.**
- [x] A. Every line needs an item from Masters (HSN/SAC, unit and GST rate come from it, and the user can adjust them on the line) **(default)**
- [ ] B. Allow free-text lines with HSN and GST typed by hand

*Blocks:* T-1301 D9. *PO answer:*

**Q-SAL-22 · One invoice for several delivery challans.**
- [x] A. Allowed when the challans belong to the same customer and have the same place of supply **(default)**
- [ ] B. One challan per invoice

*Blocks:* T-1304 D8. *PO answer:*

**Q-SAL-23 · Product attribution on printed documents.**
- [x] A. None. Invoices and other documents carry the company's identity only, with no "generated by" line **(default)**
- [ ] B. A small "Generated by <brand>" line in the footer

*Blocks:* T-1307 D7. *PO answer:*

**Q-SAL-24 · Tax-inclusive prices.** When a price includes tax, the tax is computed on the derived taxable value, so the line total can differ from the typed price by a paisa.
- [x] A. Keep the statutory calculation (tax = rate × taxable value). The paisa difference goes into round-off **(default)**
- [ ] B. Adjust the taxable value so the line total always equals the typed price

*Blocks:* T-1301 compute. *PO answer:*

**Q-SAL-25 · Ledger default whose name is already taken.** When Sales needs the "Output CGST" (or "Sales") ledger and a ledger with that name already exists in another group, or exists but is inactive, the system cannot adopt it safely.
- [x] A. Refuse with a clear error (ACCOUNTING_LEDGER_DEFAULT_CONFLICT) so the owner renames or moves the old ledger; never guess **(default)**
- [ ] B. Create a second ledger with a suffixed name ("Output CGST (2)")
- [ ] C. Adopt it anyway and move it into the expected group

*Blocks:* T-1301 D7 (built as A). *PO answer:*

**Q-SAL-26 · Company state missing when saving a sales document.** The GST split (CGST+SGST or IGST) cannot be computed without the company's own state, so a draft cannot be totalled.
- [x] A. Refuse the save with SALES_COMPANY_STATE_REQUIRED (a missing GSTIN still only blocks posting) **(default)**
- [ ] B. Save the draft with no tax split and compute it later

*Blocks:* T-1302 D2/D4 (built as A). *PO answer:*

**Q-SAL-27 · Converting a document of another customer.** An invoice line may point at a quotation, order or challan line (T-1304 conversions). Should the customer have to match?
- [x] A. Yes: the source must be the same customer, otherwise SALES_CONVERSION_SOURCE_INVALID **(default)**
- [ ] B. No: allow it, the user may re-bill another customer

*Blocks:* T-1302 D9 (built as A). *PO answer:*

**Q-SAL-28 · Prices on a delivery challan PDF.** The ticket gives one line table for every sales document. A challan that travels with goods is often shown to the transporter or the store.
- [x] A. Print the same table as an invoice (rate, discount, taxable value and tax columns) **(default)**
- [ ] B. Print quantities only (no rate, tax or totals) unless the company turns "show prices on challan" on

*Blocks:* T-1307 D7 (built as A). *PO answer:*

**Q-SAL-29 · Competing drafts taking the same source quantity.** Two drafts (say two invoices) may be made from the same challan, each for the full quantity; the draft shows a warning. When one of them is posted or issued, what should the other see?
- [x] A. The check that blocks issue, post and submit counts only issued and posted documents, so the first to post wins and the other is refused with the quantity left. Drafts still count for the warning on the draft **(default)**
- [ ] B. Drafts also count at post time, so neither can post until one is discarded

*Blocks:* T-1304 AC10 (built as A). *PO answer:*

**Q-SAL-30 · Amount discounts on a part conversion.** A line with a fixed amount discount (not a percent) is converted for only part of its quantity.
- [x] A. The discount amount is taken in proportion to the converted quantity (rounded to 4 decimals before the usual tax rounding) **(default)**
- [ ] B. Copy the full amount discount to the part quantity

*Blocks:* T-1304 D8 (built as A). *PO answer:*

**Q-SAL-31 · Voiding a quotation or order that already has documents made from it.** A quotation with a live order, or an order with a live challan or invoice (drafts included).
- [x] A. Refused with SALES_DOCUMENT_HAS_DEPENDENTS until those documents are voided or discarded (same rule as a challan) **(default)**
- [ ] B. Allow it and leave the later documents standing

*Blocks:* T-1304 D4, D7 (built as A). *PO answer:*

**Q-SAL-32 · Godown on a challan converted from an order.** An order line may name a godown; the challan taken from it is the document that moves the stock.
- [x] A. The challan line keeps the order line's godown; with none, the challan's header godown, then the company default **(default)**
- [ ] B. Always the challan's header godown

*Blocks:* T-1304 D4, D8 (built as A). *PO answer:*

**Q-SAL-33 · Converting a document with nothing left.** Every line of the source is already fully taken by live documents and the caller names no lines.
- [x] A. Refuse with SALES_CONVERSION_SOURCE_INVALID. Naming lines and quantities explicitly still creates a draft with the over-quantity warning **(default)**
- [ ] B. Create an empty draft the user fills in

*Blocks:* T-1304 D8 (built as A). *PO answer:*

### T-1311 web (Sales invoices): defaults taken

| ID | Question | Options (default marked) |
|---|---|---|
| Q-SAL-25 | The sales-ledger picker on the invoice form: which ledgers does it offer? The masters ledger list cannot filter by nature yet. | **A (default): all active ledgers; the server refuses a non-income one with `SALES_LEDGER_INVALID`.** B: add a `nature` filter to `GET /masters/ledgers` and offer income ledgers only. |
| Q-SAL-26 | An item with a zero sale rate: prefill the line rate with 0.00? | **A (default): leave the rate blank (zero reads as "not set").** B: prefill 0.00. |
| Q-SAL-27 | Show the sales ledger's name on the invoice view to everyone with `sales.view`? | **A (default): only holders of `accounting.view`.** B: everyone. |

## 12i. Purchase (T-14xx)

Proposed by `architect` in the M6 tickets (T-1401–T-1415). Each one is being built on its default (A) until the PO answers. None blocks a ticket. Where the law or the PRD is silent, the default is the conservative, commonly used Indian practice, and the question says so. Q-GST-05 A (ITC per line) and Q-GST-07 A (RCM flag per line) are the PO-level defaults these build on.

**Q-PUR-01 · When does a purchase bill get its internal number?**
- [x] A. When it posts (direct post or approval), like a journal (Q-REV-22 A). Nothing is handed to the supplier, and the supplier's own bill number is shown everywhere until then **(default)**
- [ ] B. On submit, like sales invoices

*Blocks:* T-1402 D5, T-1403 D1. *PO answer:*

**Q-PUR-02 · How "Ineligible" and "Reversal required" ITC lines are booked.**
- [x] A. Their GST is added to the cost (debited to the bill's purchase ledger and included in the stock cost). Only "Eligible" tax goes to the Input tax ledgers. The two kinds stay separate for GST working data (M12 decides how each reaches GSTR-3B) **(default)**
- [ ] B. Post every line's tax to Input, and the accountant reverses the ineligible part with a journal

*Blocks:* T-1401 D7, T-1402 D6. *PO answer:*

**Q-PUR-03 · Who may set a line's ITC eligibility and reverse-charge flag?** (Q-GST-05 A says the accountant sets them.)
- [x] A. Anyone who may edit the bill; it defaults to Eligible and no RCM, and the reviewer checks and corrects it before approving **(default)**
- [ ] B. Only approvers (`purchase.approve`); others always save Eligible / no RCM

*Blocks:* T-1402 D3. *PO answer:*

**Q-PUR-04 · Booking reverse charge.**
- [x] A. The supplier is credited the taxable value only. The tax is credited to "RCM CGST/SGST/IGST/Cess Payable" ledgers under Duties & Taxes and, for an Eligible line, debited to Input (otherwise to cost) on the bill date. The timing of the credit in GSTR-3B (after the tax is paid) is reported by M12 **(default)**
- [ ] B. Credit the RCM tax to the normal Output tax ledgers

*Blocks:* T-1401 D8/D11, T-1402 D6. *PO answer:*

**Q-PUR-05 · Bills from unregistered suppliers** (no GSTIN).
- [x] A. No GST on ordinary lines (computed at 0 %); only lines marked reverse charge are taxed **(default)**
- [ ] B. Compute tax from the item rate whatever the supplier's registration

*Blocks:* T-1401 D5. *PO answer:*

**Q-PUR-06 · Duplicate supplier bill numbers.**
- [x] A. The same supplier bill number (ignoring case and spaces) for the same supplier in the same financial year (of the supplier's bill date) cannot be posted twice. A draft or submitted duplicate shows a warning **(default)**
- [ ] B. Warning only, never blocked

*Blocks:* T-1401 D2, T-1402 D4. *PO answer:*

**Q-PUR-07 · Purchase ledger.**
- [x] A. One ledger per bill, defaulting to "Purchase". Any expense ledger, or a ledger under Fixed Assets (capital goods), can be chosen **(default)**
- [ ] B. A ledger per line

*Blocks:* T-1401 D11. *PO answer:*

**Q-PUR-08 · Bill lines without an item.**
- [x] A. Every line needs an item (goods or service) from Masters, as for sales (Q-SAL-21 A). Non-item expenses go through Expenses (M7) **(default)**
- [ ] B. Allow free-text lines with HSN and GST typed by hand

*Blocks:* T-1401 D12. *PO answer:*

**Q-PUR-09 · Changing a posted bill.**
- [x] A. Never edited. Cancel it (the internal number stays as cancelled) and enter it again, or raise a debit note **(default)**
- [ ] B. Approvers can edit it until the period is locked, with the voucher re-posted and the edit log kept

*Blocks:* T-1402 D8. *PO answer:*

**Q-PUR-10 · Which account a debit note credits.**
- [x] A. The bill's own purchase ledger (net purchases). The purchase-returns register is built from the debit notes **(default)**
- [ ] B. A separate "Purchase Returns" ledger under Purchase Accounts

*Blocks:* T-1405 D6. *PO answer:*

**Q-PUR-11 · Kinds of debit note.**
- [x] A. Two kinds, both against one posted bill: a goods return (stock goes out) and a value adjustment (a discount or price correction from the supplier, no stock). Neither can exceed what is left on the bill. A credit note received from a supplier is recorded as a value adjustment **(default)**
- [ ] B. Goods returns only

*Blocks:* T-1405 D2. *PO answer:*

**Q-PUR-12 · Checking the total against the supplier's bill.**
- [x] A. An optional "Supplier bill total" field; a difference shows a warning (and bulk approve skips the bill). The bill's own round-off follows the company setting and can be switched off per bill **(default)**
- [ ] B. No check

*Blocks:* T-1402 D4. *PO answer:*

**Q-PUR-13 · Stock value of goods returned to a supplier.**
- [x] A. Valued by the inventory engine at the item's current cost on the debit-note date, like any other outflow **(default)**
- [ ] B. At the unit cost of the original bill line

*Blocks:* T-1401 D13, T-1405 D6. *PO answer:*

**Q-PUR-14 · Stock cost of purchased goods.**
- [x] A. Taxable value plus any GST that is not taken as credit (ineligible, reversal, or no company GSTIN), per unit. Credited GST is excluded **(default)**
- [ ] B. Taxable value only, always

*Blocks:* T-1401 D9. *PO answer:*

**Q-PUR-15 · Goods receipt notes (GRN).**
- [x] A. Not in v1. The posted bill brings the goods into stock **(default)**
- [ ] B. Add a GRN that moves stock, with the bill raised against it (like delivery challans on the sales side)

*Blocks:* T-1402 D7, T-1404. *PO answer:*

**Q-PUR-16 · Who can issue purchase orders.**
- [x] A. Anyone with `purchase.create` issues them directly while review is off for the type (Q-REV-02 A). The number is given at issue **(default)**
- [ ] B. They need `purchase.approve`

*Blocks:* T-1404 D2. *PO answer:*

**Q-PUR-17 · One bill for several purchase orders.**
- [x] A. Allowed when the orders belong to the same supplier and have the same place of supply **(default)**
- [ ] B. One order per bill

*Blocks:* T-1404 D6. *PO answer:*

**Q-PUR-18 · When does a debit note get its number?**
- [x] A. On submit (or on direct post), because it goes to the supplier with the returned goods. Own series "DN" **(default)**
- [ ] B. On approval, like bills

*Blocks:* T-1405 D5. *PO answer:*

**Q-PUR-19 · Default place of supply on purchases.**
- [x] A. The company's own state (where it receives the supply), changeable on each document. Intra- or inter-state follows from the supplier's state **(default)**
- [ ] B. Always chosen on the bill

*Blocks:* T-1401 D4. *PO answer:*

**Q-PUR-20 · Foreign suppliers and imports.**
- [x] A. A supplier in 96/97 is treated as unregistered: only reverse-charge lines are taxed (IGST, for example import of services). Imports of goods with IGST paid on a Bill of Entry are not modelled in v1; the accountant uses a journal **(default)**
- [ ] B. Add a Bill of Entry document now

*Blocks:* T-1401 D5. *PO answer:*

**Q-PUR-21 · A company without a GSTIN recording purchases.**
- [x] A. Allowed. No input credit is taken (all GST goes to cost) and reverse-charge lines are refused **(default)**
- [ ] B. Treat it like a registered company

*Blocks:* T-1401 D6. *PO answer:*

**Q-PUR-22 · Self-invoice for reverse-charge purchases from unregistered suppliers** (Rule 46 proviso).
- [x] A. Not generated in v1; the bill's internal number is the reference, and M12 lists such purchases **(default)**
- [ ] B. Generate a numbered self-invoice when the bill posts

*Blocks:* T-1401 D8. *PO answer:*

**Q-PUR-23 · Who sees purchase rates and amounts on purchase documents.**
- [x] A. Every `purchase.view` holder sees the whole document (its rates are its content). In the current roles every such holder also holds `accounting.view`. Sale rates, margins and stock values never appear on purchase screens **(default)**
- [ ] B. Hide rates from holders without `accounting.view`

*Blocks:* T-1402 D10. *PO answer:*

**Q-PUR-24 · Bill attachments.**
- [x] A. Up to 5 files per document, 10 MB each, PDF, JPEG, PNG or WebP (checked by content). Anyone who may edit can add files at any time; a file can be removed only while the document is a draft, by its uploader or an approver; after posting, attachments are permanent **(default)**
- [ ] B. Other limits or rules (please state)

*Blocks:* T-1406 D2/D4. *PO answer:*

**Q-PUR-25 · Printing purchase documents.**
- [x] A. Purchase orders and debit notes print as branded PDFs; bills do not (the supplier's bill is the document, attached to the entry) **(default)**
- [ ] B. Also print an internal purchase voucher for bills

*Blocks:* T-1407. *PO answer:*

**Q-PUR-26 · Time limit for debit notes and ITC claims.**
- [x] A. No check at entry in v1; M12's GST working flags late documents from data (as Q-SAL-10 A) **(default)**
- [ ] B. Warn at entry (window stored as data)

*Blocks:* T-1405 D1. *PO answer:*

**Q-PUR-27 · T-1402: duplicate supplier bill against a posted bill, and the ledger a bill may use (defaults taken by `backend-dev`).**
- [x] A. A posted duplicate of the supplier bill number (same supplier, same financial year of the supplier bill date) is a **warning on a draft** and **blocks at post** (409 `PURCHASE_SUPPLIER_BILL_DUPLICATE`); a duplicate against another draft is only a warning **(default; reconciles T-1402 D4 "blocking" with acceptance criterion 7 "draft shows warning")**
- [ ] B. Block already on save
- Also taken: the purchase ledger may be an active **expense** ledger or an active **asset** ledger that is not cash/bank, a party control or a Duties & Taxes ledger (masters exposes no "fixed asset" flag, so any other asset ledger is accepted). Option: add a fixed-asset flag to the masters ledger read and tighten.
- Also taken: the reverse-charge GSTIN check (`PURCHASE_RCM_REQUIRES_GSTIN`) reads the company GSTIN **snapshotted at save**, because ITC was computed with it; adding a GSTIN to the company later needs the draft to be saved again.

*Blocks:* T-1402 D4. *PO answer:*

**Q-PUR-28 · T-1405: debit-note details taken by `backend-dev` where the ticket was silent.**
- [x] A. A missing **reason** blocks submit and post with a new typed error `PURCHASE_DEBIT_NOTE_REASON_REQUIRED` (422), as `SALES_CREDIT_NOTE_REASON_REQUIRED`; a draft does not block on it **(default)**
- [ ] B. Reason optional
- Also taken: the blocking over-debit check at submit and post counts **posted** debit notes only (the bill is locked first), so the first of two competing drafts wins; the warning on a draft counts every live note. Amounts of a draft are computed against every live note at save (T-1305 D3).
- Also taken: a prefilled return takes the godown from the bill line, else the bill's own godown, when it is still usable; otherwise the line carries none and posting falls back to the note's header godown (the bill's, else the default).
- Also taken: the voucher `reference` is the bill's supplier bill number and `referenceDate` its supplier bill date; the debit note itself has no supplier bill number, due date or supplier-bill total.
- Also taken: a debit note keeps working after its supplier is deactivated only until validation (the shared validation requires an active supplier); a return against a deactivated supplier is refused with `PURCHASE_SUPPLIER_INVALID`. Option: skip the supplier-active check for debit notes.

*Blocks:* none. *PO answer:*

## 12j. Expenses (T-15xx)

Proposed by `architect` in the M7 tickets (T-1501–T-1513). Each one is being built on its default (A) until the PO answers. None blocks a ticket. Q-ACC-09 A (employee reimbursement claims not in v1) stands. GST treatment of expense lines reuses the purchase defaults unchanged: ITC per line (Q-GST-05 A, Q-PUR-02 A), reverse charge per line (Q-GST-07 A, Q-PUR-04 A), unregistered vendors charge no GST (Q-PUR-05 A), a company without a GSTIN claims no ITC (Q-PUR-21 A).

**Q-EXP-01 · Voucher type for an expense.**
- [x] A. Paid expenses post a Payment voucher (Cr cash or bank). Expenses on credit post a Journal (Cr the supplier) **(default)**
- [ ] B. Every expense posts a Purchase voucher

*Blocks:* T-1503 D6. *PO answer:*

**Q-EXP-02 · Which ledgers an expense category may post to.**
- [x] A. Only ledgers under an expense group (Direct Expenses, Indirect Expenses, Purchase Accounts and their sub-groups). A category linked to anything else cannot be used until it is fixed in Masters **(default)**
- [ ] B. Also Fixed Assets and Current Assets ledgers (small assets, prepaid expenses, deposits)

*Blocks:* T-1501 D8, T-1503 D2. *PO answer:*

**Q-EXP-03 · Are expense amounts entered including GST?**
- [x] A. Yes by default: the user types what the receipt says was paid; a switch turns it off per expense **(default)**
- [ ] B. Follow the company setting used for invoices and bills (Q-SET-01, off by default)

*Blocks:* T-1501 D5, T-1503 D3. *PO answer:*

**Q-EXP-04 · Round-off on expenses.**
- [x] A. Off by default: the receipt total is already exact; a switch turns it on per expense **(default)**
- [ ] B. Follow the company round-off setting

*Blocks:* T-1501 D5. *PO answer:*

**Q-EXP-05 · Expense lines without a GST rate.**
- [x] A. Allowed and shown as "No GST" (salaries, bank interest, government fees, purchases outside GST): computed at 0 % and kept apart from "GST 0 %" (nil-rated or exempt), which M12 reports **(default)**
- [ ] B. A GST rate is required on every line, as for items (Q-GST-04)

*Blocks:* T-1501 D4. *PO answer:*

**Q-EXP-06 · When does an expense get its number?**
- [x] A. When it posts (direct post or approval), like purchase bills (Q-PUR-01 A). Series "EXP", restarting each financial year **(default)**
- [ ] B. On submit

*Blocks:* T-1501 D9, T-1503 D5, T-1504 D1. *PO answer:*

**Q-EXP-07 · Duplicate vendor bill numbers on expenses.**
- [x] A. The same vendor bill number (ignoring case and spaces) from the same vendor (party, or the vendor's GSTIN) in the same financial year cannot be posted twice; drafts show a warning. Expenses without a bill number or without an identified vendor are not checked. Purchase bills are not cross-checked in v1 **(default)**
- [ ] B. Warning only
- [ ] C. Also check against purchase bills

*Blocks:* T-1501 D10, T-1503 D4. *PO answer:*

**Q-EXP-08 · Vendors who are not in Masters.**
- [x] A. For paid expenses the vendor can be just a typed name (or nothing, for petty cash) with an optional GSTIN. Expenses on credit always need a supplier from Masters **(default)**
- [ ] B. A Masters party is always required

*Blocks:* T-1501 D3. *PO answer:*

**Q-EXP-09 · A paid expense that names a supplier from Masters.**
- [x] A. The supplier is recorded on the expense for reports; the voucher credits cash or bank directly and does not pass through the supplier's account **(default)**
- [ ] B. Post two entries: Dr expense / Cr supplier, then Dr supplier / Cr cash or bank

*Blocks:* T-1501 D2, T-1503 D6. *PO answer:*

**Q-EXP-10 · The same receipt file uploaded twice.**
- [x] A. Refused anywhere in the company (matched by file fingerprint); the message links the earlier receipt and its expense **(default)**
- [ ] B. Allowed with a warning

*Blocks:* T-1505 D1. *PO answer:*

**Q-EXP-11 · Receipts uploaded but never used for an expense.**
- [x] A. Kept in the Receipts inbox until someone uses or removes them **(default)**
- [ ] B. Removed automatically after 90 days

*Blocks:* T-1505 D7. *PO answer:*

**Q-EXP-12 · Who sees the Receipts inbox.**
- [x] A. Everyone in the company who can view expenses **(default)**
- [ ] B. Only the uploader, plus approvers

*Blocks:* T-1505 D7, T-1512 D6. *PO answer:*

**Q-EXP-13 · Recurring expenses for a new company.**
- [x] A. Off; switched on in Settings › Features (as recurring invoices, Q-SET-03 A) **(default)**
- [ ] B. On

*Blocks:* T-1501 D12, T-1506 D8. *PO answer:*

**Q-EXP-14 · Scanning supplier bills into purchase bills** (PRD §4.4 also mentions bill capture).
- [x] A. Later: a purchase follow-up reuses the receipt pipeline built in M7. In M7 a scanned bill can only become an expense **(default)**
- [ ] B. Now, in M7

*Blocks:* T-1505 scope. *PO answer:*

**Q-EXP-15 · iPhone HEIC photos.**
- [x] A. Not accepted in v1; the upload asks for JPEG (phone browsers usually send JPEG from the camera) **(default)**
- [ ] B. Convert HEIC on the server

*Blocks:* T-1502 D2, T-1505 D1. *PO answer:*

**Q-EXP-16 · Reading numeric dates on receipts** (e.g. 03/04/2026).
- [x] A. Day first (3 April 2026), the Indian convention; when both readings are possible the field is flagged for checking **(default)**
- [ ] B. Always flag numeric dates for checking

*Blocks:* T-1502 D5. *PO answer:*

**Q-EXP-17 · Input tax credit claimed on an expense with no vendor bill number.** (ITC needs a tax invoice.)
- [x] A. Warning to the reviewer; not blocked **(default)**
- [ ] B. Blocked: an eligible line needs the vendor's bill number

*Blocks:* T-1503 D4. *PO answer:*

**Q-EXP-18 · Expense without a receipt attached.**
- [x] A. Warning to the reviewer, so bulk approve skips it (Q-REV-09 A) **(default)**
- [ ] B. No check
- [ ] C. Blocked above an amount set by the company

*Blocks:* T-1503 D4, T-1504 D3. *PO answer:*

**Q-EXP-19 · What happens after a receipt is read.**
- [x] A. The form is filled in and the user checks and saves; nothing is created automatically **(default)**
- [ ] B. A draft expense is created automatically for every receipt read

*Blocks:* T-1505 D6, T-1512 D4. *PO answer:*

**Q-EXP-20 · Who may set ITC eligibility and reverse charge on expense lines.**
- [x] A. Anyone who may edit the expense, as on purchase bills (Q-PUR-03 A); the reviewer checks it **(default)**
- [ ] B. Only approvers

*Blocks:* T-1503 D3. *PO answer:*

## 12k. Banking (T-16xx)

Proposed by `architect` in the M8 tickets (T-1601–T-1607 backend, T-1611–T-1614 web). Each one is being built on its default (A) until the PO answers. None blocks a ticket. Q-ACC-06 A (advances received recorded without GST and flagged) and Q-ROLE-10 A (Sales User receipts through `sales.create`) are built as answered by default.

**Q-BNK-01 · Which permission reconciles a bank account (BRS matching, bank dates, undo)?** T-0602 left the key to M8; PRD §2.4 gives "Banking & reconciliation" Y to CA Staff and S to Data-Entry Operator and Article/Intern.
- [x] A. `banking.edit` and `statement.approve` together: Business Owner, Accountant/Manager, CA Owner, CA Manager and CA Staff reconcile; Operator and Article enter receipts and payments but do not reconcile; Auditor reads **(default)**
- [ ] B. `banking.approve`: CA Staff can no longer reconcile
- [ ] C. Add a new action word (amends HANDOFF §5.2)

*Blocks:* T-1601 D10, T-1607 D10, T-1614 D7. *PO answer:*

**Q-BNK-02 · Numbering of receipts, payments and contra entered in Banking.**
- [x] A. Share the existing voucher series RV / PV / CV with manual vouchers; numbered when posted **(default)**
- [ ] B. Separate series for Banking documents

*Blocks:* T-1601 D2, T-1603 D4. *PO answer:*

**Q-BNK-03 · Bill-wise allocation of receipts and payments posted from the bank statement engine or entered as manual vouchers.**
- [x] A. Not in v1: they stay "on account" in the party's ledger; the open-items screen shows the amount received outside Banking; a settle-on-account screen comes with M49 **(default)**
- [ ] B. Allocate them against invoices and bills in M8

*Blocks:* T-1602 D8. *PO answer:*

**Q-BNK-04 · Advances paid to suppliers.** Q-ACC-06 A covers advances received.
- [x] A. Shown as "on account" with no GST or reverse-charge computation, and no advance flag **(default)**
- [ ] B. Flag them for the accountant like advances received

*Blocks:* T-1601 D6, T-1603 D3. *PO answer:*

**Q-BNK-05 · Post-dated cheques.**
- [x] A. Recorded as drafts (or submitted); they cannot post before the cheque date; the cheque register lists those that have come due; nothing posts automatically **(default)**
- [ ] B. Post at once with the cheque date as the voucher date

*Blocks:* T-1603 D3, T-1606 D7. *PO answer:*

**Q-BNK-06 · Recording a bounced cheque.**
- [x] A. A reversing entry dated the bounce date (a payment for a received cheque, a receipt for an issued one), with the bank's charges if any; the original entry stays; its allocations are released so the invoices reopen **(default)**
- [ ] B. Void the original receipt or payment

*Blocks:* T-1606 D4, D5. *PO answer:*

**Q-BNK-07 · Recovering bounce charges from the customer.**
- [x] A. Not automated: the accountant raises a debit note or journal if the customer is to bear them **(default)**
- [ ] B. Charge them to the customer's ledger automatically

*Blocks:* T-1606 D5. *PO answer:*

**Q-BNK-08 · Settlement discount or short payment (kasar) on a receipt.**
- [x] A. Not in v1: the unpaid balance stays open and is settled by a credit note or journal **(default)**
- [ ] B. A discount line on the receipt that settles the invoice in full

*Blocks:* T-1603 scope. *PO answer:*

**Q-BNK-09 · Which ledgers a receipt or payment may use when it is not against a party.**
- [x] A. Any active ledger except cash/bank (use contra), party ledgers (use the party) and Duties & Taxes (GST and TDS payments through accounting vouchers or M12/M13) **(default)**
- [ ] B. Also Duties & Taxes ledgers

*Blocks:* T-1603 D2. *PO answer:*

**Q-BNK-10 · Undoing a recorded bounce.**
- [x] A. Not supported in v1: a mistaken bounce is corrected with a new receipt or payment **(default)**
- [ ] B. Allow undo, voiding the bounce entry

*Blocks:* T-1606 D6. *PO answer:*

**Q-BNK-11 · Changing the allocation of a posted receipt or payment (for example adjusting an advance against a later invoice).**
- [x] A. Allowed for `banking.edit` holders while the company's posted-change rule allows it (Q-REV-19 A); the books do not change; every change is audited **(default)**
- [ ] B. Approvers only

*Blocks:* T-1603 D7. *PO answer:*

**Q-BNK-12 · Refunds after a credit note or debit note.**
- [x] A. A payment to the customer (or receipt from the supplier) allocated against the same invoice or bill whose balance went negative **(default)**
- [ ] B. A separate refund document

*Blocks:* T-1602 D3. *PO answer:*

**Q-BNK-13 · Sales User receipts (Q-ROLE-10 A built).**
- [x] A. Only against the customer's invoices and fully allocated (no advances); always submitted for review; the Sales User sees only their own receipts **(default)**
- [ ] B. Also allow advances from the Sales User

*Blocks:* T-1603 D11, T-1605 D6. *PO answer:*

**Q-BNK-14 · Do allocations on unposted drafts reduce an invoice's balance?**
- [x] A. No: balances count posted receipts and payments only; drafts show as "pending" and are checked again when posted **(default)**
- [ ] B. Yes: a draft reserves the amount

*Blocks:* T-1602 D2. *PO answer:*

**Q-BNK-15 · Warnings for large cash receipts or payments under income-tax limits.** These are tax rules and are not in the PRD.
- [x] A. None in v1 **(default)**
- [ ] B. Warn above limits the PO supplies (kept configurable, never hard-coded)

*Blocks:* T-1603 scope. *PO answer:*

**Q-BNK-16 · Clearing a book entry with a bank date when no statement has been imported.**
- [x] A. Allowed (Tally-style bank date); it counts as reconciled and can be undone **(default)**
- [ ] B. Only matches against imported statement lines

*Blocks:* T-1607 D6, T-1614 D4. *PO answer:*

**Q-BNK-17 · Are contra entries reviewed?**
- [x] A. Yes: contra is a reviewable type like receipts and payments, following the company's review policy **(default)**
- [ ] B. Never reviewed

*Blocks:* T-1601 D11, T-1605. *PO answer:*

**Q-BNK-18 · Auto-match rules.**
- [x] A. First by cheque/UTR/reference with the same amount (bank date from 3 days before to 45 days after the book date), then by the same amount within 7 days; only when exactly one candidate exists on each side; the user confirms every batch **(default)**
- [ ] B. Configurable tolerances per company

*Blocks:* T-1607 D4. *PO answer:*

## 12l. Reports and payment tracking (T-17xx)

Proposed by `architect` in the M9 + M49 tickets (T-1701–T-1712 backend, T-1721–T-1728 web). Q-INV-07 A (periodic stock, answered by the PO 2026-10-23), Q-ACC-04 A (indirect cash flow) and Q-ACC-10 A (four ageing buckets) are the inputs. **Four questions are BIG and block work** (Q-RPT-01 to Q-RPT-04: full options in `docs/big-decisions.md` #46–#49, blocked parts in `docs/blocked.md`); they have no default being built. The rest are built on their default (A) until the PO answers; each is also a line in `DECISIONS.md`.

**Q-RPT-01 · BIG · Which reports may the Sales User, Store User, Data-Entry Operator and Article/Intern open?** (T-0602 deferred `reports.view`/`export` for them to M9; PRD §4.11 "a Sales User sees sales reports only".)
- [ ] A. Sales User: sales registers, returns, item-wise sales, customer summary, quotation register and receivables (no cost or margin), and may send reminders; Store User: stock reports through the inventory keys they already hold (as built); Operator and Article: books reports without profit figures (day book, cash/bank book, journal register, party statement, registers), no trial balance / P&L / balance sheet / cash flow **(recommended)**
- [ ] B. None of these roles opens the Reports centre in v1 (Store User keeps stock reports in Inventory)
- [ ] C. Leave it to per-company custom roles (M48)

*Blocks:* the role grants only (T-1701 D3 access table is the one place). *PO answer:*

**Q-RPT-02 · BIG · Payment reminder emails to customers: default wording and automatic reminders.**
- [ ] A. Manual sending only; a seeded default subject and message per language (editable per company in Settings), naming the company and the amount due, with the open-bills table **(recommended)**
- [ ] B. A + automatic reminders on a per-company schedule (e.g. 3 days before and 7 days after the due date)
- [ ] C. Manual only, the user writes every message (what is built now, as the interim)

*Blocks:* default text, template editor, schedules (T-1712, T-1727). *PO answer:*

**Q-RPT-03 · BIG · Cash flow statement classification (indirect method).**
- [ ] A. Classify by system group: cash = Cash-in-Hand + Bank Accounts (Bank OD/CC as negative cash); operating = net profit + non-cash expenses (a new "non-cash expense" flag on ledgers, e.g. depreciation) + changes in stock, debtors, creditors, duties & taxes, provisions, loans & advances (asset), deposits, suspense; investing = fixed assets, investments; financing = capital, reserves (excluding profit), secured and unsecured loans **(recommended)**
- [ ] B. As A but Bank OD/CC under financing
- [ ] C. Supply your own mapping

*Blocks:* nothing any more: T-1705 and T-1728 are built on A (2026-10-29, PO instruction "nothing is blocked"); the mapping is one file, `Backend/api/src/modules/accounting/accounting.cash-flow.classification.ts`, so B or C is a one-file change (big decision #48, built-on-recommendation). *PO answer:*

**Q-RPT-04 · BIG · Balance confirmation letter (PRD §5 Party).**
- [ ] A. A PDF letter on the company's brand: "As per our books your account shows a balance of ₹X Dr/Cr as on <date>; please confirm or send your statement", with the ledger extract; per language; no "deemed accepted" clause **(recommended)**
- [ ] B. Not in v1

*Blocks:* the letter part of T-1711 and T-1726. *PO answer:*

**Q-RPT-05 · Profit & Loss and Balance Sheet layout.**
- [x] A. Tally-style from the chart's system groups: trading account (opening stock, purchases, direct expenses / sales, direct income, closing stock) → gross profit → indirect income and expenses → net profit; horizontal balance sheet with "Profit & Loss A/c"; Schedule III later **(default)**
- [ ] B. Schedule III (Companies Act) format from v1

*Blocks:* T-1704 D3/D5. *PO answer:*

**Q-RPT-06 · Opening stock and ledgers under Stock-in-Hand (periodic stock, Q-INV-07 A).**
- [x] A. Opening stock = item openings at the books start (first year), then each year's closing valuation; computed lines, never posted; any ledger the user posts under Stock-in-Hand is shown as posted with a warning about possible double counting **(default)**
- [ ] B. Also allow a manual "closing stock" ledger that replaces the computed figure when the inventory feature is off

*Blocks:* T-1704 D2/D6/D7. *PO answer:*

**Q-RPT-07 · Ageing basis.**
- [x] A. By due date by default (bill date when no due date), with a "not yet due" column; the user can switch to bill-date ageing on the screen **(default)**
- [ ] B. Bill date only

*Blocks:* T-1710 D3. *PO answer:*

**Q-RPT-08 · Outstanding as at a past date.**
- [x] A. Supported: documents, credit/debit notes and receipts/payments dated up to that date; a bounced cheque counts until its bounce date; changed allocations count at their current bill **(default)**
- [ ] B. Today only

*Blocks:* T-1710 D1. *PO answer:*

**Q-RPT-09 · Amounts not matched to bills (advances, opening balances, statement-engine receipts).**
- [x] A. One "On account" column per party, not aged, included in the party's net outstanding so totals equal the ledger; no bill-wise opening balances in v1 **(default)**
- [ ] B. Age them by voucher date

*Blocks:* T-1710 D5. *PO answer:*

**Q-RPT-10 · Export size.**
- [x] A. Exports run immediately, up to 20,000 rows; above that the user narrows the dates **(default)**
- [ ] B. Background exports with a download link for large files

*Blocks:* T-1702 D3. *PO answer:*

**Q-RPT-11 · Who sends payment reminders and keeps follow-ups.**
- [x] A. Reminders: holders of `sales.share` who can also open receivables (Owner, Accountant, CA Owner, CA Manager, CA Staff); no reminders to suppliers. Follow-ups: holders of `sales.edit` (receivables) or `purchase.edit` (payables) with report access; the Auditor reads only **(default)**
- [ ] B. Approvers only

*Blocks:* T-1712 D7/D8. *PO answer:*

**Q-RPT-12 · Reminder addresses and limits.**
- [x] A. To the party's email (editable, up to 5 addresses); From shows the company name, Reply-To the company email; one reminder per customer per day unless the user confirms; at most 20 per company per hour **(default)**
- [ ] B. Party email only, not editable

*Blocks:* T-1712 D3/D6. *PO answer:*

**Q-RPT-13 · Registers and voided documents.**
- [x] A. Registers list posted documents; voided ones are hidden by default, can be shown flagged, and never count in totals **(default)**
- [ ] B. Always show voided documents

*Blocks:* T-1706 D1, T-1707. *PO answer:*

**Q-RPT-14 · Where Payment tracking lives in the app.**
- [x] A. A separate "Outstanding" section (receivables, payables, due dates, follow-ups) with a badge for due follow-ups, also linked from the Reports centre **(default)**
- [ ] B. Inside the Reports centre only

*Blocks:* T-1725 D1, T-1727 D4. *PO answer:*

## 12m. Professional UI/UX redesign, both portals (T-40xx)

Proposed by `architect` in the step-40 tickets (T-4001–T-4016). PO instruction 2026-10-24 evening: nothing is blocked. **One question is BIG** (Q-UX-01, branding) and is **built on the recommendation** (status `built-on-recommendation`; add to `docs/big-decisions.md`). It stays cheap to change: all colours live in the three brand JSON files. The rest are built on their default (A) until the PO answers; implementers also log them in `DECISIONS.md` under their ticket.

**Q-UX-01 · BIG · built-on-recommendation · The product's default look (our own brand, light and dark).**
- [x] A. "Calm ledger": a deep ink-navy sidebar, light neutral canvas with white cards, one royal-blue primary (#2451D6), and a coloured dark mode (deep navy-grey, light-blue primary) replacing today's black-and-white dark mode; partners keep their own colours through their brand file **(recommended)**
- [ ] B. Keep today's palette (white sidebar, blue primary, monochrome dark mode); only components and layouts are redesigned
- [ ] C. Supply your own brand colours (we put them in the brand file)

*Why it is big:* public branding; every screen and the PDFs change colour. *Affects:* T-4001 D2–D4 (three brand JSON files only). *PO answer:*

**Q-UX-02 · Where masters live in the navigation.**
- [x] A. Inside the job they serve: Customers under Sales, Suppliers under Purchases, Items under Inventory, Bank accounts and Bank statements under Banking, Chart of accounts / Ledgers / Tax rates / HSN under Accounting, Expense categories under Expenses; plus a Masters hub page at `/masters` **(default)**
- [ ] B. Keep one "Masters" menu with all masters

*Affects:* T-4004 D2, T-4014 D1–D2. *PO answer:*

**Q-UX-03 · Home page before the full dashboard (M10).**
- [x] A. Real data only: greeting, a Create menu, "needs attention" counts (approvals, returned items, low stock), cash and bank balances with a chart, and a guide to every area; the sample KPI tiles with made-up numbers are removed **(default)**
- [ ] B. Keep the current placeholder dashboard until M10

*Affects:* T-4006 D1–D3. *PO answer:*

**Q-UX-04 · Dark mode in the admin portal.** (Supersedes the Q-UI-04 A default "not yet".)
- [x] A. Yes, now, with the same Light / Dark / System choice as the user portal **(default)**
- [ ] B. Not yet

*Affects:* T-4005 D3. *PO answer:*

**Q-UX-05 · Charting library.**
- [x] A. Recharts (open source, MIT), wrapped once in `packages/ui` so it can be swapped **(default)**
- [ ] B. visx / D3 (more control, more work)
- [ ] C. No charts until the dashboard module

*Affects:* T-4003 D1–D4. *PO answer:*

**Q-UX-06 · Typeface.**
- [x] A. Inter, bundled with the app (no internet font service); a partner can change the font in its brand file **(default)**
- [ ] B. System fonts only

*Affects:* T-4001 D8. *PO answer:*

**Q-UX-07 · Remembered layout choices (table columns, sidebar groups, collapsed sidebar).**
- [x] A. Remembered per browser **(default)**
- [ ] B. Remembered per user account across devices (needs a small preferences API)

*Affects:* T-4002 D4c, T-4004 D4. *PO answer:*

**Q-UX-08 · How amounts appear in tables.**
- [x] A. Indian grouping (12,34,567.00), Latin digits; balances with Dr/Cr; other negative amounts with a minus sign in red; an empty cell shows "—" and a real zero shows "0.00" **(default)**
- [ ] B. Negative amounts in brackets, e.g. (1,250.00)

*Affects:* `docs/design-system.md` §6, all area tickets. *PO answer:*

**Q-UX-09 · Totals row on list pages.**
- [x] A. A "Page total" row summing the amount columns of the rows on screen, clearly labelled as such **(default)**
- [ ] B. Only a grand total for the whole filter (needs the list APIs to return totals)

*Affects:* T-4002 D4d, T-4007–T-4012. *PO answer:*

**Q-UX-10 · Web addresses of existing screens.**
- [x] A. Unchanged; only the menu is regrouped and breadcrumbs added **(default)**
- [ ] B. Re-path screens to match the new menu (e.g. `/sales/customers`)

*Affects:* T-4004 D6, T-4014. *PO answer:*

## 12n. Feature search and in-app guides, both portals (T-41xx)

Proposed by `architect` in the step-41 tickets (T-4101–T-4108). PO instruction 2026-10-24 evening: nothing is blocked. **Two questions are BIG** (Q-SRCH-01 what search reveals, Q-SRCH-02 search telemetry) and are **built on the recommendation** (status `built-on-recommendation`; T-4101 adds them to `docs/big-decisions.md`). Both are isolated: Q-SRCH-01 is one helper per portal (`resolveFeatureAccess`), Q-SRCH-02 is the absence of any server code. The rest are built on their default (A) until the PO answers; implementers log them in `DECISIONS.md` under their ticket.

**Q-SRCH-01 · BIG · built-on-recommendation · What search shows for features a user cannot use right now.**
- [x] A. Hide what the user's role cannot open and what does not belong to the current mode (company vs practice); show a feature switched off for the company as "Turned off" only to people who can switch it on (hidden for everyone else); show plan-locked features as "Not in your plan" (once plans exist, M26); show not-yet-built features as "Coming soon" with what to use today **(recommended)**
- [ ] B. Hide everything the user cannot open right now (no "Turned off", "Not in your plan" or "Coming soon")
- [ ] C. Show every feature to everyone, with a lock on the ones they cannot open

*Why it is big:* decides what each role learns about the product (security: never reveal what a role cannot do) and how upgrades are advertised. *Affects:* T-4104 D3, T-4106, T-4107 D2. *PO answer:*

**Q-SRCH-02 · BIG · built-on-recommendation · Recording what people search for.**
- [x] A. Nothing is sent to the server; "Recent" lives in the browser and stores only the features picked, never the typed words **(recommended)**
- [ ] B. Also record searches that found nothing, anonymously (text, portal, day, count; no user or company), kept 90 days, shown to the platform team to improve synonyms
- [ ] C. Record every search with user and company

*Why it is big:* typed text can contain customer names and amounts (personal data, retention, cross-tenant exposure to platform staff). *Affects:* T-4101 D15, T-4104 D7, T-4108 (a "Searches with no results" tab would be a follow-up if B). *PO answer:*

**Q-SRCH-03 · Hindi copy and Hinglish phrasings in the feature registry.**
- [x] A. Each feature carries a draft Hindi title, description and guide (reviewed by you before the Hindi release, Q-LANG-03 A) and Hindi synonyms in both Devanagari and Latin script ("बिक्री बिल", "bikri bill"); search matches phrasings from every language whatever the screen language, so "khata" works on the English screen **(default)**
- [ ] B. English only until reviewed Hindi copy is supplied

*Affects:* T-4101 D7–D8, T-4102 D3/D5, T-4103. *PO answer:*

**Q-SRCH-04 · When the words typed exactly match a feature's name or synonym.**
- [x] A. Show only that feature as "Best match", with a "Show all N results" link for the rest (your example: "product listing" and "stock listing" both show only Items) **(default)**
- [ ] B. Show the exact match first and all other matches below it

*Affects:* T-4101 D8, T-4104 D5, T-4106 D2. *PO answer:*

**Q-SRCH-05 · Features that are planned but not built yet (e.g. "sales report", "GSTR-1", "P&L").**
- [x] A. Show them as "Coming soon" with one line on what they will do and a button to what helps today (e.g. "Use Invoices for now"); they become normal results when the module ships **(default)**
- [ ] B. Do not show planned features at all

*Affects:* T-4103 D3, T-4104 D6, T-4106. *PO answer:*

**Q-SRCH-06 · Admin portal: user-portal guides for support staff.**
- [x] A. The admin "All features" page has a read-only tab with every user-portal feature, who can open it and its full guide (en/hi), plus a coverage tab for curating synonyms **(default)**
- [ ] B. Admin portal shows only its own features

*Affects:* T-4108. *PO answer:*

**Q-SRCH-07 · Should guides open by themselves?**
- [x] A. No. A "How to use" button in every page header (and a help icon in the top bar) with a small dot until the first guide is opened **(default)**
- [ ] B. Open the guide automatically the first time someone visits each page
- [ ] C. A guided product tour on first login

*Affects:* T-4105 D6, T-4107 D4. *PO answer:*

**Q-SRCH-08 · Where the "All features" page is reachable.**
- [x] A. Sidebar footer link, user menu, the search palette footer and its no-results state, and the help panel footer; the page itself is at `/features` **(default)**
- [ ] B. Only from search and the user menu

*Affects:* T-4106 D5, T-4108 D4. *PO answer:*

## 12o. Decision follow-ups for built modules (T-42xx, step 42)

Proposed by `architect` in the step-42 tickets (T-4201–T-4209, T-4211–T-4219, T-4221–T-4222). PO instruction 2026-10-24 evening: nothing is blocked. This step builds the parts that were skipped while Q-EXP-12, Q-ACC-09, Q-PROC-05, Q-BNK-03 and Q-BNK-08 were open, on their recommended options, plus reviewer bug/UX follow-ups. **Five new questions are BIG** and built on the recommendation (status `built-on-recommendation`; the named ticket adds each to `docs/big-decisions.md`); each is isolated so a different answer is a small follow-up. The others are medium, built on their default (A).

**Q-FU-01 · BIG · built-on-recommendation · Matching money that reached a party's ledger outside Banking (statement rows, manual vouchers, journals) to specific invoices and bills.**
- [x] A. Build it now in Banking ("On account" page): sources are posted receipt, payment and journal vouchers from the statement engine or entered by hand with exactly one party line, plus Banking receipts/payments with an unallocated part; matching changes only open balances and paid status, never the books; `banking.edit` and the posted-change rule decide who may match; every change is audited **(recommended)**
- [ ] B. Wait for Payment tracking (M49) as Q-BNK-03 A first said; until then those invoices keep showing unpaid
- [ ] C. Build it, but only for statement-engine rows (no manual vouchers or journals)

*Why it is big:* decides what shows as paid and outstanding for every customer and supplier, and who may change it. *Isolated in:* the `voucher_settlements` table (T-4202); dropping it returns to today's behaviour. *Affects:* T-4202, T-4203, T-4213. *PO answer:*

**Q-FU-02 · BIG · built-on-recommendation · Settling a short payment (kasar) from the invoice or bill.**
- [x] A. A **Settle balance** action offers (1) a credit note (debit note for bills), recommended, pre-filled by splitting the amount across the invoice lines in proportion to their remaining value and working out GST per line, or (2) a write-off journal to a ledger the user picks (GST unchanged), which is then matched on the On account page. Both are ordinary drafts the user checks and posts **(recommended)**
- [ ] B. Credit/debit note only (no journal option)
- [ ] C. No helper: users raise the credit note or journal by hand, as today

*Why it is big:* tax treatment — a credit note reduces output GST; a journal does not. The user chooses; the app recommends the credit note. *Isolated in:* the `settleAmount` option of the existing create calls and one shared split helper (T-4204); the journal path is web-only (T-4214). *Affects:* T-4204, T-4214. *PO answer:*

**Q-FU-03 · BIG · built-on-recommendation · What the 30-day purge deletes (Q-PROC-05 A).**
- [x] A. Only the file bytes of discarded bank statements, removed expense receipts and removed purchase-bill attachments, 30 days after removal; database records, extracted statement rows and audit history stay, stamped `file_purged_at`; a daily job (03:30 IST and at start-up) with a run log the platform team can read in the admin portal **(recommended)**
- [ ] B. Also delete the extracted statement rows of discarded statements
- [ ] C. Bank statements only (receipts and attachments kept)

*Why it is big:* data retention and irreversible deletion. *Isolated in:* `Backend/api/src/config/retention.ts` (`FILE_PURGE_AFTER_DAYS`) and one worker (T-4205). *Affects:* T-4205, T-4221. *PO answer:*

**Q-FU-05 · BIG · built-on-recommendation · What users find when they search for employee reimbursement claims (Q-ACC-09 A: not in v1).**
- [x] A. A "Coming soon" search entry: claims arrive with Payroll; today add the employee as a supplier in Masters, record the expense as unpaid to them, then pay them from Banking › Payments **(recommended)**
- [ ] B. A "Coming soon" entry with no "today" guidance
- [ ] C. Nothing (search finds no result)

*Why it is big:* scope and user-facing guidance on how to record staff-paid costs. *Isolated in:* one registry entry `web.expenses.reimbursementClaims` (T-4211). *Affects:* T-4211. *PO answer:*

**Q-FU-09 · BIG · built-on-recommendation · A voucher whose money is matched to invoices or bills is voided, reversed, edited or unposted.**
- [x] A. Refused until the matches are removed (`BANKING_VOUCHER_SETTLED`, naming the documents); unposting a statement row behaves the same **(recommended)**
- [ ] B. Allowed; the matches are released automatically and the invoices reopen

*Why it is big:* changes what happens to paid status when posted entries are corrected. *Isolated in:* one change guard Banking registers with Accounting (T-4202 D4). *Affects:* T-4202, T-4203. *PO answer:*

**Q-FU-04 · Uploader filter and duplicate-upload details in the shared Receipts inbox (follows Q-EXP-12 A).**
- [x] A. Show who uploaded each receipt, filter by any uploader, and tell a user who re-uploads a file who uploaded it first and when, with a link to it **(default)**
- [ ] B. Show uploader, but no filter and no details on duplicates

*Affects:* T-4201 D2/D4, T-4211 D1/D3. *PO answer:*

**Q-FU-06 · Purchase order "billed" quantity and draft bills.**
- [x] A. Keep counting draft bills (prevents two drafts over-billing one order) and show it as "Billed 6 (2 in draft)" **(default)**
- [ ] B. Count posted bills only

*Affects:* T-4207 D4, T-4216 D5. *PO answer:*

**Q-FU-07 · Recurring schedule shared by Sales and Expenses (architect ruling on T-1513).**
- [x] A. Move the schedule model to a neutral `entities/recurring-schedule` slice used by both **(default)**
- [ ] B. Keep the Expenses page importing the Sales entity

*Affects:* T-4212. *PO answer:*

**Q-FU-08 · Who sees the platform Data retention page.**
- [x] A. Platform users holding `settings.view` at platform scope (Super Admin, Platform Admin); read-only; no "run now" button **(default)**
- [ ] B. Super Admin only, with a "run now" button

*Affects:* T-4205 D6, T-4221. *PO answer:*

**Q-FU-10 · Default ledgers for discounts.**
- [x] A. Not added to the default chart of new companies; the write-off picker suggests "Discount Allowed"/"Discount Received" when they exist and links to create one; demo companies get them in the seed **(default)**
- [ ] B. Add both to the default chart of every new company

*Affects:* T-4208 D2, T-4214 D2. *PO answer:*

## 12p. Client portal experience (T-18xx, step 18)

Proposed by `architect` in the M42 tickets (T-1801–T-1804 backend, T-1811–T-1814 web). PO instruction 2026-10-24 evening: nothing is blocked. Inputs: **Q-ROLE-04 A** (requests and queries reuse `tasks.create` / `tasks.edit`), **Q-REV-05 A** (the client sees accountant edits as a diff), **Q-REV-06 A** (the client sees the firm's name). **Two new questions are BIG** and built on the recommendation (status `built-on-recommendation`; the named ticket adds each to `docs/big-decisions.md`); each is isolated so a different answer is a small follow-up. The others are medium, built on their default (A). Web only: this module has no platform or partner side (partners never read books, PRD §2.4; consented support access is M46).

**Q-CP-01 · BIG · built-on-recommendation · May a client start a conversation with their accounting firm, or only answer the firm's queries and document requests?**
- [x] A. Both: the firm raises voucher queries and document requests; a client user with `tasks.create` (Business Owner, Accountant/Manager) may also ask the managing firm a question, optionally about a specific document; only when the company has an active engagement **(recommended)**
- [ ] B. The client only answers; questions about a document go through the review comments on that document
- [ ] C. Clients may also raise requests to people inside their own company (internal tasks)

*Why it is big:* scope and who may start conversations with the firm (user-affecting). *Isolated in:* the `question` branch of `assertCanRaise` in `client-requests.service.ts` (T-1801 D15) and the client wording of the raise dialog (T-1812 D1). *Affects:* T-1801, T-1812, T-1814. *PO answer:*

**Q-CP-02 · BIG · built-on-recommendation · Files a user removes from a request: keep the bytes or purge them after 30 days?**
- [x] A. Keep them (the row is marked removed, the file stays on disk); the 30-day purge keeps covering only the three kinds named in Q-FU-03 A **(recommended)**
- [ ] B. Add removed request files to the 30-day purge (same rules as removed receipts and bill attachments)

*Why it is big:* data retention and irreversible deletion. *Isolated in:* the purge worker's kind list (unchanged); option B is one entry there plus the `file_purged_at` column the table already has (T-1802 D8). *Affects:* T-1802. *PO answer:*

**Q-CP-03 · What Sales User, Data-Entry Operator and Auditor may do with requests (follows Q-ROLE-04 A; they hold `tasks.view` only).**
- [x] A. Read only, and only requests that are not linked to an entry they cannot open (a query about a purchase voucher stays hidden from a Sales User); Store User (no `tasks.*`) sees nothing; no grant changes **(default)**
- [ ] B. Grant `tasks.edit` to Sales User and Data-Entry Operator so they can answer queries about their own documents

*Affects:* T-1801 D4/D6, T-1811. *PO answer:*

**Q-CP-04 · Practice-only internal notes on a request.**
- [x] A. The firm may add internal notes (and files) to a request; never shown to the client, never counted in the client's figures, never change whose turn it is (same rule as internal review comments) **(default)**
- [ ] B. No internal notes on requests

*Affects:* T-1801 D7, T-1802 D1, T-1811 D5. *PO answer:*

**Q-CP-05 · Telling the client that the firm asked something.**
- [x] A. In-app only for now: a count on Requests & queries and the client home; email and other notifications arrive with Notifications (M16), which subscribes to the request events this step already emits **(default)**
- [ ] B. Also send an email to the client's Business Owner on every new request (local mail transport)

*Affects:* T-1801 D12/D13, T-1811 D1, T-1814. *PO answer:*

**Q-CP-06 · Removing a file you uploaded to a request by mistake.**
- [x] A. Only the uploader, only while the request is open and within 24 hours; the thread keeps a "removed" marker **(default)**
- [ ] B. Never removable once sent

*Affects:* T-1802 D7, T-1811 D7. *PO answer:*

**Q-CP-07 · When the client home replaces the standard home.**
- [x] A. For company users of a company that has an active managing firm; self-managed businesses and practice users keep the standard home (practice users get an "Open requests to this client" card) **(default)**
- [ ] B. For every company user, with the accountant parts hidden when there is no firm

*Affects:* T-1804 D2, T-1814 D1. *PO answer:*

**Q-CP-08 · Request reference numbers.**
- [x] A. A simple per-company reference `REQ-1, REQ-2 …` (not a statutory series, gaps allowed only if a create fails) **(default)**
- [ ] B. No reference number; show the title only

*Affects:* T-1801 D11. *PO answer:*

**Q-CP-09 · Quick picks when the firm asks for documents.**
- [x] A. Editable ready titles in the raise dialog (Bank statement, Purchase bills, Sales invoices, Expense receipts, Loan statement, Cash book, Other), with the period appended; never a pick for passwords or portal logins **(default)**
- [ ] B. No quick picks; the firm types every title
- [ ] C. Firm-managed templates (later, with Tasks M19)

*Affects:* T-1812 D2. *PO answer:*

## 12q. GST working data (T-19xx, step 19)

Proposed by `architect` in the M12 tickets (T-1901–T-1909 backend, T-1904 parser, T-1911–T-1915 web, T-1916 admin). PO instruction 2026-10-24 evening: nothing is blocked. Inputs: **Q-GST-01 A** (platform library), **Q-GST-02 A** (UQC units), **Q-GST-05 A**, **Q-GST-06 A**, **Q-GST-07 A**, **Q-GST-08 A**, **Q-GST-11 A**, **Q-SAL-04 A**, **Q-SAL-10 A**, **Q-PUR-02 A**, **Q-PUR-04 A**, **Q-PUR-26 A**, **Q-EXP-05 A**, **Q-ACC-06 A**, Q-EXCL-01 A (no filing). **Seven new questions are BIG** (tax treatment, statutory data ownership, entries in the books) and are built on the recommendation (status `built-on-recommendation`; the named ticket adds each to `docs/big-decisions.md`). Each is isolated (one setting, one mapping table, one helper or one mapper file) so a different answer is a small follow-up. The rest are medium, built on their default (A). The admin portal gets the GST rules page (platform side, T-1916); the practice side gets a firm-wide GST status board (T-1908, T-1915).

**Q-GST-13 · BIG · built-on-recommendation · How are 0 % supplies classified for GSTR-1 Table 8 and GSTR-3B 3.1(c)/(e) and Table 5 (nil-rated, exempt, non-GST)?** Tax rates carry no such meaning today.
- [x] A. A GST-owned classification per 0 % tax rate (Nil rated / Exempt / Non-GST) set in GST settings; an unclassified 0 % rate counts as nil rated and is flagged; expense lines with no tax rate ("No GST": salaries, bank interest, fees) never appear in any return table **(recommended)**
- [ ] B. Treat every 0 % rate as exempt
- [ ] C. Add a category column to the tax-rate master instead (Masters change)

*Why it is big:* tax treatment on statutory returns. *Isolated in:* table `gst_rate_classifications` and `effectiveCategory()` (T-1901 D4). *Affects:* T-1901, T-1902, T-1907, T-1911. *PO answer:*

**Q-GST-14 · BIG · built-on-recommendation · Which input tax credit does GSTR-3B Table 4 claim?**
- [x] A. Only credit the supplier reported in the uploaded GSTR-2B: for each matched bill, the lower of the books and 2B amount per tax; bills not in 2B are shown as deferred; with no 2B uploaded for the month, the books figure is used with a clear warning. A company setting can switch to B **(recommended)**
- [ ] B. Always the books figure (eligible ITC of bills dated in the period), 2B shown for information only
- [ ] C. The 2B figure as-is, regardless of the books

*Why it is big:* tax payable and exposure to excess-credit notices. *Isolated in:* setting `gst_company_settings.itc_basis` (T-1901 D3) and `getItcForPeriod()` (T-1906 D7). *Affects:* T-1901, T-1906, T-1907, T-1911, T-1913, T-1914. *PO answer:*

**Q-GST-15 · BIG · built-on-recommendation · How do blocked (section 17(5)) and "reversal required" credits appear in GSTR-3B Table 4?**
- [x] A. Shown in 4A(5) and reversed in 4B(1), as CBIC Circular 170/02/2022 asks; net credit (4C) is unchanged **(recommended)**
- [ ] B. Left out of 4A entirely

*Why it is big:* statutory return presentation. *Isolated in:* the Table 4 builder in `gst.gstr3b.compute.ts` (T-1907 D3). *Affects:* T-1907, T-1914. *PO answer:*

**Q-GST-16 · BIG · built-on-recommendation · Credit notes issued after the legal time limit (section 34(2); limit stored as data).**
- [x] A. Listed under "Not in this return" with the deadline missed; excluded from GSTR-1 credit-note tables, from B2CS netting and from every GSTR-3B reduction **(recommended)**
- [ ] B. Included as usual, with a warning

*Why it is big:* tax payable. *Isolated in:* `isLateCreditNote()` (T-1902 D5). *Affects:* T-1902, T-1907, T-1912. *PO answer:*

**Q-GST-17 · BIG · built-on-recommendation · What happens when a return is marked as filed, and to changes made afterwards?**
- [x] A. "Mark as filed" (with date and optional ARN) stores a snapshot of what was filed; later changes to documents in that period are shown as a warning with the exact differences, to be reported in the next return's amendment tables on the portal; the books are not locked automatically (the app suggests the existing period lock); no amendment tables (B2BA, CDNRA…) are produced in v1 **(recommended)**
- [ ] B. Marking a return filed also locks the accounting period
- [ ] C. Build the GSTR-1 amendment tables

*Why it is big:* data correctness of filed periods and scope. *Isolated in:* `gst.periods.service.ts` transitions and drift (T-1908 D3, D5). *Affects:* T-1908, T-1914. *PO answer:*

**Q-GST-18 · BIG · built-on-recommendation · Who maintains statutory GST values that change by notification (B2CL limit, credit-note and ITC time limits, HSN digits, 2B match tolerance, offline-tool JSON version, HSN B2B/B2C split date, due dates)?**
- [x] A. The platform team, in the admin portal, as effective-dated values (old periods keep old values; every change records its source notification) **(recommended)**
- [ ] B. Constants in code, changed by a release
- [ ] C. Each company (or partner) maintains its own values

*Why it is big:* statutory data ownership affecting every client's returns (builds on Q-GST-01 A). *Isolated in:* table `gst_rules` and `getRule()` (T-1901 D1). *Affects:* T-1901, T-1908, T-1916. *PO answer:*

**Q-GST-19 · BIG · built-on-recommendation · Should the app create the GST set-off and tax payment entries from GSTR-3B?**
- [x] A. On request only, as drafts: a set-off journal (Dr Output and RCM payable, Cr Input credit used and "GST Payable" for the cash) and a payment voucher (Dr GST Payable, Cr bank) that the accountant reviews, edits and posts through the normal path; utilisation follows the order in rule 88A; never posted automatically **(recommended)**
- [ ] B. No entries; show the 6.1 table only

*Why it is big:* creates entries in the client's books. *Isolated in:* `gst.setoff.service.ts` and the ledger default `gst_cash_payable` (T-1909). *Affects:* T-1909, T-1914. *PO answer:*

**Q-GST-20 · Exports and other-territory supplies in GSTR-1.** (Follows Q-SAL-04 A.)
- [x] A. Place of supply 96 goes to EXP as "with payment of IGST" (WPAY) with port code and shipping bill left blank for the accountant to fill in the offline tool; place of supply 97 is reported like any inter-state supply and flagged **(default)**
- [ ] B. Capture port code and shipping bill on export invoices (Sales change)

*Affects:* T-1902 D2, T-1903 D2. *PO answer:*

**Q-GST-21 · How Q-GST-02 A (units as GST UQC codes) is applied to existing free-text units.**
- [x] A. Keep free text; the item form suggests UQC codes; the GST module maps each unit to a UQC (exact code, a built-in alias list, or a company mapping in GST settings) and falls back to OTH with a warning **(default)**
- [ ] B. Make the item unit a strict UQC pick-list and migrate existing units

*Affects:* T-1901 D5, T-1911 D4, T-1912 D7. *PO answer:*

**Q-GST-22 · Filing frequency and formats.**
- [x] A. Monthly or quarterly (QRMP) per company setting; any month or quarter can be worked regardless of the setting; IFF is not modelled (quarterly GSTR-1 holds the whole quarter); GSTR-3B is offered as Excel and PDF (no 3B JSON, since 3B is keyed on the portal) **(default)**
- [ ] B. Model IFF for the first two months of a quarter

*Affects:* T-1901 D6, T-1903 D7, T-1907 D7. *PO answer:*

**Q-GST-23 · Reading GSTR-2B files.**
- [x] A. The portal's 2B JSON is read in Node (structured data); the 2B Excel goes through the Python parser service (document extraction, HANDOFF §2.4) **(default)**
- [ ] B. Accept JSON only

*Affects:* T-1904, T-1905. *PO answer:*

**Q-GST-24 · GSTR-2B matching rules.**
- [x] A. Match on supplier GSTIN + invoice number (ignoring case, spaces, `/ - _ .` and leading zeros) within a ₹1 tolerance per tax (platform value); near matches ("probable") need the accountant's acceptance; bills from the previous financial year onward can match a later month's 2B; manual decisions survive re-uploads; a newer upload for the same month replaces the older; discarded 2B files are kept (the 30-day purge list stays as Q-FU-03 A) **(default)**
- [ ] B. Exact matches only, no tolerance

*Affects:* T-1905 D5–D6, T-1906 D3–D5. *PO answer:*

**Q-GST-25 · Documents not yet posted (drafts, in review) dated in the return period.**
- [x] A. Not included; shown as "not in this return" with a count and links **(default)**
- [ ] B. Included as provisional

*Affects:* T-1902 D8, T-1912 D6. *PO answer:*

**Q-GST-26 · Problems that may make the offline tool reject the file (missing HSN, number over 16 characters, invalid customer GSTIN check digit).**
- [x] A. Listed as errors with links to fix; export is still allowed, with a warning after download **(default)**
- [ ] B. Block export until fixed

*Affects:* T-1902 D8, T-1903 D5, T-1912 D5. *PO answer:*

**Q-GST-27 · A firm-wide GST status board for practices.**
- [x] A. Yes: one page listing every client the user can reach with GSTR-1 and GSTR-3B status (open, prepared, filed, overdue) for a month, following the same client-reach rule as the review queue **(default)**
- [ ] B. No board; status only inside each client

*Affects:* T-1908 D7, T-1915. *PO answer:*

**Q-GST-28 · Who may mark a return as filed or reopen it.**
- [x] A. Holders of `gst.approve` (CA Owner, CA Manager, Business Owner, Accountant/Manager); CA Staff may mark it prepared (`gst.edit`); no grant changes **(default)**
- [ ] B. Anyone with `gst.edit`

*Affects:* T-1908 D3, T-1914 D4. *PO answer:*

**Q-GST-29 · Advances received (GSTR-1 Table 11).** (Follows Q-ACC-06 A.)
- [x] A. Not produced in v1; the GST centre states it, and the accountant reports advances on the portal **(default)**
- [ ] B. Produce Table 11 from receipts flagged as advances

*Affects:* T-1902 D8. *PO answer:*

**Q-GST-30 · Return due dates.**
- [x] A. Stored as platform values (GSTR-1 11th / 13th quarterly, GSTR-3B 20th / 22nd quarterly of the following month); state-group variations of the quarterly 3B date (22nd/24th) are not modelled; overdue periods are highlighted, nothing is blocked **(default)**
- [ ] B. Model the state-group quarterly dates

*Affects:* T-1908 D6, T-1914 D7, T-1915. *PO answer:*

## 12r. Year-end closing and ITR working papers (T-20xx, step 20)

Proposed by `architect` in the M11 + M47 tickets (T-2001–T-2006 backend, T-2011–T-2013 web). PO instruction 2026-10-24 evening: nothing is blocked. Inputs: **Q-ACC-07 A** (entity type decides where profit goes), **Q-ACC-02 A** (`accounting.approve` is the unlock right), **Q-ACC-20 A**, **Q-ACC-23 A**, **Q-INV-07 A** (periodic stock), **Q-RPT-01 A** (profit figures), **Q-GST-17 A**, Q-EXCL (no ITR filing, X5). **Five new questions are BIG** (accounting treatment, locking, who may close, a document handed to clients) and are built on the recommendation (status `built-on-recommendation`; the named ticket adds each to `docs/big-decisions.md`). Each is isolated (one helper or one file) so a different answer is a small follow-up. The rest are medium, built on their default (A). No admin-portal screen: year-end is a company and practice task with no platform or partner setting; the practice side gets a firm-wide year-end board (T-2006, T-2013).

**Q-YE-01 · BIG · built-on-recommendation · How is the year's profit or loss transferred when a year is closed?** (Refines Q-ACC-07 A.)
- [x] A. One journal dated the last day of the year, posted by the close: profit moves from a "Profit & Loss Appropriation A/c" ledger to the proprietor's capital ledger, to the partners' capital ledgers in shares the accountant enters at close (default: last year's shares, else equal), or to "Surplus in Profit & Loss" under Reserves & Surplus for LLPs and companies; a loss moves the other way; no journal when the result is zero; interest on capital, partner salary and commission are not calculated (the accountant posts them before closing); reports show the transfer inside the Profit & Loss A/c block **(recommended)**
- [ ] B. Same, but dated the first day of the next year (the closing balance sheet keeps the profit in the P&L A/c)
- [ ] C. No journal; profit stays in "Profit & Loss A/c" and the accountant transfers it manually (Q-ACC-07 B)

*Why it is big:* accounting treatment in every client's final accounts. *Isolated in:* `accounting.year-end.target.ts` and the transfer step of `accounting.year-end.close.ts` (T-2001 D2, T-2002 D3). *Affects:* T-2001, T-2002, T-2005, T-2011. *PO answer:*

**Q-YE-02 · BIG · built-on-recommendation · How are balances carried forward to the next year?**
- [x] A. Computed, not posted: balance-sheet ledgers simply continue (closing = next year's opening), income and expense restart each year (as today); the close stores a snapshot of every closing balance and the closing stock; the next year's opening stock is frozen at that closing stock; a carry-forward check compares the two **(recommended)**
- [ ] B. Post an opening-balance voucher in the new year for every balance-sheet ledger (and zero the old year)

*Why it is big:* how the books are structured across years; hard to undo once many years exist. *Isolated in:* `accounting.year-end.snapshot.ts`, `openingStockFor()` and `accounting.year-end.carry-forward.ts` (T-2002 D5, D7, D9). *Affects:* T-2002, T-2005. *PO answer:*

**Q-YE-03 · BIG · built-on-recommendation · What stops a year from being closed?**
- [x] A. Blocks: an earlier year still open, the year not yet ended, entity type missing, no capital ledger chosen (proprietorship/partnership), and any document dated in the year that is not posted (drafts and documents in review: vouchers, invoices, credit notes, bills, debit notes, expenses, receipts, payments, contras, stock documents), since they could never be posted afterwards. Warnings the accountant must tick as reviewed: unreconciled bank entries, statement rows not posted, a suspense balance, a Masters opening-balance difference, items without cost, GST periods not marked filed. The ticked warnings are stored with the close **(recommended)**
- [ ] B. Everything is a warning; nothing blocks
- [ ] C. Everything blocks

*Why it is big:* decides when books can be finalised for 500–1,000 clients. *Isolated in:* the check registry `accounting.year-end.checks.ts` and each module's `*.year-end-check.ts` (severity is one field per check). *Affects:* T-2001, T-2002, T-2003, T-2011. *PO answer:*

**Q-YE-04 · BIG · built-on-recommendation · Locking, reopening and who may close.**
- [x] A. Closing sets the period lock to the year end (never moves it backwards) and marks the year closed. Only `accounting.approve` holders (Q-ACC-02 A) may close or reopen; in a company whose books a practice manages (review policy "practice"), only the practice team may. Only the latest closed year can be reopened, with a reason; reopening voids the transfer journal and puts the lock back to what it was before closing (never later than the day before the year end). Every close and reopen is kept in history and audited **(recommended)**
- [ ] B. Reopening needs a new `unlock` action (Q-ACC-02 B)
- [ ] C. The client's Business Owner may also close a practice-managed company

*Why it is big:* permission and data-locking rules on finalised books. *Isolated in:* `accounting.year-end.close.ts` (close/reopen) and the `assertPracticeControlled` call (T-2002 D4, D10). *Affects:* T-2002, T-2011. *PO answer:*

**Q-ITR-01 · BIG · built-on-recommendation · What is in the ITR working-papers workbook?**
- [x] A. One Excel workbook per financial year, one sheet each: Cover (company, PAN, GSTIN, entity type, FY, assessment year, Final/Provisional), Profit & Loss, Balance Sheet, Trial Balance, Schedules (every group with its ledgers), Capital accounts (proprietorship/partnership), Debtors, Creditors, Expense category summary, Interest and charges summary, Bank-statement category summary, full Ledger entries, Year-end record. Figures come from the same builders as the on-screen reports. No ITR JSON, no mapping to ITR form schedules, no tax computation **(recommended)**
- [ ] B. Also map figures to ITR-3/ITR-5/ITR-6 schedule fields (BP, BS, P&L codes)
- [ ] C. A smaller pack (final accounts and ledgers only)

*Why it is big:* a document the accountant hands to clients and uses for returns. *Isolated in:* `reports.itr-pack.sections.ts` (section list and builders; T-2005 D1). *Affects:* T-2005, T-2012. *PO answer:*

**Q-YE-05 · When can a year be closed?**
- [x] A. Only after the year has ended (the company's today is after the year's last day) **(default)**
- [ ] B. Any time

*Affects:* T-2001 D6. *PO answer:*

**Q-YE-06 · Partners' profit shares at close.**
- [x] A. Entered at close per partner capital ledger (two decimals, must total 100 %); default last year's shares, else equal; rounding remainder to the largest share **(default)**
- [ ] B. Store profit-sharing ratios on the company profile

*Affects:* T-2001 D3, T-2002 D3, T-2011 D3. *PO answer:*

**Q-YE-07 · Proprietor with several capital ledgers.**
- [x] A. The accountant picks one at close; default the one used last year, else the only one **(default)**
- [ ] B. Always a fixed "Capital Account" ledger

*Affects:* T-2001 D3. *PO answer:*

**Q-YE-08 · A firm-wide year-end board for practices.**
- [x] A. Yes: one page listing every reachable client with books status (closed/open) and ITR pack status (final/provisional/not exported) for a year; status only, no figures; same reach rule as the review queue **(default)**
- [ ] B. No board

*Affects:* T-2006, T-2013. *PO answer:*

**Q-ITR-02 · ITR JSON or form-schedule mapping.**
- [x] A. Not in v1; Excel only (filing is excluded, X5) **(default)**
- [ ] B. Produce ITR utility JSON

*Affects:* T-2005 D3. *PO answer:*

**Q-ITR-03 · Very large ledgers in the pack.**
- [x] A. Up to 100,000 ledger lines in the Ledger entries sheet; above that the sheet shows ledger totals only with a note to export ledgers one by one **(default)**
- [ ] B. No limit (may be slow or exceed Excel's limits)

*Affects:* T-2005 D6. *PO answer:*

**Q-ITR-04 · Which ledgers count as "interest and charges"?**
- [x] A. Income and expense ledgers whose name contains interest, bank charge, finance charge/cost, processing fee, loan charge, late fee/payment, penal, overdue charge, bounce, cheque return (and the Hindi ब्याज, बैंक शुल्क), plus the seeded "Bank Charges" and "Interest & Finance Charges"; shown on the report and adjustable per export **(default)**
- [ ] B. A flag on each ledger in Masters

*Affects:* T-2004 D4, T-2005, T-2012. *PO answer:*

**Q-ITR-05 · Who may download the ITR pack, and which sheets they get.**
- [x] A. `reports.export` + `accounting.view` (as profit reports); the statement, expense and debtor/creditor sheets also need `statement.view`, `expenses.view` and `masters.view` respectively, else they are left out and named on the cover; no grant changes **(default)**
- [ ] B. A new dedicated permission

*Affects:* T-2005 D5, T-2012. *PO answer:*

**Q-ITR-06 · Pack for a year that is not closed.**
- [x] A. Allowed, marked PROVISIONAL on the cover, every sheet and the file name **(default)**
- [ ] B. Only after the year is closed

*Affects:* T-2005 D4, T-2012 D3. *PO answer:*

**Q-ITR-07 · Where the statement category summary lives.**
- [x] A. A normal report in the Banking group (as PRD §5 lists it), also included in the ITR pack; a new "Tax-filing support" group holds the interest and charges summary and links to the ITR pack and the expense category summary **(default)**
- [ ] B. Only inside the ITR pack

*Affects:* T-2004 D1, T-2012 D2. *PO answer:*

## 12s. Branding and white-label (T-23xx, step 23)

Proposed by `architect` in the M27 tickets (T-2301–T-2303 backend, T-2311 web, T-2312–T-2313 admin). PO instruction 2026-10-24 evening: nothing is blocked. Built on **Q-WL-01 A** (sub-domain per partner; locally `*.localhost`), **Q-WL-02 A** (DB is the source of truth, JSON files stay as dev/default), **Q-WL-03 A** (what a partner can brand, contrast-checked, no custom CSS), **Q-WL-04 A** (partner admins use the admin portal in their brand), **Q-WL-05 A** (Powered by hidden on white-label plans; with no plans yet, a per-brand switch that defaults to hidden), **Q-WL-06 A** (brand at partner level only: "assign to CA firm" is therefore not built, a firm uses its partner's brand). Partner onboarding (M44), partner client billing (M43) and subscriptions (M26) are Phase 2 and not built. **Three new questions are BIG** (security, branding, customer-facing documents) and are built on the recommendation; the named ticket adds each to `docs/big-decisions.md`. Each is isolated in one helper so a different answer is a small follow-up.

**Q-WL-08 · BIG · built-on-recommendation · Which brand does a signed-in user see in the portals?**
- [x] A. Always the brand of the host they opened (`<partner>.<platform domain>` → that partner's brand, anything else → platform brand), before and after sign-in. Emails and PDFs follow the company's partner **(recommended)**
- [ ] B. After sign-in, switch to the brand of the user's company's partner, whatever the host

*Why it is big:* what every partner client sees. *Isolated in:* `pickUiBrand()` in each portal (T-2311 D4, T-2312 D1) and T-2302 D4. *Affects:* T-2302, T-2311, T-2312. *PO answer:*

**Q-WL-09 · BIG · built-on-recommendation · Which logo and favicon files may be uploaded?**
- [x] A. Logo PNG, JPEG or WebP up to 512 KB; favicon PNG or ICO up to 100 KB; no SVG (an SVG can carry script and is served to every visitor) **(recommended)**
- [ ] B. Also SVG, sanitised on upload

*Why it is big:* security of a public, unauthenticated asset. *Isolated in:* `branding.assets.ts` (T-2301 D9). *Affects:* T-2301, T-2313. *PO answer:*

**Q-WL-10 · BIG · built-on-recommendation · What carries the partner brand in emails and documents?**
- [x] A. Invitations: partner sender name, logo, colours, footer and a link to the partner's sub-domain. Payment reminders (sent by a business to its customers): the business stays the sender, partner colours and footer, no partner logo. PDFs (invoices, bills, reports): the partner's footer line beside the page number; the business's own logo stays; no partner logo **(recommended)**
- [ ] B. Also the partner logo on reminders and PDFs
- [ ] C. No partner branding on anything a business sends to its own customers (reminders and PDFs use the platform brand)

*Why it is big:* customer-facing documents of 500–1,000 client businesses. *Isolated in:* `branding.email-layout.ts`, `branding.app-url.ts` and the PDF footer builders (T-2303 D1–D5). *Affects:* T-2303. *PO answer:*

**Medium, built on their default (A):**
- **Q-WL-11 · Brand colours and fonts.** A. Colours are `#RRGGBB` (overlay `rgba()`), corner radius from a fixed list, font from an allow-list (Inter, System font); saving is refused while any colour pair fails WCAG AA in light or dark **(default)** · B. Free-form colours and any Google font. *Affects:* T-2301 D3–D5, T-2313 D4.
- **Q-WL-12 · Reseeding.** A. `pnpm db:seed` only creates missing brands and never overwrites one edited in the Branding screen **(default)** · B. Brand JSON files win on every reseed. *Affects:* T-2301 D12.
- **Q-WL-13 · What a partner admin may change.** A. Their own brand's logo, favicon, colours, font, product name, login copy, support contact, email sender and footer, PDF footer; not "Powered by", assignment, creating or archiving brands **(default)** · B. Also "Powered by". *Affects:* T-2301 D6, T-2313 D3.
- **Q-WL-14 · Removing brands.** A. Brands are archived, never deleted; only an unassigned, non-default brand can be archived **(default)** · B. Hard delete of unassigned brands. *Affects:* T-2301 D7.

## 12t. Dashboard and analytics (T-27xx, step 27)

Proposed by `architect` in the M10 tickets (T-2701–T-2704 backend, T-2711–T-2713 web, T-2721 admin). PO instruction 2026-10-24 evening: nothing is blocked. PO 2026-10-29: further GST features move to Phase 2, so the dashboard only **reads** the existing GSTR-3B working (no new GST feature). M26 subscriptions and M43 partner billing are Phase 2: **no revenue, plan or subscription figure** is built anywhere. No new permission key and no grant change: every tile follows the report access table (`reports.access.ts`, Q-RPT-01 A). **Two questions are BIG** (privacy and data access on the platform side) and are built on the recommendation; T-2704 adds both to `docs/big-decisions.md`.

**Q-DASH-01 · BIG · built-on-recommendation · What may the admin-portal analytics show about customer businesses?**
- [x] A. Counts and time series only: partners, CA firms, companies, users (by status), sign-ins, active users and audit-event volume; never money, document counts or anything from a company's books, never a per-company activity ranking, never user names or emails **(recommended)**
- [ ] B. Also per-company activity (last sign-in, documents posted per month) for support oversight
- [ ] C. Also aggregated financial volumes (total invoiced across the platform)

*Why it is big:* privacy of 500–1,000 client businesses; platform staff have no consent to customer books (support access with consent is M46). *Isolated in:* `platform-analytics.repository.ts` (T-2704 D1, D3, D4). *Affects:* T-2704, T-2721. *PO answer:*

**Q-DASH-02 · BIG · built-on-recommendation · Who sees the admin analytics, and over what?**
- [x] A. Anyone holding `company.view` in platform scope sees platform-wide counts (Super Admin, Platform Admin, Support Agent, Billing/Finance); a partner admin or partner staff sees only their own partner's tree; sign-in and activity series need platform scope plus `audit.view` (Super Admin, Platform Admin) **(recommended)**
- [ ] B. Platform scope only; partners see nothing
- [ ] C. Super Admin only

*Why it is big:* data access across tenants. *Isolated in:* the scope switch in `platform-analytics.service.ts` (T-2704 D2). *Affects:* T-2704, T-2721. *PO answer:*

**Medium, built on their default (A):**
- **Q-DASH-03 · Sales and purchase figures on the dashboard.** A. Before GST (taxable value), net of credit/debit notes on the tiles ("Gross ₹X · Returns ₹Y" underneath); the monthly trend shows invoiced value before returns, labelled so; each tile equals the register it opens **(default)** · B. Including GST · C. Net of returns in the trend too (needs a month grouping on the returns registers). *Affects:* T-2701 D5, D8; T-2711 D3, D4.
- **Q-DASH-04 · Dashboard period.** A. This financial year to date by default (company FY start month), with This month, Last month, This quarter and Last FY; compared with the same span of the previous period **(default)** · B. This month by default. *Affects:* T-2701 D4, T-2711 D2.
- **Q-DASH-05 · Which tiles a role sees.** A. Exactly what the role may open in Reports (`REPORT_ACCESS`); cash and bank also needs the profit-figure keys, as the current Home card; no new key **(default)** · B. A new `dashboard.view` key per role. *Affects:* T-2701 D2, T-2702, T-2711–T-2712.
- **Q-DASH-06 · Speed versus freshness.** A. Computed live on each request (no server cache); the browser keeps it for 60 seconds **(default)** · B. Redis cache for 5 minutes. *Affects:* T-2701 D9, T-2703 D6, T-2704 D7.
- **Q-DASH-07 · GST on the business dashboard.** A. One read-only card for GST-registered companies: output tax, ITC, net cash payable and GSTR-1/3B status for the return being filed now, from the existing GSTR-3B working; no reminders, no filing, no new GST screen (Phase 2) **(default)** · B. No GST card until Phase 2. *Affects:* T-2702 D4, T-2712 D4.
- **Q-DASH-08 · Client health on the practice dashboard.** A. "Needs attention" when any review is past the firm's SLA, a client request is overdue or a GST return for the current period is overdue; "Watch" when anything is pending or a return is due within 7 days; otherwise "On track"; top 20 shown **(default)** · B. A weighted score. *Affects:* T-2703 D4, T-2713 D3.
- **Q-DASH-09 · Review queue ageing buckets.** A. Under 24 hours, 1–3 days, 3–7 days, over 7 days, with the over-SLA count shown separately (the SLA is configurable) **(default)** · B. Buckets relative to the SLA. *Affects:* T-2703 D2, T-2713 D2.
- **Q-DASH-10 · Owners of firm-managed companies.** A. Their client home gets a compact KPI strip (sales, purchases, receivables, cash and bank, FY to date) **(default)** · B. No figures on the client home. *Affects:* T-2712 D5.
- **Q-DASH-11 · Admin trend windows.** A. 30 days, 90 days (default) and 12 months; daily points up to 90 days, monthly for 12 months **(default)** · B. 12 months only. *Affects:* T-2704 D4, T-2721 D3.

## 12u. Audit log viewer (T-47xx, step 47)

Proposed by `architect` in the M0.4 viewer tickets (T-4701–T-4702 backend, T-4711–T-4712 web, T-4721 admin). PO instruction 2026-10-24 evening: nothing is blocked. PO 2026-10-29: further GST features move to Phase 2; this module adds no GST feature. The audit table stays insert-only (HANDOFF §9.3): no update or delete path is added. No new permission key and no grant change (`audit.view` / `audit.export` as seeded from PRD §2.4). **Two questions are BIG** (data access across tenants) and are built on the recommendation; T-4701 adds both to `docs/big-decisions.md`.

**Q-AUD-01 · BIG · built-on-recommendation · What may a partner admin or a CA firm read in the audit log?**
- [x] A. Only entries recorded in their own scope: a partner reads rows with scope `partner` = their partner; a CA firm reads rows with scope `ca_firm` = their firm. Company entries are read only by acting inside that company (as today) **(recommended)**
- [ ] B. A partner also reads every entry of every company and firm under it
- [ ] C. Platform scope only; partners and firms read nothing at their own level

*Why it is big:* data access across tenants (PRD §2.4 "own partner"). *Isolated in:* one RLS policy `audit_log_read_own_scope` (T-4701 D1). *Affects:* T-4701, T-4712, T-4721. *PO answer:*

**Q-AUD-02 · BIG · built-on-recommendation · What do platform staff see of entries inside a customer company?**
- [x] A. Metadata only (when, who, action, record, company); the before/after values are hidden for every platform role, super admin included, until support access with consent (M46) **(recommended)**
- [ ] B. Super Admin sees full details; other platform roles see metadata only
- [ ] C. Every platform role holding `audit.view` sees full details

*Why it is big:* privacy of client businesses' books (same stance as Q-DASH-01). *Isolated in:* `visibleSummary()` in `audit.visibility.ts` (T-4701 D2), used by list, detail and export. *Affects:* T-4701, T-4702, T-4721. *PO answer:*

**Medium, built on their default (A):**
- **Q-AUD-03 · Default date range.** A. Last 30 days in the UIs; the API has no default range and the export cap protects it **(default)** · B. Current financial year. *Affects:* T-4701 D3, T-4711 D2, T-4721 D2.
- **Q-AUD-04 · Export limits and columns.** A. CSV and Excel, up to 50,000 rows, columns When (IST), User, Email, Action, Record type, Record ID, Company (platform), Scope, IP, Request ID, Changes; the export is itself audited; no PDF **(default)** · B. Also PDF. *Affects:* T-4702 D3, D4, D6.
- **Q-AUD-05 · Action and field names.** A. Common actions translated by hand (en + hi), the rest shown as "Module · humanised verb"; field names humanised with an override list (GSTIN, PAN, HSN) **(default)** · B. Translate every action name by hand. *Affects:* T-4711 D6, T-4721 D6.
- **Q-AUD-06 · Who is shown as the actor.** A. Full name with email on hover; "System" for background jobs; platform staff shown by name too (an audit trail is transparent) **(default)** · B. Platform staff shown as "BooksERP support". *Affects:* T-4701 D4, T-4711 D3, T-4721 D3.
- **Q-AUD-07 · Which pages get a History button.** A. Sales invoice and credit note, purchase bill and debit note, receipts / payments / contras, expenses (vouchers keep their existing edit history) **(default)** · B. Also masters, inventory documents, orders and quotations. *Affects:* T-4712 D2.

## 13. Earlier open questions still pending, and where they are now handled

| # | Topic | Now handled by |
|---|---|---|
| 1 | Permission matrix edge cases | Q-ROLE-01 (T-0602) |
| 2 | Plan tiers | Q-PLAN-01 |
| 3 | GSP vendor | Moot: X4 excluded |
| 4 | Inventory valuation | Q-INV-01 |
| 6 | First bank parsers | Q-PROC-04 |
| 7 | Grouping voucher model | Q-ACC-12 |
| 8, 9 | Single session (mobile, CAs) | Q-ROLE-07 |
| 11 | Invites | M45 (T-0701), architecture decision there |
| 14 | `/extract/receipt` client location | Decided: the shared `lib/parser-client.ts` (product-plan §9 step 15) |
| 15 | Godown fields | Q-INV-04 |
| 19 | Admin global settings owner | M46: a new `platform-settings` module |
| 20 | CA limited access on free clients | Q-PLAN-10 |
| 21 | `partners`/`cafirms` keys | Q-ROLE-12 |
| 22 | Memberships vs assignments | Q-TEN-04 |
| 23 | CA firm edits own name | Q-TEN-05 |
| 24 | `GET /companies` envelope and bootstrap | Decided in plan §3.2 C4 (T-0601) |
| 25 | `ca_firm_clients` unrouted | T-0601 |
| 26 | `/auth/me` without permissions | T-0601 extends `/auth/me` (architecture decision, no PO input needed) |
| 27 | SSE auth | Architecture: fetch-based stream reader, in T-0701 |
| 28 | httpOnly refresh cookie | Deferred to the infrastructure phase (architecture) |
| 29 | FSD lint rule never fires | **T-0501** configures `eslint-import-resolver-typescript` |
| 31 | Commit after response | T-0604 |
| 34 | Partner/CA roles blocked | T-0601 |
| 35 | Extra Masters fields | Acknowledgement only. No action |
| 36 | UQC units | Q-GST-02 |
| 37 | Tax library owner | Q-GST-01 |
| 38 | `category_id` target | Architecture: references `ledgers` (decided at the categorisation ticket) |
| 40–44 | Masters edges | Q-ACC-01, Q-GST-03, Q-GST-04, Q-GST-09, Q-ACC-11 |
| 45 | Admin Tailwind `content` path | **T-0501** fixes it (admin now consumes `packages/ui` motion classes) |
| 46 | PDF brand source | Q-UI-03 |
| 47 | Partner admin portal brand | Q-WL-04 |
| 48 | Statement permission cells | Q-ROLE-01 |
| 49 | Statement sides for returns | Q-GST-11 |
| 50, 53d | Non-party rows | Q-ACC-13 |
| 51 | Editing misread rows | Q-ACC-14 |
| 52 | File retention | Q-PROC-05 |
| 54 | Python DB access | Unchanged: no (HANDOFF §9.13). Revisit only with the AI/analytics module |
| 55 | Invalid JSON → `INTERNAL` | **T-0502** maps it to `VALIDATION_FAILED` |
| 56 | Test teardown order | `test-engineer`, when tests resume |

**Question count:** 141 questions (Q-PLAN 11, Q-WL 7, Q-REV 22, Q-ACC 18, Q-GST 12, Q-INV 15, Q-NUM 7, Q-ROLE 12, Q-UI 8, Q-LANG 6, Q-TEN 5, Q-EXCL/Q-PROC 6, Q-WEB 4, Q-RBAC 4, Q-USR 1, Q-SET 3).

### T-1313 (web credit notes and recurring), defaults taken
- Q-WEB-CN-01: After "Create credit note" the user lands on the draft in edit mode (return pre-filled at full remaining; adjustment empty). Options: A open the draft in edit mode (default); B open the read-only view.
- Q-WEB-CN-02: Live figures use the shared `computeCreditLine`; per-tax "credited so far" is not in the invoice view, so after earlier credits the form estimates it from the quantity share (display only, the saved figures from the server win). Option: expose per-tax credited on the invoice line (backend change).
- Q-WEB-CN-03: Over-crediting is stopped in the field (value clamps to Remaining with a note) and checked on save; the server only blocks at submit and post (T-1305), so a stale draft shows the translated EXCEEDS reason there.
